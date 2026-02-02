"""
Bulk import router for adding portfolio in bulk.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel
from datetime import date
from typing import Optional

from database import get_db, StockHolding, StockTrade, OptionStrategy, TradeAction, StrategyType, StrategyStatus

router = APIRouter(prefix="/bulk", tags=["bulk"])


class BulkStockEntry(BaseModel):
    ticker: str
    shares: float
    avg_cost_basis: float
    trade_date: Optional[date] = None  # Defaults to import_date if not specified


class BulkOptionEntry(BaseModel):
    ticker: str
    strategy_type: str  # vertical_spread, leap, naked_option, synthetic_covered_call
    expiration_date: date
    quantity: int = 1
    premium_paid: float
    underlying_price_at_entry: Optional[float] = None
    # Strategy details as flat fields for simplicity
    direction: Optional[str] = None  # bullish/bearish for vertical
    low_strike: Optional[float] = None
    high_strike: Optional[float] = None
    strike: Optional[float] = None
    option_type: Optional[str] = None  # call/put
    action: Optional[str] = None  # buy/sell for leap


class BulkImportRequest(BaseModel):
    stocks: list[BulkStockEntry] = []
    options: list[BulkOptionEntry] = []
    cash_balance: float = 0
    import_date: Optional[date] = None


@router.post("/import")
def bulk_import_portfolio(data: BulkImportRequest, db: Session = Depends(get_db)):
    """
    Bulk import portfolio holdings.
    Creates actual trades for stocks (so they can be sold later) and option strategies.
    """
    import_date = data.import_date or date.today()
    stocks_added = 0
    options_added = 0
    
    # Import stocks - create trades which will update holdings
    for stock in data.stocks:
        ticker = stock.ticker.upper()
        
        # Get or create holding
        holding = db.query(StockHolding).filter(StockHolding.ticker == ticker).first()
        
        if not holding:
            holding = StockHolding(
                ticker=ticker,
                shares=0,
                avg_cost_basis=0,
                first_purchase_date=import_date
            )
            db.add(holding)
            db.flush()  # Get the ID
        
        # Create a buy trade for the imported shares
        # Create a buy trade for the imported shares
        trade = StockTrade(
            holding_id=holding.id,
            action=TradeAction.BUY,
            shares=stock.shares,
            price_per_share=stock.avg_cost_basis,
            total_amount=stock.shares * stock.avg_cost_basis,
            trade_date=stock.trade_date or import_date,
            notes=f"Bulk import"
        )
        db.add(trade)
        
        # Update the holding
        total_cost = holding.shares * holding.avg_cost_basis + stock.shares * stock.avg_cost_basis
        holding.shares += stock.shares
        if holding.shares > 0:
            holding.avg_cost_basis = total_cost / holding.shares
        
        stocks_added += 1
    
    # Import options
    for option in data.options:
        # Build strategy details based on type
        details = {}
        strategy_type = StrategyType(option.strategy_type)
        
        if strategy_type == StrategyType.VERTICAL_SPREAD:
            details = {
                "direction": option.direction or "bullish",
                "low_strike": option.low_strike or 0,
                "high_strike": option.high_strike or 0,
            }
        elif strategy_type == StrategyType.LEAP:
            details = {
                "strike": option.strike or 0,
                "option_type": option.option_type or "call",
                "action": option.action or "buy",
            }
        elif strategy_type == StrategyType.NAKED_OPTION:
            details = {
                "strike": option.strike or 0,
                "option_type": option.option_type or "call",
            }
        elif strategy_type == StrategyType.SYNTHETIC_COVERED_CALL:
            details = {
                "leap_strike": option.low_strike or 0,
                "short_call_strike": option.high_strike or 0,
            }
        
        strategy = OptionStrategy(
            ticker=option.ticker.upper(),
            strategy_type=strategy_type,
            expiration_date=option.expiration_date,
            quantity=option.quantity,
            premium_paid=option.premium_paid,
            underlying_price_at_entry=option.underlying_price_at_entry,
            strategy_details=details,
            entry_date=import_date,
            status=StrategyStatus.OPEN
        )
        db.add(strategy)
        options_added += 1
    
    # Update cash balance setting if provided
    if data.cash_balance > 0:
        from database import Settings
        # Update or create setting
        setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
        if setting:
            setting.value = str(data.cash_balance)
        else:
            db.add(Settings(key="initial_cash", value=str(data.cash_balance)))
    
    db.commit()
    
    return {
        "message": "Bulk import completed",
        "stocks_added": stocks_added,
        "options_added": options_added,
        "import_date": import_date.isoformat(),
        "cash_updated": data.cash_balance > 0
    }


@router.get("/template")
def get_import_template():
    """Get template/example for bulk import."""
    return {
        "stocks": [
            {"ticker": "AAPL", "shares": 100, "avg_cost_basis": 150.00, "trade_date": "2024-01-15"},
            {"ticker": "GOOGL", "shares": 50, "avg_cost_basis": 2800.00, "trade_date": "2024-06-01"},
        ],
        "options": [
            {
                "ticker": "AMZN",
                "strategy_type": "vertical_spread",
                "expiration_date": "2025-06-20",
                "quantity": 2,
                "premium_paid": 500,
                "direction": "bullish",
                "low_strike": 180,
                "high_strike": 200
            },
            {
                "ticker": "TSLA",
                "strategy_type": "leap",
                "expiration_date": "2026-01-16",
                "quantity": 1,
                "premium_paid": 2000,
                "strike": 200,
                "option_type": "call",
                "action": "buy"
            }
        ],
        "cash_balance": 15000
    }
