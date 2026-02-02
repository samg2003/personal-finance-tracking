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

from database import MonthlySnapshot, SP500Benchmark, Trade, Settings, TradeAction, AssetType, Asset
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
    
    deposit = Δcash - net_trade_flow
    Where net_trade_flow = proceeds from ALL sales - cost of ALL purchases
    """
    # Get all trades in this month (Stocks AND Options)
    trades = db.query(Trade).filter(
        Trade.trade_date >= month_start,
        Trade.trade_date <= month_end
    ).all()
    
    net_trade_flow = 0  # Money entering/leaving cash from trading activity
    for trade in trades:
        # total_amount is always positive cash impact magnitude
        if trade.action == TradeAction.SELL:
            net_trade_flow += abs(trade.total_amount)
        else: # TradeAction.BUY
            net_trade_flow -= abs(trade.total_amount)
    
    cash_change = current_cash - prev_cash
    
    # If cash went up by 10k, and 10k came from trades, deposit = 10 - 10 = 0. Correct.
    estimated_deposit = cash_change - net_trade_flow
    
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
        # MID-POINT MODEL: Assume flow happened at the middle of the interval
        
        # A. Determine Valuation Price (End of Period)
        valuation_date_str = snapshot.snapshot_date.strftime("%Y-%m-%d")
        valuation_price = get_sp500_price(valuation_date_str, db=db)
        
        # B. Determine Buy Price (Mid-Point of Period)
        buy_price = valuation_price # Default fallback
        mid_log_msg = "End-of-Period"
        
        if i > 0:
            # Calculate mid-point date
            prev_snapshot_date = snapshots[i-1].snapshot_date
            interval_days = (snapshot.snapshot_date - prev_snapshot_date).days
            mid_date = prev_snapshot_date + timedelta(days=max(1, interval_days // 2))
            
            mid_price_val = get_sp500_price(mid_date.strftime("%Y-%m-%d"), db=db)
            
            if mid_price_val and mid_price_val > 0:
                buy_price = mid_price_val
                mid_log_msg = f"Mid-Point ({mid_date})"
            else:
                # Fallback: Linear Interpolation if mid-point data missing (e.g. future/simulated)
                start_date_str = prev_snapshot_date.strftime("%Y-%m-%d")
                start_price = get_sp500_price(start_date_str, db=db)
                
                if start_price and start_price > 0 and valuation_price and valuation_price > 0:
                    buy_price = (start_price + valuation_price) / 2
                    mid_log_msg = f"Interpolated ({start_price} -> {valuation_price})"
        
        # C. Execute "Trade"
        if not buy_price or buy_price <= 0:
            logger.warning(f"Missing S&P 500 price for {mid_log_msg}, skipping share update")
            shares_change = 0
        else:
            shares_change = net_flow / buy_price
            cumulative_shares += shares_change
            
        # 3. Calculate Hypothetical Value (at End of Period)
        if (not valuation_price or valuation_price <= 0) and cumulative_shares > 0:
             # Try one more time if critical? 
             # (Actually get_sp500_price is cached and robust, if it failed above it fails here)
             pass
        
        hypothetical_value = cumulative_shares * (valuation_price or 0)
        
        # Store
        benchmark = SP500Benchmark(
            month=month_date,
            estimated_deposit=net_flow,
            cumulative_deposit=cumulative_deposit,
            sp500_price=valuation_price, # Store valuation price for display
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
        
        # Calculate CAGR (Compound Annual Growth Rate)
        # CAGR = ((End / Start) ^ (1/years)) - 1
        first_date = snapshots[0].snapshot_date
        last_date = snapshots[-1].snapshot_date
        days = (last_date - first_date).days
        years = days / 365.25 if days > 0 else 0
        
        # For portfolio with deposits, we use cumulative deposit as "invested base"
        if years > 0 and total_invested > 0:
            # Portfolio CAGR
            portfolio_ratio = final_portfolio_val / total_invested
            portfolio_cagr = ((portfolio_ratio ** (1 / years)) - 1) * 100 if portfolio_ratio > 0 else 0
            
            # S&P 500 CAGR
            sp500_ratio = final_sp500_val / total_invested
            sp500_cagr = ((sp500_ratio ** (1 / years)) - 1) * 100 if sp500_ratio > 0 else 0
        else:
            portfolio_cagr = None
            sp500_cagr = None
    else:
        portfolio_return = 0
        sp500_return = 0
        portfolio_return_pct = 0
        sp500_return_pct = 0
        portfolio_cagr = None
        sp500_cagr = None
        years = 0
    
    # Calculate CAGR-based alpha
    if portfolio_cagr is not None and sp500_cagr is not None:
        cagr_alpha = portfolio_cagr - sp500_cagr
    else:
        cagr_alpha = None
    
    return {
        "data_points": data_points,
        "total_portfolio_return": portfolio_return,
        "total_sp500_return": sp500_return,
        "portfolio_return_percent": portfolio_return_pct,
        "sp500_return_percent": sp500_return_pct,
        "portfolio_cagr": round(portfolio_cagr, 2) if portfolio_cagr is not None else None,
        "sp500_cagr": round(sp500_cagr, 2) if sp500_cagr is not None else None,
        "cagr_alpha": round(cagr_alpha, 2) if cagr_alpha is not None else None,
        "tracking_years": round(years, 2)
    }


def get_detailed_analytics(db: Session) -> dict:
    """
    Get detailed performance analytics with rolling returns and period-by-period analysis.
    Extends get_comparison_data without duplicating logic.
    """
    # Get base comparison data
    base_data = get_comparison_data(db)
    data_points = base_data["data_points"]
    
    if len(data_points) < 2:
        return {
            **base_data,
            "rolling_returns": {},
            "period_returns": [],
            "growth_data": [],
            "excess_return": 0.0
        }
    
    # Calculate period-by-period returns
    period_returns = []
    for i in range(1, len(data_points)):
        prev = data_points[i-1]
        curr = data_points[i]
        
        # Portfolio period return
        prev_portfolio = prev["portfolio_value"]
        curr_portfolio = curr["portfolio_value"]
        deposit = curr["estimated_deposit"]
        
        # Adjust for deposits: return = (end - deposit) / start - 1
        # This removes deposit effect from return calculation
        if prev_portfolio > 0:
            adjusted_end = curr_portfolio - deposit
            portfolio_return = ((adjusted_end / prev_portfolio) - 1) * 100
        else:
            portfolio_return = 0
        
        # S&P 500 period return
        prev_sp500 = prev["sp500_hypothetical_value"]
        curr_sp500 = curr["sp500_hypothetical_value"]
        if prev_sp500 > 0:
            adjusted_sp500_end = curr_sp500 - deposit
            sp500_return = ((adjusted_sp500_end / prev_sp500) - 1) * 100
        else:
            sp500_return = 0
        
        period_returns.append({
            "month": curr["month"],
            "portfolio_return": round(portfolio_return, 2),
            "sp500_return": round(sp500_return, 2),
            "excess_return": round(portfolio_return - sp500_return, 2),
            "deposit": deposit
        })
    
    # Calculate rolling returns
    rolling_returns = calculate_rolling_returns(data_points)
    
    # Growth of $10K normalized data
    growth_data = calculate_normalized_growth(data_points)
    
    # Overall excess return (alpha)
    excess_return = base_data["portfolio_return_percent"] - base_data["sp500_return_percent"]
    
    # Calculate risk metrics (Beta, Sharpe, Max Drawdown, Volatility)
    risk_metrics = calculate_risk_metrics(period_returns)
    
    return {
        **base_data,
        "rolling_returns": rolling_returns,
        "period_returns": period_returns,
        "growth_data": growth_data,
        "excess_return": round(excess_return, 2),
        "risk_metrics": risk_metrics
    }


def calculate_rolling_returns(data_points: list) -> dict:
    """Calculate rolling returns for various periods."""
    if not data_points:
        return {}
    
    current = data_points[-1]
    current_portfolio = current["portfolio_value"]
    current_sp500 = current["sp500_hypothetical_value"]
    
    results = {}
    
    # Define periods to calculate
    periods = {
        "1M": 1,
        "3M": 3,
        "6M": 6,
        "YTD": None,  # Special handling
        "1Y": 12
    }
    
    for period_name, months_back in periods.items():
        if period_name == "YTD":
            # Find first data point of current year
            current_year = current["month"].year
            start_idx = None
            for i, dp in enumerate(data_points):
                if dp["month"].year == current_year:
                    start_idx = i
                    break
            if start_idx is None or start_idx == len(data_points) - 1:
                continue
            start = data_points[start_idx]
        else:
            if len(data_points) <= months_back:
                continue
            start = data_points[-(months_back + 1)]
        
        start_portfolio = start["portfolio_value"]
        start_sp500 = start["sp500_hypothetical_value"]
        
        # Calculate cumulative deposit between start and end
        start_cumulative = start["cumulative_deposit"]
        end_cumulative = current["cumulative_deposit"]
        net_deposit = end_cumulative - start_cumulative
        
        # Portfolio return (deposit-adjusted)
        if start_portfolio > 0:
            adjusted_portfolio = current_portfolio - net_deposit
            portfolio_return = ((adjusted_portfolio / start_portfolio) - 1) * 100
        else:
            portfolio_return = 0
        
        # S&P 500 return (deposit-adjusted)
        if start_sp500 > 0:
            adjusted_sp500 = current_sp500 - net_deposit
            sp500_return = ((adjusted_sp500 / start_sp500) - 1) * 100
        else:
            sp500_return = 0
        
        results[period_name] = {
            "portfolio": round(portfolio_return, 2),
            "sp500": round(sp500_return, 2),
            "excess": round(portfolio_return - sp500_return, 2)
        }
    
    return results


def calculate_normalized_growth(data_points: list, initial_investment: float = 10000.0) -> list:
    """
    Calculate normalized growth of initial investment for both portfolio and S&P 500.
    Shows how $10K invested at start would have grown.
    """
    if len(data_points) < 2:
        return []
    
    first = data_points[0]
    first_portfolio = first["portfolio_value"]
    first_sp500 = first["sp500_hypothetical_value"]
    
    growth_data = []
    
    for dp in data_points:
        # Normalize: if portfolio doubled, $10K becomes $20K
        if first_portfolio > 0:
            portfolio_ratio = dp["portfolio_value"] / first_portfolio
            normalized_portfolio = initial_investment * portfolio_ratio
        else:
            normalized_portfolio = initial_investment
        
        if first_sp500 > 0:
            sp500_ratio = dp["sp500_hypothetical_value"] / first_sp500
            normalized_sp500 = initial_investment * sp500_ratio
        else:
            normalized_sp500 = initial_investment
        
        growth_data.append({
            "month": dp["month"],
            "portfolio": round(normalized_portfolio, 2),
            "sp500": round(normalized_sp500, 2)
        })
    
    return growth_data


def calculate_risk_metrics(period_returns: list, risk_free_rate: float = 0.05) -> dict:
    """
    Calculate risk metrics for the portfolio.
    
    Args:
        period_returns: List of period return dicts with portfolio_return and sp500_return
        risk_free_rate: Annual risk-free rate (default 5% for current environment)
    
    Returns:
        Dict with beta, sharpe_ratio, max_drawdown, volatility
    """
    if len(period_returns) < 2:
        return {
            "beta": None,
            "sharpe_ratio": None,
            "max_drawdown": 0.0,
            "volatility": None,
            "sp500_volatility": None,
            "months_of_data": len(period_returns)
        }
    
    # Extract return series (as decimals for calculation)
    portfolio_returns = [p["portfolio_return"] / 100 for p in period_returns]
    sp500_returns = [p["sp500_return"] / 100 for p in period_returns]
    
    n = len(portfolio_returns)
    
    # Calculate means
    portfolio_mean = sum(portfolio_returns) / n
    sp500_mean = sum(sp500_returns) / n
    
    # Calculate variances and covariance
    portfolio_variance = sum((r - portfolio_mean) ** 2 for r in portfolio_returns) / (n - 1)
    sp500_variance = sum((r - sp500_mean) ** 2 for r in sp500_returns) / (n - 1)
    covariance = sum((portfolio_returns[i] - portfolio_mean) * (sp500_returns[i] - sp500_mean) 
                     for i in range(n)) / (n - 1)
    
    # Beta = Cov(portfolio, market) / Var(market)
    beta = covariance / sp500_variance if sp500_variance > 0 else None
    
    # Volatility (annualized standard deviation, assuming monthly data)
    import math
    portfolio_volatility = math.sqrt(portfolio_variance) * math.sqrt(12) * 100  # Annualized %
    sp500_volatility = math.sqrt(sp500_variance) * math.sqrt(12) * 100
    
    # Sharpe Ratio = (Portfolio Return - Risk Free Rate) / Portfolio Volatility
    # Annualized return from monthly mean
    annualized_return = portfolio_mean * 12  # Simple annualization
    monthly_rf = risk_free_rate / 12
    
    excess_returns = [r - monthly_rf for r in portfolio_returns]
    excess_mean = sum(excess_returns) / n
    excess_std = math.sqrt(sum((r - excess_mean) ** 2 for r in excess_returns) / (n - 1))
    
    # Annualized Sharpe
    sharpe_ratio = (excess_mean / excess_std) * math.sqrt(12) if excess_std > 0 else None
    
    # Max Drawdown - need cumulative values, but we can estimate from returns
    # Calculate cumulative growth and find max drawdown
    cumulative = 1.0
    peak = 1.0
    max_drawdown = 0.0
    
    for r in portfolio_returns:
        cumulative *= (1 + r)
        if cumulative > peak:
            peak = cumulative
        drawdown = (peak - cumulative) / peak
        if drawdown > max_drawdown:
            max_drawdown = drawdown
    
    return {
        "beta": round(beta, 2) if beta is not None else None,
        "sharpe_ratio": round(sharpe_ratio, 2) if sharpe_ratio is not None else None,
        "max_drawdown": round(max_drawdown * 100, 2),  # As percentage
        "volatility": round(portfolio_volatility, 2),
        "sp500_volatility": round(sp500_volatility, 2),
        "months_of_data": n
    }

