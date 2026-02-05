"""
Price service with smart caching.
Strategy: Check DB cache first, fallback to yfinance if not found.
"""

import yfinance as yf
from datetime import datetime, date, timedelta
from typing import Optional
import logging
import time
from sqlalchemy.orm import Session
from database import AssetPrice, Asset, AssetStatus

logger = logging.getLogger(__name__)

# Rate limiting
_last_api_call: datetime = datetime.min
MIN_CALL_INTERVAL = timedelta(seconds=1.0)


def _wait_for_rate_limit():
    """Wait if needed to respect rate limits."""
    global _last_api_call
    elapsed = datetime.now() - _last_api_call
    if elapsed < MIN_CALL_INTERVAL:
        wait_time = (MIN_CALL_INTERVAL - elapsed).total_seconds()
        time.sleep(wait_time)
    _last_api_call = datetime.now()


def get_price(ticker: str, target_date: Optional[date] = None, db: Optional[Session] = None, force_refresh: bool = False) -> Optional[float]:
    """
    Get stock price for a ticker on a specific date.
    
    Strategy:
    1. Check DB cache (AssetPrice) for the ticker on that date
    2. If not found (or force_refresh), fetch from yfinance
    3. Cache the result in AssetPrice
    
    Args:
        ticker: Stock ticker symbol
        target_date: Date to get price for (defaults to today)
        db: Database session
        force_refresh: If True, skip cache and fetch fresh
    
    Returns:
        Price as float, or None if not found
    """
    ticker = ticker.upper()
    target_date = target_date or date.today()
    
    # 1. Check DB Cache (unless force_refresh)
    if db and not force_refresh:
        cached = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker,
            AssetPrice.price_date == target_date
        ).first()
        
        if cached:
            # Always respect manual overrides
            if cached.source == "manual":
                return cached.price
            # Use cached price
            return cached.price
    
    # 2. Fetch from yfinance
    try:
        _wait_for_rate_limit()
        
        stock = yf.Ticker(ticker)
        price = None
        
        if target_date == date.today():
            # For today, get the latest price
            try:
                hist = stock.history(period="5d", interval="1d")
                if not hist.empty:
                    price = float(hist['Close'].iloc[-1])
                    logger.info(f"yfinance {ticker}: ${price:.2f}")
            except Exception as e:
                logger.debug(f"yfinance history failed for {ticker}: {e}")
        else:
            # For historical date, fetch specific range
            try:
                start_date = target_date
                end_date = target_date + timedelta(days=5)
                hist = stock.history(start=start_date, end=end_date)
                if not hist.empty:
                    price = float(hist['Close'].iloc[0])
                    logger.info(f"yfinance {ticker} ({target_date}): ${price:.2f}")
            except Exception as e:
                logger.debug(f"yfinance historical failed for {ticker}: {e}")
        
        # 3. Cache the result
        if price is not None and price > 0 and db:
            try:
                existing = db.query(AssetPrice).filter(
                    AssetPrice.ticker == ticker,
                    AssetPrice.price_date == target_date
                ).first()
                
                if existing:
                    if existing.source != "manual":  # Don't overwrite manual
                        existing.price = price
                        existing.source = "yfinance"
                        existing.updated_at = datetime.now()
                else:
                    new_price = AssetPrice(
                        ticker=ticker,
                        price_date=target_date,
                        price=price,
                        source="yfinance",
                        updated_at=datetime.now()
                    )
                    db.add(new_price)
                
                db.commit()
            except Exception as e:
                logger.error(f"DB cache save error: {e}")
                db.rollback()
        
        return price
        
    except Exception as e:
        logger.error(f"Price fetch failed for {ticker}: {e}")
    
    # 4. Fallback: Return most recent cached price
    if db:
        most_recent = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker
        ).order_by(AssetPrice.price_date.desc()).first()
        
        if most_recent:
            logger.debug(f"Using cached price for {ticker} from {most_recent.price_date}")
            return most_recent.price
    
    return None


def get_prices_batch(tickers: list[str], db: Optional[Session] = None, force_refresh: bool = False) -> dict[str, Optional[float]]:
    """Get prices for multiple tickers."""
    if not tickers:
        return {}
    
    result = {}
    for ticker in tickers:
        result[ticker.upper()] = get_price(ticker, db=db, force_refresh=force_refresh)
    
    return result


def set_price_manually(ticker: str, price: float, db: Session, date_val: Optional[date] = None, source: str = "manual", commit_db: bool = True, asset_id: Optional[int] = None):
    """Manually set a price in the DB cache."""
    ticker = ticker.upper()
    target_date = date_val or date.today()
    
    try:
        # If asset_id is provided, try to find an existing record for THAT specific asset on THAT date
        query = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker,
            AssetPrice.price_date == target_date
        )
        
        if asset_id:
            query = query.filter(AssetPrice.asset_id == asset_id)
        else:
            query = query.filter(AssetPrice.asset_id == None)
            
        existing = query.first()
        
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
                updated_at=datetime.now(),
                asset_id=asset_id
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
    """Get S&P 500 (VOO) price."""
    ticker = "VOO"
    target_date = None
    
    if date_str:
        target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    
    price = get_price(ticker, target_date=target_date, db=db)
    return round(price, 2) if price is not None else None


def refresh_all_open_positions(db: Session) -> dict:
    """
    Refresh prices for all open stock positions.
    Called on app startup to ensure prices are current.
    
    Returns:
        Dict with ticker -> price mapping for refreshed stocks
    """
    from database import AssetType
    
    # Get all unique stock tickers from open positions
    open_assets = db.query(Asset).filter(
        Asset.status == AssetStatus.OPEN,
        Asset.asset_type == AssetType.STOCK
    ).all()
    
    unique_tickers = list(set(a.ticker for a in open_assets))
    
    if not unique_tickers:
        logger.info("No open stock positions to refresh")
        return {}
    
    logger.info(f"Refreshing prices for {len(unique_tickers)} tickers: {unique_tickers}")
    
    refreshed = {}
    for ticker in unique_tickers:
        try:
            price = get_price(ticker, db=db, force_refresh=True)
            if price:
                refreshed[ticker] = price
                logger.info(f"Refreshed {ticker}: ${price:.2f}")
        except Exception as e:
            logger.error(f"Failed to refresh {ticker}: {e}")
    
    return refreshed


# Alias for backward compatibility
get_current_price = get_price
