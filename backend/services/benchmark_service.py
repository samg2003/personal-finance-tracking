"""
Benchmark service for S&P 500 comparison calculations.

Logic:
1. For each month, estimate net deposit = Δcash + net_stock_sales - net_stock_purchases
2. Assume that deposit was invested in S&P 500 (SPY) at that month's price
3. Track cumulative hypothetical S&P shares and value
4. Compare against actual portfolio value over time
"""

from sqlalchemy.orm import Session
from datetime import date, timedelta
from dateutil.relativedelta import relativedelta
from typing import Optional
import logging

from database import MonthlySnapshot, SP500Benchmark, StockTrade, Settings
from services.price_service import get_sp500_price

logger = logging.getLogger(__name__)


def get_benchmark_start_date(db: Session) -> Optional[date]:
    """Get the configured benchmark start date from settings."""
    setting = db.query(Settings).filter(Settings.key == "benchmark_start_date").first()
    if setting and setting.value:
        return date.fromisoformat(setting.value)
    
    # Default to first snapshot date
    first_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date).first()
    return first_snapshot.snapshot_date if first_snapshot else None


def set_benchmark_start_date(db: Session, start_date: date):
    """Set the benchmark comparison start date."""
    setting = db.query(Settings).filter(Settings.key == "benchmark_start_date").first()
    if setting:
        setting.value = start_date.isoformat()
    else:
        setting = Settings(key="benchmark_start_date", value=start_date.isoformat())
        db.add(setting)
    db.commit()


def estimate_monthly_deposit(
    db: Session,
    month_start: date,
    month_end: date,
    prev_cash: float,
    current_cash: float
) -> float:
    """
    Estimate net deposit for a month based on cash flow.
    
    deposit = Δcash + net_stock_sales - net_stock_purchases
    
    If cash went up by 10k with no trades → 10k deposit
    If cash went up by 10k and sold 20k of stocks → 10k - 20k = -10k (withdrawal)
    """
    # Get all stock trades in this month
    trades = db.query(StockTrade).filter(
        StockTrade.trade_date >= month_start,
        StockTrade.trade_date <= month_end
    ).all()
    
    net_stock_flow = 0  # Positive = net sales (money in), Negative = net purchases (money out)
    for trade in trades:
        if trade.action.value == "sell":
            net_stock_flow += trade.total_amount
        else:
            net_stock_flow -= trade.total_amount
    
    cash_change = current_cash - prev_cash
    
    # deposit = cash_change - net_stock_flow
    # If cash went up by X and we sold Y of stocks, deposit = X - Y
    # Example: cash +10k, sold 20k stocks → deposit = 10k - 20k = -10k (withdrawal)
    estimated_deposit = cash_change - net_stock_flow
    
    return estimated_deposit


def recalculate_benchmark(db: Session) -> list[SP500Benchmark]:
    """
    Recalculate the entire S&P 500 benchmark from snapshots.
    Should be called after each new snapshot.
    """
    start_date = get_benchmark_start_date(db)
    if not start_date:
        return []
    
    # Get all snapshots from start date
    snapshots = db.query(MonthlySnapshot).filter(
        MonthlySnapshot.snapshot_date >= start_date
    ).order_by(MonthlySnapshot.snapshot_date).all()
    
    if not snapshots:
        return []
    
    # Clear existing benchmark data
    db.query(SP500Benchmark).delete()
    
    benchmarks = []
    cumulative_deposit = 0
    cumulative_shares = 0
    prev_cash = snapshots[0].cash_balance + snapshots[0].total_bonds_value
    
    for i, snapshot in enumerate(snapshots):
        month_date = snapshot.snapshot_date.replace(day=1)
        current_cash = snapshot.cash_balance + snapshot.total_bonds_value
        
        if i == 0:
            # First month: assume initial portfolio value was the "deposit"
            # BUT subtract "Initial Cash" if configured, so it's not counted as a new contribution
            initial_cash_setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
            initial_cash = float(initial_cash_setting.value) if initial_cash_setting else 0
            
            estimated_deposit = snapshot.total_portfolio_value - initial_cash
            # Ensure we don't start with negative deposit if snapshot < initial cash (e.g. loss)
            # The deposit is effectively 0 if it's all initial capital
            if estimated_deposit < 0:
                 # This means portfolio is less than initial cash -> loss, but deposit was essentially the initial cash
                 # Wait, logic: Deposit = Money In. 
                 # If I start with 10k cash. My portfolio is 10k. 
                 # If I set Initial Cash = 10k.
                 # Then Deposit = 10k - 10k = 0.
                 # But then S&P 500 comparison starts with 0? That's wrong.
                 # The S&P 500 comparison should start with the SAME initial capital.
                 # So we should treat Initial Cash as a deposit for the S&P 500 too.
                 pass
            
            # Actually, the user wants "Flows" to not show massive bars.
            # But for Benchmark, we MUST treat initial capital as an investment to compare against.
            # If I start with 100k, S&P 500 should also start with 100k.
            # So calculating benchmarks: estimated_deposit SHOULD include initial cash.
            # But maybe the *Cash Flow View* should exclude it?
            
            estimated_deposit = snapshot.total_portfolio_value
        else:
            # Calculate based on previous month
            prev_snapshot = snapshots[i - 1]
            prev_cash = prev_snapshot.cash_balance + prev_snapshot.total_bonds_value
            
            month_start = prev_snapshot.snapshot_date + timedelta(days=1)
            month_end = snapshot.snapshot_date
            
            estimated_deposit = estimate_monthly_deposit(
                db, month_start, month_end, prev_cash, current_cash
            )
        
        cumulative_deposit += estimated_deposit
        
        # Get S&P 500 price for this month
        sp500_price = get_sp500_price(month_date.strftime("%Y-%m-%d"))
        if sp500_price and sp500_price > 0 and estimated_deposit > 0:
            shares_bought = estimated_deposit / sp500_price
            cumulative_shares += shares_bought
        
        current_sp500_price = get_sp500_price()  # Current price for valuation
        hypothetical_value = cumulative_shares * (current_sp500_price or 0)
        
        benchmark = SP500Benchmark(
            month=month_date,
            estimated_deposit=estimated_deposit,
            cumulative_deposit=cumulative_deposit,
            sp500_price=sp500_price,
            hypothetical_shares=cumulative_shares,
            hypothetical_value=hypothetical_value
        )
        db.add(benchmark)
        benchmarks.append(benchmark)
    
    db.commit()
    return benchmarks


def get_comparison_data(db: Session) -> dict:
    """
    Get portfolio vs S&P 500 comparison data.
    """
    benchmarks = db.query(SP500Benchmark).order_by(SP500Benchmark.month).all()
    snapshots = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date).all()
    
    if not benchmarks or not snapshots:
        return {
            "data_points": [],
            "total_portfolio_return": 0,
            "total_sp500_return": 0,
            "portfolio_return_percent": 0,
            "sp500_return_percent": 0
        }
    
    # Create data points
    data_points = []
    snapshot_by_month = {s.snapshot_date.replace(day=1): s for s in snapshots}
    
    for benchmark in benchmarks:
        month = benchmark.month
        snapshot = snapshot_by_month.get(month)
        
        if snapshot:
            data_points.append({
                "month": month,
                "portfolio_value": snapshot.total_portfolio_value,
                "sp500_hypothetical_value": benchmark.hypothetical_value,
                "estimated_deposit": benchmark.estimated_deposit,
                "cumulative_deposit": benchmark.cumulative_deposit
            })
    
    # Calculate returns
    if len(snapshots) >= 2:
        initial_value = snapshots[0].total_portfolio_value
        final_value = snapshots[-1].total_portfolio_value
        total_deposits = benchmarks[-1].cumulative_deposit if benchmarks else initial_value
        
        portfolio_return = final_value - total_deposits
        portfolio_return_pct = (portfolio_return / total_deposits * 100) if total_deposits > 0 else 0
        
        sp500_return = benchmarks[-1].hypothetical_value - total_deposits if benchmarks else 0
        sp500_return_pct = (sp500_return / total_deposits * 100) if total_deposits > 0 else 0
    else:
        portfolio_return = 0
        sp500_return = 0
        portfolio_return_pct = 0
        sp500_return_pct = 0
    
    return {
        "data_points": data_points,
        "total_portfolio_return": portfolio_return,
        "total_sp500_return": sp500_return,
        "portfolio_return_percent": portfolio_return_pct,
        "sp500_return_percent": sp500_return_pct
    }
