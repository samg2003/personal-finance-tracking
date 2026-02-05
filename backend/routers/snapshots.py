"""
Unified snapshots router supporting the new Asset model.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date
from typing import Optional
from pydantic import BaseModel

from database import get_db, MonthlySnapshot, Asset, AssetStatus, AssetType, AssetPrice
from schemas import MonthlySnapshotResponse
from services.portfolio_service import PortfolioService
from services.valuation_service import ValuationService
from services.benchmark_service import recalculate_benchmark

router = APIRouter(prefix="/snapshots", tags=["snapshots"])

class AssetValueUpdate(BaseModel):
    id: int
    current_value: float

class SnapshotReconciliation(BaseModel):
    snapshot_date: Optional[date] = None
    asset_values: Optional[list[AssetValueUpdate]] = None # Kept for robust parsing
    stock_values: Optional[list[AssetValueUpdate]] = None
    option_values: Optional[list[AssetValueUpdate]] = None
    cash_balance: float = 0
    sp500_price: Optional[float] = None
    notes: Optional[str] = None

class SnapshotUpdate(BaseModel):
    snapshot_date: Optional[date] = None
    cash_balance: Optional[float] = None
    notes: Optional[str] = None
    voo_price: Optional[float] = None
    snapshot_details: Optional[dict] = None
    # Legacy fields
    total_stocks_value: Optional[float] = None
    total_options_value: Optional[float] = None

@router.put("/{snapshot_id}")
def update_snapshot(snapshot_id: int, data: SnapshotUpdate, db: Session = Depends(get_db)):
    """Update high-level snapshot values."""
    snapshot = db.query(MonthlySnapshot).get(snapshot_id)
    if not snapshot:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    
    try:
        # Update fields if provided
        if data.snapshot_date:
            snapshot.snapshot_date = data.snapshot_date
        
        if data.cash_balance is not None:
            snapshot.cash_balance = data.cash_balance
        if data.notes is not None:
            snapshot.notes = data.notes
            
        # Handle VOO Price Update
        if data.voo_price is not None:
            from services.price_service import set_price_manually
            set_price_manually("VOO", data.voo_price, db, snapshot.snapshot_date, source="snapshot", commit_db=False)
            
        # Handle Details & Consistency
        if data.snapshot_details:
            snapshot.snapshot_details = data.snapshot_details
            
            # Recalculate totals from details
            stocks = data.snapshot_details.get("stocks", [])
            options = data.snapshot_details.get("options", [])
            
            snapshot.total_stocks_value = sum(item.get("current_value", 0) for item in stocks)
            snapshot.total_options_value = sum(item.get("current_value", 0) for item in options)
            
            # Update Individual Asset Prices
            for item in stocks + options:
                ticker = item.get("ticker")
                val = item.get("current_value", 0)
                qty = item.get("quantity", 0)
                asset_id = item.get("id")
                
                if ticker and qty > 0:
                    unit_price = round(val / qty, 2)
                    PortfolioService._save_snapshot_price(db, ticker, unit_price, snapshot.snapshot_date, asset_id=asset_id)
                    
        elif data.total_stocks_value is not None or data.total_options_value is not None:
             # Legacy/Manual override if details not provided
             if data.total_stocks_value is not None:
                 snapshot.total_stocks_value = data.total_stocks_value
             if data.total_options_value is not None:
                 snapshot.total_options_value = data.total_options_value
            
        # Recalculate total
        snapshot.total_portfolio_value = (
            snapshot.total_stocks_value + 
            snapshot.total_options_value + 
            snapshot.total_bonds_value + 
            snapshot.cash_balance
        )
        
        db.commit()
        
        # Trigger benchmark recalculation as history changed
        recalculate_benchmark(db)
        
        return {"status": "success"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

@router.get("", response_model=list[MonthlySnapshotResponse])
def get_all_snapshots(db: Session = Depends(get_db)):
    snapshots = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).all()
    results = []
    
    from services.price_service import get_sp500_price
    
    for s in snapshots:
        resp = MonthlySnapshotResponse.model_validate(s)
        # Fetch VOO price for this date
        try:
             price = get_sp500_price(s.snapshot_date.isoformat(), db)
             resp.voo_price = price
        except:
             pass
        results.append(resp)
        
    return results

@router.get("/reconciliation-data")
def get_reconciliation_data(db: Session = Depends(get_db)):
    """
    Get all current open assets for the reconciliation form.
    """
    open_assets = db.query(Asset).filter(Asset.status == AssetStatus.OPEN).all()
    
    stocks = []
    options = []
    
    for a in open_assets:
        price = ValuationService.get_asset_price(a, db)
        if a.asset_type == AssetType.STOCK:
            stocks.append({
                "id": a.id,
                "ticker": a.ticker,
                "shares": round(a.quantity, 3), # Ticker/Shares usually 3 decimals
                "current_price": round(price, 2),
                "current_value": round(a.quantity * price, 2),
                "avg_cost_basis": round(a.avg_cost_basis, 2)
            })
        else:
            options.append({
                "id": a.id,
                "ticker": a.ticker,
                "display_name": a.display_name,
                "quantity": a.quantity,
                "current_price": round(price, 2),
                "current_value": round(a.quantity * price, 2),
                "expiration_date": a.metadata_json.get("expiration_date") if a.metadata_json else None,
                "days_to_expiry": 0 # Logic could be added if needed
            })

    last_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).first()
    
    # Calculate net trade flow since last snapshot
    net_trade_flow = 0
    if last_snapshot:
        from database import Trade, TradeAction
        trades = db.query(Trade).filter(
            Trade.trade_date > last_snapshot.snapshot_date
        ).all()
        for t in trades:
            if t.action == TradeAction.SELL:
                net_trade_flow += abs(t.total_amount)
            else:
                net_trade_flow -= abs(t.total_amount)

    from services.price_service import get_sp500_price
    voo_price = get_sp500_price(db=db)

    return {
        "snapshot_date": date.today().isoformat(),
        "stocks": stocks,
        "options": options,
        "voo_price": round(voo_price, 2) if voo_price else None,
        "last_cash_balance": round(last_snapshot.cash_balance, 2) if last_snapshot else 0,
        "last_total_value": round(last_snapshot.total_portfolio_value, 2) if last_snapshot else 0,
        "net_trade_flow_since_last": round(net_trade_flow, 2),
        "stocks_total": round(sum(s["current_value"] for s in stocks), 2),
        "options_total": round(sum(o["current_value"] for o in options), 2)
    }

@router.post("/reconcile", response_model=MonthlySnapshotResponse)
def create_reconciliation_snapshot(data: SnapshotReconciliation, db: Session = Depends(get_db)):
    """
    Create a snapshot from consolidated asset values.
    """
    try:
        # Merge all provided values into one list for the service
        asset_values = []
        if data.asset_values:
            asset_values.extend([v.model_dump() for v in data.asset_values])
        if data.stock_values:
            asset_values.extend([v.model_dump() for v in data.stock_values])
        if data.option_values:
            asset_values.extend([v.model_dump() for v in data.option_values])
        
        if data.sp500_price:
            from services.price_service import set_price_manually
            set_price_manually("VOO", data.sp500_price, db, data.snapshot_date or date.today(), source="snapshot", commit_db=False)

        db_snapshot = PortfolioService.create_snapshot(
            db=db,
            snapshot_date=data.snapshot_date or date.today(),
            asset_values=asset_values,
            cash_balance=data.cash_balance,
            notes=data.notes
        )
        recalculate_benchmark(db)
        return MonthlySnapshotResponse.model_validate(db_snapshot)
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

@router.delete("/{snapshot_id}")
def delete_snapshot(snapshot_id: int, db: Session = Depends(get_db)):
    snapshot = db.query(MonthlySnapshot).filter(MonthlySnapshot.id == snapshot_id).first()
    if not snapshot:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    
    # Clean up associated snapshot prices
    db.query(AssetPrice).filter(
        AssetPrice.price_date == snapshot.snapshot_date,
        AssetPrice.source == "snapshot"
    ).delete()
    
    db.delete(snapshot)
    db.commit()
    recalculate_benchmark(db)
    return {"message": "Snapshot deleted"}
