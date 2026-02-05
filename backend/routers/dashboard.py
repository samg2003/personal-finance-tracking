
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date, timedelta

from database import get_db, Asset, AssetType, AssetStatus
from schemas import PortfolioSummary, ExpiringOption
from services.valuation_service import ValuationService

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=PortfolioSummary)
def get_dashboard_summary(db: Session = Depends(get_db)):
    """
    Get portfolio summary using unified ValuationService.
    """
    summary = ValuationService.get_portfolio_summary(db)
    
    return PortfolioSummary(
        total_value=summary["total_value"],
        stocks_value=summary["stocks_value"],
        options_value=summary["options_value"],
        cash_balance=summary["cash_balance"],
        stocks_allocation=summary["stocks_allocation"],
        options_allocation=summary["options_allocation"],
        cash_allocation=summary["cash_allocation"],
        expiring_soon_count=summary["expiring_soon_count"],
        last_snapshot_date=summary.get("last_snapshot_date"),
        last_snapshot_value=summary.get("last_snapshot_value"),
        invested_capital=summary.get("invested_capital")
    )


@router.get("/expiring", response_model=list[ExpiringOption])
def get_expiring_alerts(db: Session = Depends(get_db)):
    """Get options expiring within 90 days for dashboard alerts."""
    cutoff = date.today() + timedelta(days=90)
    
    # Query Asset table for options
    assets = db.query(Asset).filter(
        Asset.status == AssetStatus.OPEN,
        Asset.asset_type == AssetType.OPTION
    ).all()
    
    result = []
    for a in assets:
        # Robust metadata handling
        metadata = a.metadata_json
        if isinstance(metadata, str):
            import json
            try: metadata = json.loads(metadata)
            except: metadata = {}
            
        exp_str = metadata.get("expiration_date")
        if exp_str:
            try:
                exp_date = date.fromisoformat(exp_str)
                if exp_date <= cutoff:
                    result.append(ExpiringOption(
                        id=a.id,
                        ticker=a.ticker,
                        strategy_type=metadata.get("strategy_type", "option"),
                        expiration_date=exp_date,
                        days_to_expiry=(exp_date - date.today()).days,
                        display_name=a.display_name
                    ))
            except: continue
    
    result.sort(key=lambda x: x.expiration_date)
    return result
