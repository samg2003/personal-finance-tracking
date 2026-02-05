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


class AssetType(str, enum.Enum):
    STOCK = "stock"
    OPTION = "option"


class AssetStatus(str, enum.Enum):
    OPEN = "open"
    CLOSED = "closed"


# ============ NEW UNIFIED MODELS ============

class Asset(Base):
    """Unified asset representation (Shares, Strategy, etc)."""
    __tablename__ = "assets"
    
    id = Column(Integer, primary_key=True, index=True)
    ticker = Column(String(10), nullable=False, index=True)
    asset_type = Column(SQLEnum(AssetType), nullable=False)
    status = Column(SQLEnum(AssetStatus), default=AssetStatus.OPEN, index=True)
    
    # Quantitative
    quantity = Column(Float, default=0)
    avg_cost_basis = Column(Float, default=0)
    
    # Metadata for options (strikes, expiration, etc.)
    # For stocks, might be empty or store company name
    metadata_json = Column(JSON, default={})
    display_name = Column(String(100))
    
    # Relationship to underlying asset (e.g. Option -> Stock)
    underlying_asset_id = Column(Integer, ForeignKey("assets.id"), nullable=True)
    underlying_asset = relationship("Asset", remote_side=[id], backref="derivatives")
    
    trades = relationship("Trade", back_populates="asset", cascade="all, delete-orphan")

class Trade(Base):
    """Unified ledger for all transactions."""
    __tablename__ = "trades"
    
    id = Column(Integer, primary_key=True, index=True)
    asset_id = Column(Integer, ForeignKey("assets.id"), nullable=False)
    trade_date = Column(Date, nullable=False, default=date.today)
    action = Column(SQLEnum(TradeAction), nullable=False)
    quantity = Column(Float, nullable=False)
    price_per_unit = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False) # Cash impact
    underlying_price = Column(Float) # Underlying price at time of trade
    notes = Column(Text)
    is_grant = Column(Integer, default=1)  # 1 = grant (no cash impact), 0 = normal trade. Default 1 for backward compatibility.
    
    asset = relationship("Asset", back_populates="trades")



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
    asset_id = Column(Integer, ForeignKey("assets.id"), nullable=True)
    updated_at = Column(Date, default=date.today)
    
    # Ensure one price per ticker per day (for stocks) or per asset per day (for options)
    from sqlalchemy import UniqueConstraint
    __table_args__ = (
        UniqueConstraint('ticker', 'price_date', 'asset_id', name='uix_ticker_date_asset'),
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
