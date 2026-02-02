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


# ============ STOCK SCHEMAS ============

class StockTradeCreate(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=10)
    action: Literal["buy", "sell"]
    shares: float = Field(..., gt=0)
    price_per_share: float = Field(..., gt=0)
    trade_date: Optional[date] = None
    notes: Optional[str] = None


class StockTradeResponse(BaseModel):
    id: int
    ticker: str
    action: str
    shares: float
    price_per_share: float
    total_amount: float
    trade_date: date
    notes: Optional[str]

    class Config:
        from_attributes = True


class StockHoldingResponse(BaseModel):
    id: int
    ticker: str
    shares: float
    avg_cost_basis: float
    first_purchase_date: Optional[date]
    current_price: Optional[float] = None
    current_value: Optional[float] = None
    gain_loss: Optional[float] = None
    gain_loss_percent: Optional[float] = None

    class Config:
        from_attributes = True


# ============ OPTIONS SCHEMAS ============

class VerticalSpreadDetails(BaseModel):
    direction: Literal["bullish", "bearish"]
    low_strike: float
    high_strike: float


class LeapDetails(BaseModel):
    strike: float
    option_type: Literal["call", "put"]
    action: Literal["buy", "sell"]


class NakedOptionDetails(BaseModel):
    strike: float
    option_type: Literal["call", "put"]


class SyntheticCoveredCallDetails(BaseModel):
    leap_strike: float
    short_call_strike: float


class OptionStrategyCreate(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=10)
    strategy_type: StrategyType
    expiration_date: date
    quantity: int = Field(default=1, ge=1)
    premium_paid: float
    underlying_price_at_entry: Optional[float] = None
    entry_date: Optional[date] = None
    notes: Optional[str] = None
    # Strategy-specific details (one of these based on strategy_type)
    vertical_spread: Optional[VerticalSpreadDetails] = None
    leap: Optional[LeapDetails] = None
    naked_option: Optional[NakedOptionDetails] = None
    synthetic_covered_call: Optional[SyntheticCoveredCallDetails] = None


class OptionStrategyResponse(BaseModel):
    id: int
    ticker: str
    strategy_type: str
    expiration_date: date
    quantity: int
    premium_paid: float
    underlying_price_at_entry: Optional[float]
    strategy_details: dict
    entry_date: date
    closed_date: Optional[date]
    close_premium: Optional[float]
    status: str
    notes: Optional[str]
    days_to_expiry: Optional[int] = None
    display_name: Optional[str] = None

    class Config:
        from_attributes = True


class CloseStrategyRequest(BaseModel):
    close_premium: float
    closed_date: Optional[date] = None
    status: Literal["closed", "expired"] = "closed"


class TickerExposure(BaseModel):
    ticker: str
    total_premium: float
    open_strategies_count: int
    strategies: list[OptionStrategyResponse]


# ============ SNAPSHOT SCHEMAS ============

class MonthlySnapshotCreate(BaseModel):
    snapshot_date: Optional[date] = None
    total_stocks_value: float = 0
    total_options_value: float = 0
    total_bonds_value: float = 0  # SPAXX
    cash_balance: float = 0
    snapshot_details: Optional[dict] = {}
    notes: Optional[str] = None


class MonthlySnapshotResponse(BaseModel):
    id: int
    snapshot_date: date
    total_stocks_value: float
    total_options_value: float
    total_bonds_value: float
    cash_balance: float
    total_portfolio_value: float
    snapshot_details: Optional[dict]
    notes: Optional[str]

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
    bonds_value: float
    cash_balance: float
    stocks_allocation: float
    options_allocation: float
    bonds_allocation: float
    expiring_soon_count: int


class ExpiringOption(BaseModel):
    id: int
    ticker: str
    strategy_type: str
    expiration_date: date
    days_to_expiry: int
    display_name: str
