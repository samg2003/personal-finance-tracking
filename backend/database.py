"""
Database configuration and SQLAlchemy models.
Single SQLite file (portfolio.db) for easy migration between machines.
"""

from sqlalchemy import create_engine, Column, Integer, String, Float, Date, Text, JSON, ForeignKey, Enum as SQLEnum
from sqlalchemy.orm import sessionmaker, declarative_base, relationship
from datetime import date
import enum
import os

# Database file path - can be overridden via environment variable
DB_PATH = os.environ.get("PORTFOLIO_DB_PATH", "portfolio.db")
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class StrategyType(str, enum.Enum):
    VERTICAL_SPREAD = "vertical_spread"
    LEAP = "leap"
    NAKED_OPTION = "naked_option"
    SYNTHETIC_COVERED_CALL = "synthetic_covered_call"


class StrategyStatus(str, enum.Enum):
    OPEN = "open"
    CLOSED = "closed"
    EXPIRED = "expired"


class TradeAction(str, enum.Enum):
    BUY = "buy"
    SELL = "sell"


# ============ MODELS ============

class StockHolding(Base):
    """Current stock holdings aggregated by ticker."""
    __tablename__ = "stock_holdings"
    
    id = Column(Integer, primary_key=True, index=True)
    ticker = Column(String(10), unique=True, nullable=False, index=True)
    shares = Column(Float, default=0)
    avg_cost_basis = Column(Float, default=0)
    first_purchase_date = Column(Date)
    
    trades = relationship("StockTrade", back_populates="holding")


class StockTrade(Base):
    """Individual stock buy/sell transactions."""
    __tablename__ = "stock_trades"
    
    id = Column(Integer, primary_key=True, index=True)
    holding_id = Column(Integer, ForeignKey("stock_holdings.id"), nullable=False)
    trade_date = Column(Date, nullable=False, default=date.today)
    action = Column(SQLEnum(TradeAction), nullable=False)
    shares = Column(Float, nullable=False)
    price_per_share = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False)
    notes = Column(Text)
    
    holding = relationship("StockHolding", back_populates="trades")


class OptionStrategy(Base):
    """
    Options strategies tracked at the strategy level (not individual legs).
    Strategy-specific details stored in strategy_details JSON field.
    """
    __tablename__ = "option_strategies"
    
    id = Column(Integer, primary_key=True, index=True)
    ticker = Column(String(10), nullable=False, index=True)
    strategy_type = Column(SQLEnum(StrategyType), nullable=False)
    expiration_date = Column(Date, nullable=False)
    quantity = Column(Integer, nullable=False, default=1)
    premium_paid = Column(Float, nullable=False)
    underlying_price_at_entry = Column(Float)
    strategy_details = Column(JSON, nullable=False)
    entry_date = Column(Date, nullable=False, default=date.today)
    closed_date = Column(Date)
    close_premium = Column(Float)
    status = Column(SQLEnum(StrategyStatus), default=StrategyStatus.OPEN)
    notes = Column(Text)


class MonthlySnapshot(Base):
    """
    Monthly portfolio snapshots for tracking value over time.
    User manually updates option values and cash; stock values can be auto-calculated.
    """
    __tablename__ = "monthly_snapshots"
    
    id = Column(Integer, primary_key=True, index=True)
    snapshot_date = Column(Date, nullable=False, unique=True, index=True)
    total_stocks_value = Column(Float, default=0)
    total_options_value = Column(Float, default=0)
    total_bonds_value = Column(Float, default=0)  # SPAXX / cash equivalents
    cash_balance = Column(Float, default=0)
    total_portfolio_value = Column(Float, default=0)
    # Store detailed breakdown of assets at time of snapshot
    # Format: { "stocks": [...], "options": [...] }
    snapshot_details = Column(JSON, default={})
    notes = Column(Text)


class SP500Benchmark(Base):
    """
    Tracks hypothetical S&P 500 investment for comparison.
    Each month's estimated deposit is tracked with corresponding S&P price.
    """
    __tablename__ = "sp500_benchmark"
    
    id = Column(Integer, primary_key=True, index=True)
    month = Column(Date, nullable=False, unique=True, index=True)
    estimated_deposit = Column(Float, default=0)
    cumulative_deposit = Column(Float, default=0)
    sp500_price = Column(Float)
    hypothetical_shares = Column(Float, default=0)
    hypothetical_value = Column(Float, default=0)


class Settings(Base):
    """Application settings (e.g., benchmark start date)."""
    __tablename__ = "settings"
    
    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(50), unique=True, nullable=False)
    value = Column(Text)


class AssetPrice(Base):
    """
    Historical price cache.
    Replaces ephemeral JSON cache.
    """
    __tablename__ = "asset_prices"
    
    id = Column(Integer, primary_key=True, index=True)
    ticker = Column(String(10), nullable=False, index=True)
    price_date = Column(Date, nullable=False, index=True)
    price = Column(Float, nullable=False)
    source = Column(String(20), default="yfinance")  # yfinance, manual, snapshot
    snapshot_id = Column(Integer, ForeignKey("monthly_snapshots.id"), nullable=True)
    updated_at = Column(Date, default=date.today)
    
    # Ensure one price per ticker per day
    # We use UniqueConstraint in table args, but for simplicity in SQLite just index
    # Actually UniqueConstraint is better
    from sqlalchemy import UniqueConstraint
    __table_args__ = (
        UniqueConstraint('ticker', 'price_date', name='uix_ticker_date'),
    )


def init_db():
    """Create all tables."""
    Base.metadata.create_all(bind=engine)


def get_db():
    """FastAPI dependency for database sessions."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
