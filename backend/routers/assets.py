"""
Unified Assets Router - CRUD for all assets and their trades.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date
from typing import Optional, List

from database import get_db, Asset, Trade, AssetType, AssetStatus, TradeAction
from services.valuation_service import ValuationService
from services.portfolio_service import PortfolioService

router = APIRouter(prefix="/assets", tags=["assets"])

@router.get("")
def get_assets(ticker: Optional[str] = None, asset_type: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(Asset).filter(Asset.status == AssetStatus.OPEN)
    if ticker:
        query = query.filter(Asset.ticker == ticker.upper())
    if asset_type:
        query = query.filter(Asset.asset_type == AssetType(asset_type))
    
    assets = query.all()
    
    # Auto-fix: Close any assets with qty <= 0 that are incorrectly OPEN
    for a in assets:
        if a.quantity <= 0:
            a.status = AssetStatus.CLOSED
    db.commit()
    
    # Re-fetch after potential auto-fix
    assets = [a for a in assets if a.quantity > 0]
    
    result = []
    for a in assets:
        price = ValuationService.get_asset_price(a, db)
        # Metadata extraction
        exp_date_str = a.metadata_json.get("expiration_date")
        days_to_expiry = None
        if exp_date_str:
            try:
                days_to_expiry = (date.fromisoformat(exp_date_str) - date.today()).days
            except: pass

        result.append({
            "id": a.id,
            "ticker": a.ticker,
            "type": a.asset_type.value,
            "display_name": a.display_name,
            "quantity": a.quantity,
            "avg_cost_basis": a.avg_cost_basis,
            "current_price": price,
            "current_value": a.quantity * price,
            "expiration_date": exp_date_str,
            "days_to_expiry": days_to_expiry,
            "metadata": a.metadata_json
        })
    return result

@router.post("/trade")
def add_trade(trade_data: dict, db: Session = Depends(get_db)):
    """
    Unified trade endpoint.
    trade_data: { ticker, asset_type, action, quantity, price_per_unit, total_amount, ... }
    """
    try:
        db_trade = PortfolioService.add_trade(trade_data, db)
        return {"status": "success", "id": db_trade.id}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/{asset_id}/history")
def get_asset_history(asset_id: int, db: Session = Depends(get_db)):
    trades = db.query(Trade).filter(Trade.asset_id == asset_id).order_by(Trade.trade_date.desc()).all()
    return trades

@router.get("/trades/recent")
def get_recent_trades(limit: int = 20, db: Session = Depends(get_db)):
    trades = db.query(Trade).order_by(Trade.trade_date.desc()).limit(limit).all()
    from database import MonthlySnapshot
    latest_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).first()
    latest_snap_date = latest_snapshot.snapshot_date if latest_snapshot else None

    result = []
    for t in trades:
        asset = db.query(Asset).filter(Asset.id == t.asset_id).first()
        result.append({
            "id": t.id,
            "ticker": asset.ticker if asset else "UNKNOWN",
            "display_name": asset.display_name if asset else "Unknown",
            "type": asset.asset_type.value if asset else "unknown",
            "action": t.action.value,
            "quantity": t.quantity,
            "price_per_unit": t.price_per_unit,
            "total_amount": t.total_amount,
            "trade_date": t.trade_date,
            "can_delete": not latest_snap_date or t.trade_date > latest_snap_date
        })
    return result
@router.delete("/trades/{trade_id}")
def delete_trade(trade_id: int, db: Session = Depends(get_db)):
    try:
        PortfolioService.delete_trade(trade_id, db)
        return {"status": "success"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
