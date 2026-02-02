"""
Portfolio Tracker API - Main entry point.

A personal finance dashboard for tracking stocks, options strategies,
and portfolio performance with S&P 500 benchmarking.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from database import init_db, get_db, StockHolding, OptionStrategy, MonthlySnapshot, StrategyStatus
from routers import stocks, options, snapshots, benchmark, bulk, exposure, settings, prices, dashboard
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
app.include_router(dashboard.router)


@app.get("/")
def root():
    """Health check endpoint."""
    return {"status": "ok", "message": "Portfolio Tracker API"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
