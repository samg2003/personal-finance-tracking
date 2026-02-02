"""
Enhanced snapshots router with per-asset value updates.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date
from typing import Optional
from pydantic import BaseModel

from database import get_db, MonthlySnapshot, StockHolding, OptionStrategy, StrategyStatus
from schemas import MonthlySnapshotCreate, MonthlySnapshotResponse
from services.price_service import get_prices_batch
from services.benchmark_service import recalculate_benchmark

router = APIRouter(prefix="/snapshots", tags=["snapshots"])


class AssetValueUpdate(BaseModel):
    id: int
    current_value: float


class SnapshotReconciliation(BaseModel):
    snapshot_date: Optional[date] = None
    stock_values: list[AssetValueUpdate] = []
    option_values: list[AssetValueUpdate] = []
    cash_balance: float = 0
    notes: Optional[str] = None


def calculate_stocks_value(db: Session) -> float:
    """Calculate total stock value from current holdings and live prices."""
    holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
    
    if not holdings:
        return 0
    
    tickers = [h.ticker for h in holdings]
    prices = get_prices_batch(tickers)
    
    total = 0
    for holding in holdings:
        price = prices.get(holding.ticker.upper())
        if price:
            total += price * holding.shares
    
    return total


@router.get("", response_model=list[MonthlySnapshotResponse])
def get_all_snapshots(db: Session = Depends(get_db)):
    """Get all monthly snapshots ordered by date."""
    snapshots = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date.desc()
    ).all()
    return [MonthlySnapshotResponse.model_validate(s) for s in snapshots]


@router.get("/latest", response_model=Optional[MonthlySnapshotResponse])
def get_latest_snapshot(db: Session = Depends(get_db)):
    """Get the most recent snapshot."""
    snapshot = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date.desc()
    ).first()
    
    if not snapshot:
        return None
    
    return MonthlySnapshotResponse.model_validate(snapshot)


@router.get("/reconciliation-data")
def get_reconciliation_data(
    force_refresh: bool = False,
    skip_prices: bool = False,
    db: Session = Depends(get_db)
):
    """
    Get all current assets for reconciliation/snapshot.
    Returns stocks with live prices (unless skip_prices=True) and all open options.
    force_refresh=True bypasses the cache.
    """
    # Get stock holdings with live prices
    holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
    tickers = [h.ticker for h in holdings]
    
    prices = {}
    if tickers and not skip_prices:
        prices = get_prices_batch(tickers, db=db, force_refresh=force_refresh)
    
    stocks_data = []
    for h in holdings:
        price = prices.get(h.ticker.upper())
        # If skip_prices or price fetch failed, default to cost basis or 0
        # If skip_prices is True, we return None for current_price to indicate it's not loaded
        if skip_prices:
             value = h.avg_cost_basis * h.shares
        else:
             value = (price * h.shares) if price else (h.avg_cost_basis * h.shares)

        stocks_data.append({
            "id": h.id,
            "ticker": h.ticker,
            "shares": h.shares,
            "current_price": price if not skip_prices else None,
            "current_value": value,
            "avg_cost_basis": h.avg_cost_basis,
        })
    
    # Get open options
    options = db.query(OptionStrategy).filter(
        OptionStrategy.status == StrategyStatus.OPEN
    ).order_by(OptionStrategy.ticker).all()
    
    from routers.options import get_strategy_display_name
    
    options_data = []
    for o in options:
        days_to_expiry = (o.expiration_date - date.today()).days
        # Options don't have live prices yet, use premium or previous value
        current_val = o.premium_paid * o.quantity
        
        options_data.append({
            "id": o.id,
            "ticker": o.ticker,
            "display_name": get_strategy_display_name(o),
            "strategy_type": o.strategy_type.value,
            "expiration_date": o.expiration_date.isoformat(),
            "days_to_expiry": days_to_expiry,
            "quantity": o.quantity,
            "premium_paid": o.premium_paid,
            "current_value": current_val,
        })
    
    # Get last snapshot for cash/bonds defaults
    last_snapshot = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date.desc()
    ).first()
    
    return {
        "snapshot_date": date.today().isoformat(),
        "stocks": stocks_data,
        "options": options_data,
        "bonds_value": 0,  # Deprecated, always 0
        "cash_balance": (last_snapshot.total_bonds_value + last_snapshot.cash_balance) if last_snapshot else 0,
        "stocks_total": sum(s["current_value"] for s in stocks_data),
        "options_total": sum(o["current_value"] for o in options_data),
    }


@router.post("/reconcile", response_model=MonthlySnapshotResponse)
def create_reconciliation_snapshot(data: SnapshotReconciliation, db: Session = Depends(get_db)):
    """
    Create a snapshot from reconciliation data with per-asset values.
    """
    snapshot_date = data.snapshot_date or date.today()
    
    # Update price cache with user-provided values so other parts of the app (Trades, etc) show updated values
    from services.price_service import set_price_manually
    
    holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
    holding_map = {h.id: h for h in holdings}
    
    for sv in data.stock_values:
        if sv.id in holding_map:
            holding = holding_map[sv.id]
            # Calculate implied price: Total Value / Shares
            if holding.shares > 0 and sv.current_value > 0:
                implied_price = sv.current_value / holding.shares
                set_price_manually(holding.ticker, implied_price, db=db)
    
    # Check if snapshot for this date already exists
    existing = db.query(MonthlySnapshot).filter(
        MonthlySnapshot.snapshot_date == snapshot_date
    ).first()
    
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Snapshot for {snapshot_date} already exists."
        )
    
    # Prepare detailed breakdown for persistence
    # We enrich the input (which is just ID/Value) with Ticker/Shares so history is self-contained
    snapshot_details = {
        "stocks": [],
        "options": []
    }
    
    for sv in data.stock_values:
        if sv.id in holding_map:
            holding = holding_map[sv.id]
            snapshot_details["stocks"].append({
                "id": holding.id,
                "ticker": holding.ticker,
                "shares": holding.shares,
                "avg_cost_basis": holding.avg_cost_basis,
                "current_value": sv.current_value,
                "implied_price": sv.current_value / holding.shares if holding.shares > 0 else 0
            })

    # Enrich options similarly
    options = db.query(OptionStrategy).filter(OptionStrategy.status == StrategyStatus.OPEN).all()
    option_map = {o.id: o for o in options}
    
    for ov in data.option_values:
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

    # Calculate totals from provided values
    stocks_value = sum(sv.current_value for sv in data.stock_values)
    options_value = sum(ov.current_value for ov in data.option_values)
    
    total_value = stocks_value + options_value + data.cash_balance
    
    db_snapshot = MonthlySnapshot(
        snapshot_date=snapshot_date,
        total_stocks_value=stocks_value,
        total_options_value=options_value,
        total_bonds_value=0,  # Consolidated into cash_balance
        cash_balance=data.cash_balance,
        total_portfolio_value=total_value,
        snapshot_details=snapshot_details,
        notes=data.notes
    )
    
    db.add(db_snapshot)
    db.commit()
    db.refresh(db_snapshot)
    
    # Recalculate S&P 500 benchmark
    recalculate_benchmark(db)
    
    return MonthlySnapshotResponse.model_validate(db_snapshot)


@router.get("/prefill")
def get_prefilled_snapshot(db: Session = Depends(get_db)):
    """Pre-fill data for new snapshot (simplified version)."""
    last_snapshot = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date.desc()
    ).first()
    
    stocks_value = calculate_stocks_value(db)
    
    return {
        "snapshot_date": date.today(),
        "total_stocks_value": stocks_value,
        "total_options_value": last_snapshot.total_options_value if last_snapshot else 0,
        "total_bonds_value": last_snapshot.total_bonds_value if last_snapshot else 0,
        "cash_balance": last_snapshot.cash_balance if last_snapshot else 0,
        "stocks_auto_calculated": True
    }


@router.post("", response_model=MonthlySnapshotResponse)
def create_snapshot(snapshot: MonthlySnapshotCreate, db: Session = Depends(get_db)):
    """Create a new monthly snapshot (simple version)."""
    snapshot_date = snapshot.snapshot_date or date.today()
    
    existing = db.query(MonthlySnapshot).filter(
        MonthlySnapshot.snapshot_date == snapshot_date
    ).first()
    
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Snapshot for {snapshot_date} already exists. Use PUT to update."
        )
    
    total_value = (
        snapshot.total_stocks_value +
        snapshot.total_options_value +
        snapshot.total_bonds_value +
        snapshot.cash_balance
    )
    
    db_snapshot = MonthlySnapshot(
        snapshot_date=snapshot_date,
        total_stocks_value=snapshot.total_stocks_value,
        total_options_value=snapshot.total_options_value,
        total_bonds_value=snapshot.total_bonds_value,
        cash_balance=snapshot.cash_balance,
        total_portfolio_value=total_value,
        snapshot_details=snapshot.snapshot_details,
        notes=snapshot.notes
    )
    
    db.add(db_snapshot)
    db.commit()
    db.refresh(db_snapshot)
    
    recalculate_benchmark(db)
    
    return MonthlySnapshotResponse.model_validate(db_snapshot)


@router.put("/{snapshot_id}", response_model=MonthlySnapshotResponse)
def update_snapshot(
    snapshot_id: int,
    snapshot: MonthlySnapshotCreate,
    db: Session = Depends(get_db)
):
    """Update an existing snapshot."""
    db_snapshot = db.query(MonthlySnapshot).filter(
        MonthlySnapshot.id == snapshot_id
    ).first()
    
    if not db_snapshot:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    
    db_snapshot.total_stocks_value = snapshot.total_stocks_value
    db_snapshot.total_options_value = snapshot.total_options_value
    db_snapshot.total_bonds_value = snapshot.total_bonds_value
    db_snapshot.cash_balance = snapshot.cash_balance
    db_snapshot.total_portfolio_value = (
        snapshot.total_stocks_value +
        snapshot.total_options_value +
        snapshot.total_bonds_value +
        snapshot.cash_balance
    )
    db_snapshot.snapshot_details = snapshot.snapshot_details
    db_snapshot.notes = snapshot.notes
    
    db.commit()
    db.refresh(db_snapshot)
    
    recalculate_benchmark(db)
    
    return MonthlySnapshotResponse.model_validate(db_snapshot)


@router.delete("/{snapshot_id}")
def delete_snapshot(snapshot_id: int, db: Session = Depends(get_db)):
    """Delete a snapshot."""
    snapshot = db.query(MonthlySnapshot).filter(
        MonthlySnapshot.id == snapshot_id
    ).first()
    
    if not snapshot:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    
    db.delete(snapshot)
    db.commit()
    
    recalculate_benchmark(db)
    
    return {"message": "Snapshot deleted successfully"}
