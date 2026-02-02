"""
Portfolio Tracker API - Main entry point.

A personal finance dashboard for tracking stocks, options strategies,
and portfolio performance with S&P 500 benchmarking.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from database import init_db, get_db, StockHolding, OptionStrategy, MonthlySnapshot, StrategyStatus
from routers import stocks, options, snapshots, benchmark, bulk, exposure, settings, prices
from services.price_service import get_prices_batch
from schemas import PortfolioSummary, ExpiringOption

from datetime import date, timedelta


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database on startup."""
    init_db()
    yield


app = FastAPI(
    title="Portfolio Tracker",
    description="Personal finance dashboard for stocks and options",
    version="1.0.0",
    lifespan=lifespan
)

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(stocks.router)
app.include_router(options.router)
app.include_router(snapshots.router)
app.include_router(benchmark.router)
app.include_router(bulk.router)
app.include_router(exposure.router)
app.include_router(settings.router)
app.include_router(prices.router)


@app.get("/")
def root():
    """Health check endpoint."""
    return {"status": "ok", "message": "Portfolio Tracker API"}


@app.get("/dashboard/summary", response_model=PortfolioSummary)
def get_dashboard_summary():
    """Get portfolio summary for dashboard."""
    from database import SessionLocal
    db = SessionLocal()
    
    try:
        # Get latest snapshot - this is the primary source of truth
        latest_snapshot = db.query(MonthlySnapshot).order_by(
            MonthlySnapshot.snapshot_date.desc()
        ).first()
        
        # If we have a snapshot, use those values (most reliable)
        if latest_snapshot:
            stocks_value = latest_snapshot.total_stocks_value
            options_value = latest_snapshot.total_options_value
            bonds_value = latest_snapshot.total_bonds_value
            cash_balance = latest_snapshot.cash_balance
            total_value = latest_snapshot.total_portfolio_value
        else:
            # No snapshot yet - calculate from holdings using cost basis
            holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
            stocks_value = sum(h.shares * h.avg_cost_basis for h in holdings)
            options_value = 0
            bonds_value = 0
            cash_balance = 0
            total_value = stocks_value
        
        # Calculate allocations
        stocks_alloc = (stocks_value / total_value * 100) if total_value > 0 else 0
        options_alloc = (options_value / total_value * 100) if total_value > 0 else 0
        bonds_alloc = ((bonds_value + cash_balance) / total_value * 100) if total_value > 0 else 0
        
        # Count expiring options
        cutoff = date.today() + timedelta(days=90)
        expiring_count = db.query(OptionStrategy).filter(
            OptionStrategy.status == StrategyStatus.OPEN,
            OptionStrategy.expiration_date <= cutoff
        ).count()
        
        return PortfolioSummary(
            total_value=total_value,
            stocks_value=stocks_value,
            options_value=options_value,
            bonds_value=bonds_value,
            cash_balance=cash_balance,
            stocks_allocation=stocks_alloc,
            options_allocation=options_alloc,
            bonds_allocation=bonds_alloc,
            expiring_soon_count=expiring_count
        )
    finally:
        db.close()


@app.get("/dashboard/expiring", response_model=list[ExpiringOption])
def get_expiring_alerts():
    """Get options expiring within 90 days for dashboard alerts."""
    from database import SessionLocal
    db = SessionLocal()
    
    try:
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
    finally:
        db.close()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
