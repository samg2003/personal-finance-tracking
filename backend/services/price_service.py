"""
Price service for fetching live stock prices via yfinance.
Includes aggressive caching to avoid rate limiting from Yahoo Finance.
"""

import yfinance as yf
from datetime import datetime, date, timedelta
from typing import Optional
import logging
import time
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import AssetPrice

logger = logging.getLogger(__name__)

# Track last API call time for rate limiting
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


def get_current_price(ticker: str, db: Optional[Session] = None, force_refresh: bool = False) -> Optional[float]:
    """
    Get current stock price for a ticker.
    Checks DB cache (AssetPrice) for today's price first.
    If not found or forced, fetches from Yahoo Finance and saves to DB.
    """
    ticker = ticker.upper()
    today = date.today()
    
    # 1. Check DB Cache
    if db:
        try:
            cached = db.query(AssetPrice).filter(
                AssetPrice.ticker == ticker,
                AssetPrice.price_date == today
            ).first()
            
            if cached:
                # Always respect manual override, even if force_refresh is True
                if cached.source == "manual":
                    return cached.price
                
                # If not forced, use any cached price
                if not force_refresh:
                    return cached.price
            
            # If not today, check if we have a very recent price (e.g. yesterday close)?
            # For now, we enforce "today's fetch" policy for fresh data
            
        except Exception as e:
            logger.error(f"DB cache read error: {e}")
    
    # 2. Fetch Live
    try:
        _wait_for_rate_limit()
        
        stock = yf.Ticker(ticker)
        price = None
        
        # Try history method first
        try:
            hist = stock.history(period="1mo", interval="1d")
            if not hist.empty:
                price = float(hist['Close'].iloc[-1])
                logger.info(f"YF History {ticker}: ${price:.2f}")
        except Exception as e:
            logger.debug(f"YF History failed for {ticker}: {e}")
        
        # Fallback: try info dict
        if price is None:
            try:
                _wait_for_rate_limit()
                info = stock.info
                if info:
                    price = info.get('regularMarketPrice') or info.get('currentPrice') or info.get('previousClose')
            except Exception as e:
                logger.debug(f"YF Info failed for {ticker}: {e}")
        
        if price is not None and price == price and price > 0:
            # 3. Save to DB Cache
            if db:
                try:
                    # Upsert logic (delete existing for today if any, then add)
                    # Or check existing
                    existing = db.query(AssetPrice).filter(
                        AssetPrice.ticker == ticker,
                        AssetPrice.price_date == today
                    ).first()
                    
                    if existing:
                        # Only update if NOT manual (which we checked above, but safety check)
                        if existing.source != "manual":
                            existing.price = price
                            existing.source = "yfinance"
                            existing.updated_at = datetime.now()
                    else:
                        new_price = AssetPrice(
                            ticker=ticker,
                            price_date=today,
                            price=price,
                            source="yfinance",
                            updated_at=datetime.now()
                        )
                        db.add(new_price)
                    
                    db.commit()
                except Exception as e:
                    logger.error(f"DB cache save error: {e}")
                    db.rollback()
            
            return float(price)
            
    except Exception as e:
        logger.error(f"Price fetch failed for {ticker}: {e}")
    
    return None


def get_prices_batch(tickers: list[str], db: Optional[Session] = None, force_refresh: bool = False) -> dict[str, Optional[float]]:
    """
    Get prices for multiple tickers.
    Uses DB cache heavily.
    """
    if not tickers:
        return {}
        
    result = {}
    tickers_to_fetch = []
    today = date.today()
    
    # 1. Check Cache
    for ticker in tickers:
        ticker = ticker.upper()
        if db:
            cached = db.query(AssetPrice).filter(
                AssetPrice.ticker == ticker,
                AssetPrice.price_date == today
            ).first()
            
            if cached:
                if cached.source == "manual" or not force_refresh:
                    result[ticker] = cached.price
                    continue
        tickers_to_fetch.append(ticker)
    
    if not tickers_to_fetch:
        return result
        
    # 2. Batch Fetch
    try:
        _wait_for_rate_limit()
        logger.info(f"Batch fetching {len(tickers_to_fetch)}: {tickers_to_fetch}")
        
        data = yf.download(
            tickers_to_fetch, 
            period="1mo", 
            interval="1d", 
            group_by='ticker', 
            progress=False, 
            threads=True
        )
        
        for ticker in tickers_to_fetch:
            price = None
            try:
                ticker_data = data[ticker]
                if not ticker_data.empty:
                    price = float(ticker_data['Close'].iloc[-1])
            except:
                # Fallback
                price = get_current_price(ticker, db=None) # Don't pass DB here to avoid recursion/locking
            
            if price and price > 0:
                result[ticker] = price
                # Save to DB
                if db:
                    try:
                        existing = db.query(AssetPrice).filter(
                            AssetPrice.ticker == ticker,
                            AssetPrice.price_date == today
                        ).first()
                        if existing:
                             if existing.source != "manual":
                                existing.price = price
                                existing.source = "yfinance"
                        else:
                             db.add(AssetPrice(ticker=ticker, price=price, price_date=today, source="yfinance"))
                    except:
                        pass # Ignore individual save errors in batch
        
        if db:
            try:
                db.commit()
            except:
                db.rollback()
                
    except Exception as e:
        logger.error(f"Batch failed: {e}")
        # Serial fallback
        for t in tickers_to_fetch:
            # We already checked cache above, so force_refresh here might be okay?
            # But get_current_price handles force_refresh logic too.
            result[t] = get_current_price(t, db=db, force_refresh=force_refresh)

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
            db.flush() # Ensure ID availability or just stage it
            
        logger.info(f"Manually set {ticker} on {target_date}: {price}")
    except Exception as e:
        logger.error(f"Failed to set manual price: {e}")
        if commit_db:
            db.rollback()
        raise e


def get_sp500_price(date_str: Optional[str] = None, db: Optional[Session] = None) -> Optional[float]:
    """
    Get S&P 500 (VOO) price for a given date or current price.
    Using VOO as it's more reliable than SPY.
    """
    ticker = "VOO"
    
    if date_str is None:
        return get_current_price(ticker, db=db)
        
    target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    
    # Check DB Cache
    if db:
        cached = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker,
            AssetPrice.price_date == target_date
        ).first()
        if cached:
            return cached.price

    try:
        _wait_for_rate_limit()
        voo = yf.Ticker(ticker)
        start_date = target_date
        end_date = start_date + timedelta(days=5) # fetching a range to ensure we hit a trading day
        
        hist = voo.history(start=start_date, end=end_date)
        if not hist.empty:
            price = float(hist['Close'].iloc[0])
            
            # Cache it
            if db:
                set_price_manually(ticker, price, db, target_date)
                
            return price
        return None
    except Exception as e:
        logger.error(f"Error fetching S&P 500 price: {e}")
        return None
