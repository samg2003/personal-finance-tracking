"""
Bulk import router for adding portfolio in bulk.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel
from datetime import date
from typing import Optional

from database import get_db, AssetType, StrategyType
from services.portfolio_service import PortfolioService

router = APIRouter(prefix="/bulk", tags=["bulk"])

class BulkStockEntry(BaseModel):
    ticker: str
    shares: float
    avg_cost_basis: float
    trade_date: Optional[date] = None

class BulkOptionEntry(BaseModel):
    ticker: str
    strategy_type: str
    expiration_date: date
    quantity: int = 1
    premium_paid: float
    underlying_price_at_entry: Optional[float] = None
    direction: Optional[str] = None
    low_strike: Optional[float] = None
    high_strike: Optional[float] = None
    strike: Optional[float] = None
    option_type: Optional[str] = None
    action: Optional[str] = None

class BulkImportRequest(BaseModel):
    stocks: list[BulkStockEntry] = []
    options: list[BulkOptionEntry] = []
    cash_balance: float = 0
    import_date: Optional[date] = None

@router.get("/template")
def get_bulk_template():
    return {
        "stocks": [
            {"ticker": "AMZN", "shares": 10.5, "avg_cost_basis": 150.0, "trade_date": "2024-01-01"}
        ],
        "options": [
            {
                "ticker": "AMZN",
                "strategy_type": "vertical_spread",
                "expiration_date": "2024-12-20",
                "quantity": 1,
                "premium_paid": 5.20,
                "direction": "bullish",
                "low_strike": 140,
                "high_strike": 160,
                "option_type": "call"
            }
        ],
        "cash_balance": 5000.0,
        "import_date": date.today().isoformat()
    }

@router.post("/import")
def bulk_import_portfolio(data: BulkImportRequest, db: Session = Depends(get_db)):
    import_date = data.import_date or date.today()
    
    for s in data.stocks:
        PortfolioService.add_trade({
            "ticker": s.ticker,
            "asset_type": AssetType.STOCK,
            "action": "buy",
            "quantity": s.shares,
            "price_per_unit": s.avg_cost_basis,
            "total_amount": s.shares * s.avg_cost_basis,
            "trade_date": s.trade_date or import_date,
            "notes": "Bulk import"
        }, db)
    
    for o in data.options:
        # Construct metadata for unified model
        metadata = {
            "strategy_type": o.strategy_type,
            "expiration_date": o.expiration_date.isoformat(),
            "underlying_at_entry": o.underlying_price_at_entry,
            "direction": o.direction,
            "low_strike": o.low_strike,
            "high_strike": o.high_strike,
            "strike": o.strike,
            "option_type": o.option_type
        }
        
        PortfolioService.add_trade({
            "ticker": o.ticker,
            "asset_type": AssetType.OPTION,
            "action": "buy",
            "quantity": o.quantity,
            "price_per_unit": o.premium_paid,
            "total_amount": o.quantity * o.premium_paid,
            "trade_date": import_date,
            "metadata": metadata,
            "notes": "Bulk import"
        }, db)
        
    if data.cash_balance > 0:
        from database import Settings
        setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
        if setting: setting.value = str(data.cash_balance)
        else: db.add(Settings(key="initial_cash", value=str(data.cash_balance)))
        db.commit()

    return {"status": "success", "stocks_added": len(data.stocks), "options_added": len(data.options)}
