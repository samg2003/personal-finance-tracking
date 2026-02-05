"""
Pydantic schemas for API request/response validation.
"""

from pydantic import BaseModel, Field
from datetime import date
from typing import Optional, Literal
from enum import Enum


class StrategyType(str, Enum):
    VERTICAL_SPREAD = "vertical_spread"
    LEAP = "leap"
    NAKED_OPTION = "naked_option"
    SYNTHETIC_COVERED_CALL = "synthetic_covered_call"


class StrategyStatus(str, Enum):
    OPEN = "open"
    CLOSED = "closed"
    EXPIRED = "expired"




# ============ SNAPSHOT SCHEMAS ============

class MonthlySnapshotCreate(BaseModel):
    snapshot_date: Optional[date] = None
    total_stocks_value: float = 0
    total_options_value: float = 0
    cash_balance: float = 0 # Includes SPAXX / Money Market
    snapshot_details: Optional[dict] = {}
    notes: Optional[str] = None


class SnapshotUpdate(BaseModel):
    snapshot_date: Optional[date] = None
    cash_balance: Optional[float] = None
    notes: Optional[str] = None
    voo_price: Optional[float] = None
    snapshot_details: Optional[dict] = None # Full updated details
    
    # Legacy/Computed fields (optional, if details not provided)
    total_stocks_value: Optional[float] = None
    total_options_value: Optional[float] = None


class MonthlySnapshotResponse(BaseModel):
    id: int
    snapshot_date: date
    total_stocks_value: float
    total_options_value: float
    cash_balance: float # Includes SPAXX
    total_portfolio_value: float
    snapshot_details: Optional[dict]
    notes: Optional[str]
    voo_price: Optional[float] = None

    class Config:
        from_attributes = True


# ============ BENCHMARK SCHEMAS ============

class BenchmarkDataPoint(BaseModel):
    month: date
    portfolio_value: float
    sp500_hypothetical_value: float
    estimated_deposit: float
    cumulative_deposit: float


class BenchmarkComparisonResponse(BaseModel):
    data_points: list[BenchmarkDataPoint]
    total_portfolio_return: float
    total_sp500_return: float
    portfolio_return_percent: float
    sp500_return_percent: float


# ============ DASHBOARD SCHEMAS ============

class PortfolioSummary(BaseModel):
    total_value: float
    stocks_value: float
    options_value: float
    cash_balance: float
    stocks_allocation: float
    options_allocation: float
    cash_allocation: float
    expiring_soon_count: int
    last_snapshot_date: Optional[str] = None
    last_snapshot_value: Optional[float] = None
    invested_capital: Optional[float] = None


class ExpiringOption(BaseModel):
    id: int
    ticker: str
    strategy_type: str
    expiration_date: date
    days_to_expiry: int
    display_name: str
