
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date, timedelta

from database import get_db, OptionStrategy, StrategyStatus
from schemas import PortfolioSummary, ExpiringOption
from services.valuation_service import ValuationService

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=PortfolioSummary)
def get_dashboard_summary(db: Session = Depends(get_db)):
    """
    Get portfolio summary using unified ValuationService.
    """
    summary = ValuationService.get_portfolio_summary(db)
    
    total_value = summary["total_value"]
    
    # Calculate allocations
    stocks_alloc = (summary["stocks_value"] / total_value * 100) if total_value > 0 else 0
    options_alloc = (summary["options_value"] / total_value * 100) if total_value > 0 else 0
    bonds_alloc = ((summary["bonds_value"] + summary["cash_balance"]) / total_value * 100) if total_value > 0 else 0
    
    # Count expiring options
    cutoff = date.today() + timedelta(days=90)
    expiring_count = db.query(OptionStrategy).filter(
        OptionStrategy.status == StrategyStatus.OPEN,
        OptionStrategy.expiration_date <= cutoff
    ).count()
    
    return PortfolioSummary(
        total_value=total_value,
        stocks_value=summary["stocks_value"],
        options_value=summary["options_value"],
        bonds_value=summary["bonds_value"],
        cash_balance=summary["cash_balance"],
        stocks_allocation=stocks_alloc,
        options_allocation=options_alloc,
        bonds_allocation=bonds_alloc,
        expiring_soon_count=expiring_count
    )


@router.get("/expiring", response_model=list[ExpiringOption])
def get_expiring_alerts(db: Session = Depends(get_db)):
    """Get options expiring within 90 days for dashboard alerts."""
    cutoff = date.today() + timedelta(days=90)
    strategies = db.query(OptionStrategy).filter(
        OptionStrategy.status == StrategyStatus.OPEN,
        OptionStrategy.expiration_date <= cutoff
    ).order_by(OptionStrategy.expiration_date).all()
    
    from routers.options import get_strategy_display_name
    
    result = []
    for s in strategies:
        days_to_expiry = (s.expiration_date - date.today()).days
        result.append(ExpiringOption(
            id=s.id,
            ticker=s.ticker,
            strategy_type=s.strategy_type.value,
            expiration_date=s.expiration_date,
            days_to_expiry=days_to_expiry,
            display_name=get_strategy_display_name(s)
        ))
    
    return result
