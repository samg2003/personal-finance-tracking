"""
Exposure router - per-ticker combined stock + options exposure.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date

from database import get_db, StockHolding, OptionStrategy, StrategyStatus, MonthlySnapshot

router = APIRouter(prefix="/exposure", tags=["exposure"])


@router.get("/by-ticker")
def get_exposure_by_ticker(db: Session = Depends(get_db)):
    """
    Get combined stock + options exposure per ticker.
    Shows total $ in each company across all position types.
    """
    # Get latest snapshot for option values
    latest_snapshot = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date.desc()
    ).first()
    
    # Get all stock holdings
    holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
    
    # Get all open options
    options = db.query(OptionStrategy).filter(
        OptionStrategy.status == StrategyStatus.OPEN
    ).all()
    
    # Build exposure by ticker
    exposure = {}
    
    for holding in holdings:
        ticker = holding.ticker.upper()
        if ticker not in exposure:
            exposure[ticker] = {
                "ticker": ticker,
                "stock_shares": 0,
                "stock_value": 0,
                "stock_cost_basis": 0,
                "options_count": 0,
                "options_value": 0,
            }
        
        # Use cost basis as value (snapshot reconciliation updates this)
        stock_val = holding.shares * holding.avg_cost_basis
        exposure[ticker]["stock_shares"] = holding.shares
        exposure[ticker]["stock_value"] = stock_val
        exposure[ticker]["stock_cost_basis"] = holding.avg_cost_basis
    
    # Get latest snapshot details for option valuations
    snapshot_option_values = {}
    if latest_snapshot and latest_snapshot.snapshot_details:
        details = latest_snapshot.snapshot_details
        if isinstance(details, dict) and "options" in details:
            for opt in details["options"]:
                if "id" in opt and "current_value" in opt:
                    snapshot_option_values[opt["id"]] = opt["current_value"]

    for option in options:
        ticker = option.ticker.upper()
        if ticker not in exposure:
            exposure[ticker] = {
                "ticker": ticker,
                "stock_shares": 0,
                "stock_value": 0,
                "stock_cost_basis": 0,
                "options_count": 0,
                "options_value": 0,
            }
        
        # Use snapshot value if available, else fallback to premium (or 0)
        # Note: If no snapshot exists, premium_paid is the "cost basis", but current value might be unknown
        # We'll use premium_paid as a proxy for "initial value" if no update exists
        if option.id in snapshot_option_values:
            opt_val = snapshot_option_values[option.id]
        else:
            opt_val = option.premium_paid * option.quantity
            
        exposure[ticker]["options_count"] += option.quantity
        exposure[ticker]["options_value"] += opt_val
        
        # Add strategy detail
        if "strategies" not in exposure[ticker]:
            exposure[ticker]["strategies"] = []
        
        exposure[ticker]["strategies"].append({
            "id": option.id,
            "type": option.strategy_type.value,
            "quantity": option.quantity,
            "expiration": option.expiration_date,
            "value": opt_val
        })
    
    # Calculate totals and percentages
    result = list(exposure.values())
    for item in result:
        item["total_value"] = item["stock_value"] + item["options_value"]
    
    # Sort by total value descending
    result.sort(key=lambda x: x["total_value"], reverse=True)
    
    # Calculate grand total and percentages
    grand_total = sum(item["total_value"] for item in result)
    for item in result:
        item["percentage"] = (item["total_value"] / grand_total * 100) if grand_total > 0 else 0
    
    return {
        "exposures": result,
        "grand_total": grand_total,
        "ticker_count": len(result),
    }


@router.get("/cashflow/monthly")
def get_monthly_cashflow(db: Session = Depends(get_db)):
    """
    Get estimated monthly cash flows (deposits/withdrawals).
    Calculated from snapshot changes and trade activity.
    """
    from database import StockTrade, Settings
    from datetime import timedelta
    
    # Get settings
    initial_cash_setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
    initial_cash = float(initial_cash_setting.value) if initial_cash_setting else 0
    
    # Get all snapshots in order
    snapshots = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date
    ).all()
    
    if len(snapshots) < 1:
        return {"cashflows": [], "total_deposits": 0}
    
    cashflows = []
    total_deposits = 0
    
    for i, snapshot in enumerate(snapshots):
        month_end = snapshot.snapshot_date
        current_cash = snapshot.cash_balance + snapshot.total_bonds_value
        
        if i == 0:
            # First month: initial deposit is portfolio value MINUS initial cash
            # This allows user to set a baseline "Initial Capital" that isn't counted as a new deposit
            raw_deposit = snapshot.total_portfolio_value
            estimated_deposit = raw_deposit - initial_cash
            prev_cash = 0
        else:
            prev_snapshot = snapshots[i - 1]
            prev_cash = prev_snapshot.cash_balance + prev_snapshot.total_bonds_value
            month_start = prev_snapshot.snapshot_date + timedelta(days=1)
            
            # Get trades in this period
            trades = db.query(StockTrade).filter(
                StockTrade.trade_date >= month_start,
                StockTrade.trade_date <= month_end
            ).all()
            
            # Net stock flow: positive = sold stocks (cash in), negative = bought (cash out)
            net_stock_flow = 0
            for trade in trades:
                if trade.action.value == "sell":
                    net_stock_flow += trade.total_amount
                else:
                    net_stock_flow -= trade.total_amount
            
            cash_change = current_cash - prev_cash
            # deposit = cash_change - net_stock_flow
            estimated_deposit = cash_change - net_stock_flow
        
        total_deposits += estimated_deposit
        
        cashflows.append({
            "month": snapshot.snapshot_date.strftime("%Y-%m"),
            "snapshot_date": snapshot.snapshot_date.isoformat(),
            "estimated_deposit": round(estimated_deposit, 2),
            "cumulative_deposits": round(total_deposits, 2),
            "portfolio_value": snapshot.total_portfolio_value,
            "cash_balance": current_cash,
            "is_withdrawal": estimated_deposit < 0,
        })
    
    return {
        "cashflows": cashflows,
        "total_deposits": round(total_deposits, 2),
        "initial_capital": initial_cash
    }
