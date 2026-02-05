"""
Price service - Database-only mode.
Prices are fetched from the database cache only. 
To update prices, use manual price setting via the API or import from snapshots.
"""

from datetime import datetime, date, timedelta
from typing import Optional
import logging
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import AssetPrice

logger = logging.getLogger(__name__)


def get_current_price(ticker: str, db: Optional[Session] = None, force_refresh: bool = False) -> Optional[float]:
    """
    Get current stock price for a ticker from database cache.
    Returns the most recent cached price for the ticker.
    """
    ticker = ticker.upper()
    today = date.today()
    
    if not db:
        logger.warning(f"No DB session provided for {ticker}")
        return None
    
    try:
        # First try to get today's price
        cached = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker,
            AssetPrice.price_date == today
        ).first()
        
        if cached:
            return cached.price
        
        # If not found for today, get the most recent price
        most_recent = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker
        ).order_by(AssetPrice.price_date.desc()).first()
        
        if most_recent:
            logger.debug(f"Using cached price for {ticker} from {most_recent.price_date}")
            return most_recent.price
            
        logger.warning(f"No cached price found for {ticker}")
        return None
        
    except Exception as e:
        logger.error(f"DB cache read error for {ticker}: {e}")
        return None


def get_prices_batch(tickers: list[str], db: Optional[Session] = None, force_refresh: bool = False) -> dict[str, Optional[float]]:
    """
    Get prices for multiple tickers from database cache.
    """
    if not tickers:
        return {}
    
    result = {}
    
    for ticker in tickers:
        ticker = ticker.upper()
        result[ticker] = get_current_price(ticker, db=db)
    
    return result


def set_price_manually(ticker: str, price: float, db: Session, date_val: Optional[date] = None, source: str = "manual", commit_db: bool = True):
    """Manually set a price in the DB cache."""
    ticker = ticker.upper()
    target_date = date_val or date.today()
    
    try:
        existing = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker,
            AssetPrice.price_date == target_date
        ).first()
        
        if existing:
            existing.price = price
            existing.source = source
            existing.updated_at = datetime.now()
        else:
            new_price = AssetPrice(
                ticker=ticker,
                price_date=target_date,
                price=price,
                source=source,
                updated_at=datetime.now()
            )
            db.add(new_price)
            
        if commit_db:
            db.commit()
        else:
            db.flush()
            
        logger.info(f"Set price {ticker} on {target_date}: ${price:.2f}")
    except Exception as e:
        logger.error(f"Failed to set manual price: {e}")
        if commit_db:
            db.rollback()
        raise e


def get_sp500_price(date_str: Optional[str] = None, db: Optional[Session] = None) -> Optional[float]:
    """
    Get S&P 500 (VOO) price from database cache.
    """
    ticker = "VOO"
    
    if date_str is None:
        return get_current_price(ticker, db=db)
    
    target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    
    if not db:
        return None
    
    # Check for exact date
    cached = db.query(AssetPrice).filter(
        AssetPrice.ticker == ticker,
        AssetPrice.price_date == target_date
    ).first()
    
    if cached:
        return cached.price
    
    # Get closest price before target date
    closest = db.query(AssetPrice).filter(
        AssetPrice.ticker == ticker,
        AssetPrice.price_date <= target_date
    ).order_by(AssetPrice.price_date.desc()).first()
    
    if closest:
        logger.debug(f"Using VOO price from {closest.price_date} for target {target_date}")
        return closest.price
    
    logger.warning(f"No VOO price found for {date_str}")
    return None
