"""
Options router - CRUD for options strategies.
Tracks strategies at the strategy level, not individual legs.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date, timedelta
from typing import Optional

from database import get_db, OptionStrategy, StrategyType, StrategyStatus, MonthlySnapshot
from schemas import (
    OptionStrategyCreate, OptionStrategyResponse, CloseStrategyRequest,
    TickerExposure
)

router = APIRouter(prefix="/options", tags=["options"])

EXPIRY_WARNING_DAYS = 90  # 3 months


def get_strategy_display_name(strategy: OptionStrategy) -> str:
    """Generate a human-readable display name for a strategy."""
    details = strategy.strategy_details or {}
    st = strategy.strategy_type
    
    if st == StrategyType.VERTICAL_SPREAD:
        direction = details.get("direction", "")
        low = details.get("low_strike", "?")
        high = details.get("high_strike", "?")
        return f"{direction.title()} {low}/{high} Spread"
    
    elif st == StrategyType.LEAP:
        strike = details.get("strike", "?")
        opt_type = details.get("option_type", "call").upper()
        action = details.get("action", "buy").title()
        return f"{action} {strike} {opt_type} LEAP"
    
    elif st == StrategyType.NAKED_OPTION:
        strike = details.get("strike", "?")
        opt_type = details.get("option_type", "call").upper()
        return f"Naked {strike} {opt_type}"
    
    elif st == StrategyType.SYNTHETIC_COVERED_CALL:
        leap = details.get("leap_strike", "?")
        short = details.get("short_call_strike", "?")
        return f"SCC {leap}/{short}"
    
    return strategy.strategy_type.value.replace("_", " ").title()


def enrich_strategy_response(strategy: OptionStrategy) -> OptionStrategyResponse:
    """Add computed fields to strategy response."""
    days_to_expiry = (strategy.expiration_date - date.today()).days
    
    return OptionStrategyResponse(
        id=strategy.id,
        ticker=strategy.ticker,
        strategy_type=strategy.strategy_type.value,
        expiration_date=strategy.expiration_date,
        quantity=strategy.quantity,
        premium_paid=strategy.premium_paid,
        underlying_price_at_entry=strategy.underlying_price_at_entry,
        strategy_details=strategy.strategy_details,
        entry_date=strategy.entry_date,
        closed_date=strategy.closed_date,
        close_premium=strategy.close_premium,
        status=strategy.status.value,
        notes=strategy.notes,
        days_to_expiry=days_to_expiry,
        display_name=get_strategy_display_name(strategy)
    )


@router.get("", response_model=list[OptionStrategyResponse])
def get_all_options(
    status: Optional[str] = None,
    ticker: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """Get all options strategies with optional filters."""
    query = db.query(OptionStrategy)
    
    if status:
        query = query.filter(OptionStrategy.status == StrategyStatus(status))
    if ticker:
        query = query.filter(OptionStrategy.ticker == ticker.upper())
    
    strategies = query.order_by(OptionStrategy.expiration_date).all()
    return [enrich_strategy_response(s) for s in strategies]


@router.get("/open", response_model=list[OptionStrategyResponse])
def get_open_options(db: Session = Depends(get_db)):
    """Get all open (not closed/expired) strategies."""
    strategies = db.query(OptionStrategy).filter(
        OptionStrategy.status == StrategyStatus.OPEN
    ).order_by(OptionStrategy.expiration_date).all()
    
    return [enrich_strategy_response(s) for s in strategies]


@router.get("/expiring", response_model=list[OptionStrategyResponse])
def get_expiring_options(days: int = EXPIRY_WARNING_DAYS, db: Session = Depends(get_db)):
    """Get open strategies expiring within specified days (default 90)."""
    cutoff = date.today() + timedelta(days=days)
    
    strategies = db.query(OptionStrategy).filter(
        OptionStrategy.status == StrategyStatus.OPEN,
        OptionStrategy.expiration_date <= cutoff
    ).order_by(OptionStrategy.expiration_date).all()
    
    return [enrich_strategy_response(s) for s in strategies]


@router.get("/exposure", response_model=list[TickerExposure])
def get_exposure_by_ticker(db: Session = Depends(get_db)):
    """Get total leveraged exposure per ticker."""
    open_strategies = db.query(OptionStrategy).filter(
        OptionStrategy.status == StrategyStatus.OPEN
    ).all()
    
    exposure_map: dict[str, list[OptionStrategy]] = {}
    for s in open_strategies:
        if s.ticker not in exposure_map:
            exposure_map[s.ticker] = []
        exposure_map[s.ticker].append(s)
    
    # Get latest snapshot for option values
    latest_snapshot = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date.desc()
    ).first()
    
    snapshot_option_values = {}
    if latest_snapshot and latest_snapshot.snapshot_details:
        details = latest_snapshot.snapshot_details
        if isinstance(details, dict) and "options" in details:
            for opt in details["options"]:
                if "id" in opt and "current_value" in opt:
                    snapshot_option_values[opt["id"]] = opt["current_value"]

    result = []
    for ticker, strategies in sorted(exposure_map.items()):
        total_premium = 0
        for s in strategies:
             # Use snapshot value if available
             val = snapshot_option_values.get(s.id, s.premium_paid * s.quantity)
             # Note: total_premium matches the "Value" concept here, not cost
             # Actually, "Total Premium" usually means "Total Cost Basis" or "Total Risk".
             # If we want Exposure (Current Value), we use val.
             # The UI labels it "Total Premium". If user wants "Value", we should probably change the label or field.
             # But clearly user wants current value.
             total_premium += val
             
        # total_premium = sum(s.premium_paid * s.quantity for s in strategies)
        result.append(TickerExposure(
            ticker=ticker,
            total_premium=total_premium, # This field is now effectively "Total Current Value"
            open_strategies_count=len(strategies),
            strategies=[enrich_strategy_response(s) for s in strategies]
        ))
    
    return result


@router.get("/exposure/{ticker}", response_model=TickerExposure)
def get_ticker_exposure(ticker: str, db: Session = Depends(get_db)):
    """Get exposure details for a specific ticker."""
    ticker = ticker.upper()
    strategies = db.query(OptionStrategy).filter(
        OptionStrategy.ticker == ticker,
        OptionStrategy.status == StrategyStatus.OPEN
    ).order_by(OptionStrategy.expiration_date).all()
    
    total_premium = sum(s.premium_paid * s.quantity for s in strategies)
    
    return TickerExposure(
        ticker=ticker,
        total_premium=total_premium,
        open_strategies_count=len(strategies),
        strategies=[enrich_strategy_response(s) for s in strategies]
    )


@router.post("", response_model=OptionStrategyResponse)
def add_option_strategy(strategy: OptionStrategyCreate, db: Session = Depends(get_db)):
    """Add a new options strategy."""
    # Extract strategy-specific details
    details = {}
    st = strategy.strategy_type
    
    if st == StrategyType.VERTICAL_SPREAD and strategy.vertical_spread:
        details = strategy.vertical_spread.model_dump()
    elif st == StrategyType.LEAP and strategy.leap:
        details = strategy.leap.model_dump()
    elif st == StrategyType.NAKED_OPTION and strategy.naked_option:
        details = strategy.naked_option.model_dump()
    elif st == StrategyType.SYNTHETIC_COVERED_CALL and strategy.synthetic_covered_call:
        details = strategy.synthetic_covered_call.model_dump()
    else:
        raise HTTPException(
            status_code=400,
            detail=f"Missing strategy details for {st.value}"
        )
    
    db_strategy = OptionStrategy(
        ticker=strategy.ticker.upper(),
        strategy_type=st,
        expiration_date=strategy.expiration_date,
        quantity=strategy.quantity,
        premium_paid=strategy.premium_paid,
        underlying_price_at_entry=strategy.underlying_price_at_entry,
        strategy_details=details,
        entry_date=strategy.entry_date or date.today(),
        status=StrategyStatus.OPEN,
        notes=strategy.notes
    )
    
    db.add(db_strategy)
    db.commit()
    db.refresh(db_strategy)
    
    return enrich_strategy_response(db_strategy)


@router.put("/{strategy_id}/close", response_model=OptionStrategyResponse)
def close_strategy(
    strategy_id: int,
    close_request: CloseStrategyRequest,
    db: Session = Depends(get_db)
):
    """Close or mark a strategy as expired."""
    strategy = db.query(OptionStrategy).filter(OptionStrategy.id == strategy_id).first()
    
    if not strategy:
        raise HTTPException(status_code=404, detail="Strategy not found")
    
    if strategy.status != StrategyStatus.OPEN:
        raise HTTPException(status_code=400, detail="Strategy is already closed")
    
    strategy.status = StrategyStatus(close_request.status)
    strategy.close_premium = close_request.close_premium
    strategy.closed_date = close_request.closed_date or date.today()
    
    db.commit()
    db.refresh(strategy)
    
    return enrich_strategy_response(strategy)


@router.delete("/{strategy_id}")
def delete_strategy(strategy_id: int, db: Session = Depends(get_db)):
    """Delete an options strategy."""
    strategy = db.query(OptionStrategy).filter(OptionStrategy.id == strategy_id).first()
    
    if not strategy:
        raise HTTPException(status_code=404, detail="Strategy not found")
    
    db.delete(strategy)
    db.commit()
    
    return {"message": "Strategy deleted successfully"}


@router.get("/{strategy_id}", response_model=OptionStrategyResponse)
def get_strategy(strategy_id: int, db: Session = Depends(get_db)):
    """Get a specific strategy by ID."""
    strategy = db.query(OptionStrategy).filter(OptionStrategy.id == strategy_id).first()
    
    if not strategy:
        raise HTTPException(status_code=404, detail="Strategy not found")
    
    return enrich_strategy_response(strategy)
