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
    cumulative_shares = 0.0
    
    # Get initial cash setting to handle the "first month" logic
    initial_cash_setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
    initial_cash_configured = float(initial_cash_setting.value) if initial_cash_setting else 0
    
    for i, snapshot in enumerate(snapshots):
        month_date = snapshot.snapshot_date.replace(day=1)
        current_cash = snapshot.cash_balance + snapshot.total_bonds_value
        
        # 1. Calculate Monthly Net Flow (Deposit/Withdrawal)
        if i == 0:
            # First month: usage logic "Initial portfolio was invested in S&P 500"
            # So the "flow" is the entire portfolio value at that time.
            # We treat this as the initial investment.
            net_flow = snapshot.total_portfolio_value
            
            # For "Cash Flow" reporting purposes (cumulative_deposit), we normally exclude initial capital
            # But for "Total Return" calculation, we need to track total invested capital.
            # Let's track `cumulative_deposit` as "Net Invested Capital".
            
            # Special case: If user set "Initial Cash", we still invest IT into the S&P 500 simulation.
            # The simulation assumes "What if I put ALL my capital into S&P 500 at start?"
            pass
        else:
            # Subsequent months: Calculate net new money entering/leaving
            prev_snapshot = snapshots[i - 1]
            prev_cash = prev_snapshot.cash_balance + prev_snapshot.total_bonds_value
            
            month_start = prev_snapshot.snapshot_date + timedelta(days=1)
            month_end = snapshot.snapshot_date
            
            net_flow = estimate_monthly_deposit(
                db, month_start, month_end, prev_cash, current_cash
            )
        
        cumulative_deposit += net_flow
        
        # 2. Buy/Sell S&P 500 (VOO) shares with this flow
        # Get price effectively at the snapshot date (or close to it)
        price_date_str = snapshot.snapshot_date.strftime("%Y-%m-%d")
        sp500_price = get_sp500_price(price_date_str, db=db)
        
        if not sp500_price or sp500_price <= 0:
            # Fallback if price missing: use previous or just skip share update (keep cash? no, simple model)
            # Try to fetch current price as last resort if very recent?
            # Or just warn.
            logger.warning(f"Missing S&P 500 price for {price_date_str}, skipping share update")
            # If we assume flow happened, but no price, effectively we hold cash? 
            # Let's assume price didn't change from last known? No, that's complex.
            # Just skip adding shares, which is penalty. Best effort.
            pass
        else:
            shares_change = net_flow / sp500_price
            cumulative_shares += shares_change
        
        # 3. Calculate Hypothetical Value AT THIS SNAPSHOT TIME
        # Logic: Value = SharesOwned * PriceAtThatTime
        # NOTE: If we just bought shares with `net_flow`, they are worth `net_flow`.
        # The gain comes from PREVIOUS shares changing value.
        
        # Ensure we have a price for valuation. If we bought, we have it. 
        # If net_flow was 0, we might need to fetch it again if we didn't buy.
        if (not sp500_price or sp500_price <= 0) and cumulative_shares > 0:
             sp500_price = get_sp500_price(price_date_str, db=db)
        
        hypothetical_value = cumulative_shares * (sp500_price or 0)
        
        # Store
        benchmark = SP500Benchmark(
            month=month_date,
            estimated_deposit=net_flow, # Store monthly flow here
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
    if len(benchmarks) >= 1:
        # Portfolio Return
        # Total Value at end - Total Invested Capital (Cumulative Deposit)
        final_portfolio_val = snapshots[-1].total_portfolio_value
        total_invested = benchmarks[-1].cumulative_deposit
        
        portfolio_return = final_portfolio_val - total_invested
        portfolio_return_pct = (portfolio_return / total_invested * 100) if total_invested > 0 else 0
        
        # S&P 500 Return
        # Hypothetical Value at end - Total Invested Capital
        final_sp500_val = benchmarks[-1].hypothetical_value
        sp500_return = final_sp500_val - total_invested
        sp500_return_pct = (sp500_return / total_invested * 100) if total_invested > 0 else 0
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
