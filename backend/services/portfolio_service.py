
import logging
from sqlalchemy.orm import Session
from datetime import date
from database import StockTrade, StockHolding, TradeAction, MonthlySnapshot, AssetPrice
from schemas import StockTradeCreate, MonthlySnapshotCreate

logger = logging.getLogger(__name__)

class PortfolioService:
    """
    Service for handling portfolio transactions and state mutations.
    Ensures data integrity for Holdings and Snapshot history.
    """

    @staticmethod
    def add_trade(trade_data: StockTradeCreate, db: Session) -> StockTrade:
        """
        Add a trade and update holdings atomically.
        """
        ticker = trade_data.ticker.upper()
        trade_date = trade_data.trade_date or date.today()
        total_amount = trade_data.shares * trade_data.price_per_share

        # 1. Update/Create Holding
        holding = db.query(StockHolding).filter(StockHolding.ticker == ticker).first()
        
        if trade_data.action == "buy":
            if holding:
                # Weighted Average Cost Basis
                current_total_cost = holding.shares * holding.avg_cost_basis
                new_total_cost = current_total_cost + total_amount
                new_shares = holding.shares + trade_data.shares
                
                holding.shares = new_shares
                holding.avg_cost_basis = new_total_cost / new_shares if new_shares > 0 else 0
            else:
                holding = StockHolding(
                    ticker=ticker,
                    shares=trade_data.shares,
                    avg_cost_basis=trade_data.price_per_share,
                    first_purchase_date=trade_date
                )
                db.add(holding)
                db.flush()
        
        elif trade_data.action == "sell":
            if not holding or holding.shares < trade_data.shares:
                raise ValueError(f"Insufficient shares to sell. Owned: {holding.shares if holding else 0}")
            
            holding.shares -= trade_data.shares
            # Cost basis per share doesn't change on sell
            # Note: Realized gain/loss should be calculated here if we were tracking tax lots
            # For now, simplistic approach
        
        # 2. Record Trade
        db_trade = StockTrade(
            holding_id=holding.id,
            trade_date=trade_date,
            action=TradeAction(trade_data.action),
            shares=trade_data.shares,
            price_per_share=trade_data.price_per_share,
            total_amount=total_amount,
            notes=trade_data.notes
        )
        db.add(db_trade)
        
        # 3. Update AssetPrice (Implied)
        # If this is a recent trade, it implies a price point
        if trade_date >= date.today():
             # Check if we already have a manual price
             existing_manual = db.query(AssetPrice).filter(
                 AssetPrice.ticker == ticker,
                 AssetPrice.price_date == trade_date,
                 AssetPrice.source == "manual"
             ).first()
             
             if not existing_manual:
                 # Update/Insert price from trade
                 existing = db.query(AssetPrice).filter(
                     AssetPrice.ticker == ticker, 
                     AssetPrice.price_date == trade_date
                 ).first()
                 
                 if existing:
                     existing.price = trade_data.price_per_share
                     existing.source = "trade" # implicit source
                 else:
                     db.add(AssetPrice(
                         ticker=ticker,
                         price=trade_data.price_per_share,
                         price_date=trade_date,
                         source="trade"
                     ))

        db.commit()
        db.refresh(db_trade)
        return db_trade

    @staticmethod
    def delete_trade(trade_id: int, db: Session):
        """
        Delete a trade and reverse its effect.
        Safer approach: Reverse math.
        """
        trade = db.query(StockTrade).filter(StockTrade.id == trade_id).first()
        if not trade:
            raise ValueError("Trade not found")

        holding = db.query(StockHolding).filter(StockHolding.id == trade.holding_id).first()
        if not holding:
             # Just delete the trade log if holding is gone?? 
             # Should not happen given Foreign Key constraints usually
             db.delete(trade)
             db.commit()
             return

        if trade.action == TradeAction.BUY:
            # Reversing a BUY -> Reduce shares, Recalculate cost basis
            # New Cost Basis = (CurrentValue - TradeValue) / (CurrentShares - TradeShares)
            current_total_value = holding.shares * holding.avg_cost_basis
            trade_value = trade.shares * trade.price_per_share
            
            remaining_shares = holding.shares - trade.shares
            remaining_value = current_total_value - trade_value
            
            holding.shares = remaining_shares
            holding.avg_cost_basis = remaining_value / remaining_shares if remaining_shares > 0 else 0
            
        elif trade.action == TradeAction.SELL:
            # Reversing a SELL -> Add shares back
            # Cost basis remains same as it was before (technically)
            # BUT since we don't change CB on sell, we don't change it on reverse sell
            holding.shares += trade.shares
        
        db.delete(trade)
        db.commit()

    @staticmethod
    def create_option_strategy(
        db: Session,
        ticker: str,
        strategy_type: str,
        expiration_date: date,
        quantity: int,
        premium_paid: float,
        strategy_details: dict,
        underlying_price_at_entry: float = None,
        entry_date: date = None,
        notes: str = None
    ) -> OptionStrategy:
        """
        Create a new option strategy position.
        """
        from database import OptionStrategy, StrategyStatus, StrategyType
        
        db_strategy = OptionStrategy(
            ticker=ticker.upper(),
            strategy_type=StrategyType(strategy_type),
            expiration_date=expiration_date,
            quantity=quantity,
            premium_paid=premium_paid,
            underlying_price_at_entry=underlying_price_at_entry,
            strategy_details=strategy_details,
            entry_date=entry_date or date.today(),
            status=StrategyStatus.OPEN,
            notes=notes
        )
        
        db.add(db_strategy)
        db.commit()
        db.refresh(db_strategy)
    @staticmethod
    def create_snapshot(
        db: Session,
        snapshot_date: date,
        stock_values: list, # List of objects with id and current_value
        option_values: list, # List of objects with id and current_value
        cash_balance: float,
        notes: str = None
    ) -> MonthlySnapshot:
        # Validate: One snapshot per month
        from dateutil.relativedelta import relativedelta
        month_start = snapshot_date.replace(day=1)
        month_end = month_start + relativedelta(months=1) - relativedelta(days=1)
        
        existing_in_month = db.query(MonthlySnapshot).filter(
            MonthlySnapshot.snapshot_date >= month_start,
            MonthlySnapshot.snapshot_date <= month_end
        ).first()
        
        if existing_in_month:
            raise ValueError(f"A snapshot for {month_start.strftime('%B %Y')} already exists ({existing_in_month.snapshot_date}).")

        # Calculate totals
        stocks_total = sum(sv.current_value for sv in stock_values)
        options_total = sum(ov.current_value for ov in option_values)
        total_value = stocks_total + options_total + cash_balance
        
        # Enrich details for historical persistence
        snapshot_details = {
            "stocks": [],
            "options": []
        }
        
        # Stocks enrichment
        holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
        holding_map = {h.id: h for h in holdings}
        
        for sv in stock_values:
            if sv.id in holding_map:
                holding = holding_map[sv.id]
                implied_price = sv.current_value / holding.shares if holding.shares > 0 else 0
                
                snapshot_details["stocks"].append({
                    "id": holding.id,
                    "ticker": holding.ticker,
                    "shares": holding.shares,
                    "avg_cost_basis": holding.avg_cost_basis,
                    "current_value": sv.current_value,
                    "implied_price": implied_price
                })

        # Options enrichment
        from database import OptionStrategy, StrategyStatus
        options = db.query(OptionStrategy).filter(OptionStrategy.status == StrategyStatus.OPEN).all()
        option_map = {o.id: o for o in options}
        
        for ov in option_values:
            if ov.id in option_map:
                opt = option_map[ov.id]
                snapshot_details["options"].append({
                    "id": opt.id,
                    "ticker": opt.ticker,
                    "strategy_type": opt.strategy_type.value,
                    "quantity": opt.quantity,
                    "premium_paid": opt.premium_paid,
                    "current_value": ov.current_value
                })
        
        # Create record
        db_snapshot = MonthlySnapshot(
            snapshot_date=snapshot_date,
            total_stocks_value=stocks_total,
            total_options_value=options_total,
            total_bonds_value=0,
            cash_balance=cash_balance,
            total_portfolio_value=total_value,
            snapshot_details=snapshot_details,
            notes=notes
        )
        
        db.add(db_snapshot)
        db.commit()
        db.refresh(db_snapshot)

        # MATERIALIZE: Save implied stock prices to AssetPrice history
        for stock_detail in snapshot_details["stocks"]:
            ticker = stock_detail["ticker"]
            price = stock_detail["implied_price"]
            
            if price > 0:
                existing = db.query(AssetPrice).filter(
                    AssetPrice.ticker == ticker,
                    AssetPrice.price_date == snapshot_date
                ).first()
                
                if existing:
                    if existing.source != "manual":
                        existing.price = price
                        existing.source = "snapshot"
                        existing.snapshot_id = db_snapshot.id
                else:
                    db.add(AssetPrice(
                        ticker=ticker,
                        price_date=snapshot_date,
                        price=price,
                        source="snapshot",
                        snapshot_id=db_snapshot.id
                    ))
        
        db.commit()
        return db_snapshot
