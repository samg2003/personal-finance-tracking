
import logging
from datetime import date
from sqlalchemy.orm import Session
from database import Trade, Asset, AssetStatus, AssetType, TradeAction, MonthlySnapshot, AssetPrice
# No schema imports needed for core logic as dict is passed

logger = logging.getLogger(__name__)

class PortfolioService:
    """
    Unified Service for handling all asset transactions and states.
    """

    @staticmethod
    def generate_descriptive_name(ticker: str, asset_type: AssetType, metadata: dict) -> str:
        if asset_type == AssetType.STOCK:
            return f"{ticker} Stock"
        
        # Option formatting
        # Example: AMZN 130/150 C Nov 5 27
        strategy = metadata.get("strategy_type", "option")
        exp_date_str = metadata.get("expiration_date")
        
        # Format Expiry: Nov 5 27
        formatted_expiry = ""
        if exp_date_str:
            try:
                dt = date.fromisoformat(exp_date_str)
                formatted_expiry = dt.strftime("%b %d %y") # Nov 05 27
            except:
                formatted_expiry = exp_date_str

        # Format strikes and type
        strikes = ""
        o_type = "" # C/P
        
        # Helper to get field from metadata or nested strategy_details/leap
        def get_meta(key):
            val = metadata.get(key)
            if val is None and "strategy_details" in metadata:
                val = metadata["strategy_details"].get(key)
            if val is None and "leap" in metadata:
                val = metadata["leap"].get(key)
            return val

        # Helper to format strike (strip .0 if integer)
        def format_strike(s):
            if s is None: return None
            try:
                f = float(s)
                if f == int(f): return str(int(f))
                return str(f)
            except: return str(s)

        if strategy == "vertical_spread":
            low = get_meta("low_strike")
            high = get_meta("high_strike")
            if low is not None and high is not None:
                strikes = f"{format_strike(low)}/{format_strike(high)}"
            raw_type = get_meta("option_type") or "call"
            o_type = "C" if "call" in str(raw_type).lower() else "P"
        elif strategy in ["leap", "naked_option"]:
            strike = get_meta("strike")
            if strike is not None:
                strikes = format_strike(strike)
            raw_type = get_meta("option_type") or "call"
            o_type = "C" if "call" in str(raw_type).lower() else "P"
        elif strategy == "synthetic_covered_call":
            leap = get_meta("leap_strike")
            short = get_meta("short_call_strike")
            if leap is not None and short is not None:
                strikes = f"{format_strike(leap)}/{format_strike(short)}"
            o_type = "C"
        
        parts = [ticker]
        if strikes: parts.append(str(strikes))
        if o_type: parts.append(o_type)
        if formatted_expiry: parts.append(formatted_expiry)
        
        return " ".join([p for p in parts if p]).strip()

    @staticmethod
    def add_trade(trade_data: dict, db: Session) -> Trade:
        """
        Generic add_trade for all asset types.
        trade_data: { ticker, action, quantity, price_per_unit, total_amount, asset_type, asset_id (optional), ... }
        """
        ticker = trade_data["ticker"].upper()
        asset_type = AssetType(trade_data["asset_type"])
        
        trade_date = trade_data.get("trade_date")
        if isinstance(trade_date, str):
            try:
                trade_date = date.fromisoformat(trade_date)
            except ValueError:
                trade_date = date.today() # Fallback
        elif not trade_date:
            trade_date = date.today()
        asset_id = trade_data.get("asset_id")
        
        # 1. Find or Create Asset
        asset = None
        if asset_id:
            asset = db.query(Asset).get(asset_id)
        
        if not asset:
            # Fallback to Ticker-based search for stocks or Identity-based for options
            if asset_type == AssetType.STOCK:
                asset = db.query(Asset).filter(
                    Asset.ticker == ticker, 
                    Asset.asset_type == AssetType.STOCK
                ).first()
                if not asset:
                    asset = Asset(
                        ticker=ticker,
                        asset_type=AssetType.STOCK,
                        display_name=f"{ticker} Stock",
                        quantity=0,
                        avg_cost_basis=0
                    )
                    db.add(asset)
                    db.flush()
            else:
                # For options, we usually create a NEW asset representing the strategy
                # BUT we should look for an existing identical strategy first
                # Extract metadata from flat trade_data if not explicitly provided
                metadata = trade_data.get("metadata", {})
                if not metadata:
                    # Common option metadata keys
                    meta_keys = [
                        "strategy_type", "expiration_date", "underlying_price_at_entry", 
                        "entry_date", "notes", "vertical_spread", "leap", 
                        "naked_option", "synthetic_covered_call"
                    ]
                    metadata = {k: trade_data[k] for k in meta_keys if k in trade_data}
                    # Also include strike/type detail for convenience if flat
                    for extra in ["strike", "option_type", "direction", "low_strike", "high_strike"]:
                        if extra in trade_data:
                            metadata[extra] = trade_data[extra]

                display_name = PortfolioService.generate_descriptive_name(ticker, AssetType.OPTION, metadata)
                
                # IDENTITY CHECK: Ticker + Display Name (which encodes strategy/expiry/strikes)
                asset = db.query(Asset).filter(
                    Asset.ticker == ticker,
                    Asset.asset_type == AssetType.OPTION,
                    Asset.display_name == display_name,
                    Asset.status == AssetStatus.OPEN
                ).first()

                if not asset:
                    # For options, we ensure a "base" stock asset exists to serve as the underlying.
                    base_stock = db.query(Asset).filter(
                        Asset.ticker == ticker, 
                        Asset.asset_type == AssetType.STOCK
                    ).first()
                    
                    if not base_stock:
                        base_stock = Asset(
                            ticker=ticker,
                            asset_type=AssetType.STOCK,
                            display_name=f"{ticker} Stock",
                            quantity=0,
                            avg_cost_basis=0
                        )
                        db.add(base_stock)
                        db.flush()

                    asset = Asset(
                        ticker=ticker,
                        asset_type=AssetType.OPTION,
                        display_name=display_name,
                        quantity=0,
                        avg_cost_basis=0,
                        metadata_json=metadata,
                        underlying_asset_id=base_stock.id
                    )
                    db.add(asset)
                    db.flush()

        # 2. Update Asset State
        if trade_data["action"] == "buy":
            # Recalculate Avg Cost Basis
            total_cost = asset.quantity * asset.avg_cost_basis + trade_data["total_amount"]
            asset.quantity += trade_data["quantity"]
            if asset.quantity > 0:
                asset.avg_cost_basis = total_cost / asset.quantity
            asset.status = AssetStatus.OPEN
        elif trade_data["action"] == "sell":
            asset.quantity -= trade_data["quantity"]
            if asset.quantity <= 0:
                asset.status = AssetStatus.CLOSED
        
        # 3. Record Trade in Ledger
        skip_cash_update = trade_data.get("skip_cash_update", False)
        db_trade = Trade(
            asset_id=asset.id,
            trade_date=trade_date,
            action=TradeAction(trade_data["action"]),
            quantity=trade_data["quantity"],
            price_per_unit=trade_data["price_per_unit"],
            total_amount=trade_data["total_amount"],
            underlying_price=trade_data.get("underlying_price"),
            notes=trade_data.get("notes"),
            is_grant=1 if skip_cash_update else 0
        )
        db.add(db_trade)
        
        # 4. Update Cash Balance (only for trades AFTER the latest snapshot date)
        if not skip_cash_update:
            latest_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).first()
            # Only update cash if this trade is AFTER the snapshot (don't modify historical snapshots)
            if latest_snapshot and trade_date > latest_snapshot.snapshot_date:
                if trade_data["action"] == "buy":
                    # Buying reduces cash
                    latest_snapshot.cash_balance -= trade_data["total_amount"]
                    logger.info(f"Cash reduced by ${trade_data['total_amount']:.2f} for {ticker} buy. New balance: ${latest_snapshot.cash_balance:.2f}")
                elif trade_data["action"] == "sell":
                    # Selling increases cash
                    latest_snapshot.cash_balance += trade_data["total_amount"]
                    logger.info(f"Cash increased by ${trade_data['total_amount']:.2f} for {ticker} sell. New balance: ${latest_snapshot.cash_balance:.2f}")
        
        # 5. Update Price Cache (if stock)
        if asset_type == AssetType.STOCK and trade_date >= date.today():
            PortfolioService._update_price_cache(db, ticker, trade_data["price_per_unit"], trade_date, asset_id=asset.id)
        elif asset_type == AssetType.OPTION:
            # Also cache option price from trade if fresh
            PortfolioService._update_price_cache(db, ticker, trade_data["price_per_unit"], trade_date, asset_id=asset.id)

        db.commit()
        db.refresh(db_trade)
        return db_trade

    @staticmethod
    def _update_price_cache(db: Session, ticker: str, price: float, trade_date: date, asset_id: int = None):
        existing = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker,
            AssetPrice.price_date == trade_date,
            AssetPrice.asset_id == asset_id
        ).first()
        if existing:
            if existing.source != "manual":
                existing.price = price
                existing.source = "trade"
        else:
            db.add(AssetPrice(
                ticker=ticker,
                price=price,
                price_date=trade_date,
                asset_id=asset_id,
                source="trade"
            ))

    @staticmethod
    def create_snapshot(
        db: Session,
        snapshot_date: date,
        asset_values: list, # List of {id: asset_id, current_value: val}
        cash_balance: float,
        notes: str = None
    ) -> MonthlySnapshot:
        # Validate month
        from dateutil.relativedelta import relativedelta
        month_start = snapshot_date.replace(day=1)
        month_end = month_start + relativedelta(months=1) - relativedelta(days=1)
        
        if db.query(MonthlySnapshot).filter(
            MonthlySnapshot.snapshot_date >= month_start,
            MonthlySnapshot.snapshot_date <= month_end
        ).first():
            raise ValueError("Snapshot already exists for this month.")

        # Calculate totals
        stocks_total = 0
        options_total = 0
        
        snapshot_details = {"stocks": [], "options": []}
        asset_map = {a.id: a for a in db.query(Asset).all()}
        
        for av in asset_values:
            asset = asset_map.get(av["id"])
            if not asset: continue
            
            val = round(av["current_value"], 2)
            if asset.asset_type == AssetType.STOCK:
                stocks_total += val
                # Save unit price specifically for this stock asset
                unit_price = round(val / asset.quantity, 2) if asset.quantity > 0 else 0
                if unit_price > 0:
                    PortfolioService._save_snapshot_price(db, asset.ticker, unit_price, snapshot_date, asset_id=asset.id)
                
                snapshot_details["stocks"].append({
                    "id": asset.id,
                    "ticker": asset.ticker,
                    "quantity": asset.quantity,
                    "shares": asset.quantity, # Legacy compatibility
                    "current_value": val
                })
            else:
                options_total += val
                implied_unit_price = round(val / asset.quantity, 2) if asset.quantity > 0 else val
                PortfolioService._save_snapshot_price(db, asset.ticker, implied_unit_price, snapshot_date, asset_id=asset.id)
                
                snapshot_details["options"].append({
                    "id": asset.id,
                    "ticker": asset.ticker,
                    "display_name": asset.display_name,
                    "strategy_type": asset.metadata_json.get("strategy_type", "option") if asset.metadata_json else "option",
                    "quantity": asset.quantity,
                    "current_value": val
                })

        stocks_total = round(stocks_total, 2)
        options_total = round(options_total, 2)
        cash_balance = round(cash_balance, 2)
        total_value = round(stocks_total + options_total + cash_balance, 2)
        db_snapshot = MonthlySnapshot(
            snapshot_date=snapshot_date,
            total_stocks_value=stocks_total,
            total_options_value=options_total,
            cash_balance=cash_balance,
            total_portfolio_value=total_value,
            snapshot_details=snapshot_details,
            notes=notes
        )
        db.add(db_snapshot)
        db.commit()
        db.refresh(db_snapshot)
        return db_snapshot

    @staticmethod
    def _save_snapshot_price(db: Session, ticker: str, price: float, snapshot_date: date, asset_id: int = None):
        if price <= 0: return
        existing = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker, 
            AssetPrice.price_date == snapshot_date,
            AssetPrice.asset_id == asset_id
        ).first()
        if existing:
            if existing.source != "manual":
                existing.price = price
                existing.source = "snapshot"
        else:
            db.add(AssetPrice(ticker=ticker, price=price, price_date=snapshot_date, asset_id=asset_id, source="snapshot"))
    @staticmethod
    def delete_trade(trade_id: int, db: Session):
        trade = db.query(Trade).get(trade_id)
        if not trade:
            raise Exception("Trade not found")
        
        # Check snapshot constraint: Snapshots on or after trade date block deletion
        snapshot = db.query(MonthlySnapshot).filter(MonthlySnapshot.snapshot_date >= trade.trade_date).first()
        if snapshot:
            raise Exception(f"Cannot delete trade: Snapshot exists on or after {trade.trade_date}")
            
        asset = trade.asset
        
        # Reverse cash impact if this was NOT a grant trade AND trade is after snapshot date
        if not trade.is_grant:
            latest_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).first()
            # Only reverse cash if this trade was AFTER the snapshot (matches add logic)
            if latest_snapshot and trade.trade_date > latest_snapshot.snapshot_date:
                if trade.action == TradeAction.BUY:
                    # Deleting a buy = refund cash
                    latest_snapshot.cash_balance += trade.total_amount
                    logger.info(f"Cash refunded ${trade.total_amount:.2f} for deleted {asset.ticker} buy. New balance: ${latest_snapshot.cash_balance:.2f}")
                elif trade.action == TradeAction.SELL:
                    # Deleting a sell = take back cash
                    latest_snapshot.cash_balance -= trade.total_amount
                    logger.info(f"Cash reduced ${trade.total_amount:.2f} for deleted {asset.ticker} sell. New balance: ${latest_snapshot.cash_balance:.2f}")
        
        # Remove cached price for this trade date if exists
        # This keeps the price history clean if the trade established a price point
        db.query(AssetPrice).filter(
            AssetPrice.ticker == asset.ticker,
            AssetPrice.price_date == trade.trade_date,
            AssetPrice.asset_id == asset.id
        ).delete()
        
        db.delete(trade)
        db.flush()
        
        # Recalculate asset state by replaying history
        PortfolioService.recalculate_asset_state(asset.id, db)
        db.commit()

    @staticmethod
    def recalculate_asset_state(asset_id: int, db: Session):
        asset = db.query(Asset).get(asset_id)
        if not asset: return

        trades = db.query(Trade).filter(Trade.asset_id == asset_id).order_by(Trade.trade_date.asc(), Trade.id.asc()).all()
        
        if not trades:
            asset.quantity = 0
            asset.avg_cost_basis = 0
            asset.status = AssetStatus.CLOSED
            return
            
        current_qty = 0
        current_basis = 0
        
        for t in trades:
            if t.action == TradeAction.BUY:
                # New Avg Cost = (Old Total Cost + New Trade Cost) / New Total Qty
                old_total_cost = current_qty * current_basis
                current_qty += t.quantity
                if current_qty > 0:
                    current_basis = (old_total_cost + t.total_amount) / current_qty
            elif t.action == TradeAction.SELL:
                current_qty -= t.quantity
                # Average cost basis doesn't change on sell
                if current_qty <= 0:
                    current_qty = 0
                    current_basis = 0
        
        asset.quantity = current_qty
        asset.avg_cost_basis = current_basis
        asset.status = AssetStatus.OPEN if current_qty > 0 else AssetStatus.CLOSED
