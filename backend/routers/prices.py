from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import Optional, List
from datetime import date, datetime
from database import get_db, AssetPrice
from services.price_service import set_price_manually, get_current_price

router = APIRouter(prefix="/prices", tags=["prices"])

class ManualPriceRequest(BaseModel):
    ticker: str
    price: float
    price_date: Optional[date] = None

class AssetPriceResponse(BaseModel):
    id: int
    ticker: str
    price: float
    price_date: date
    source: str
    updated_at: date

    class Config:
        from_attributes = True

@router.get("", response_model=List[AssetPriceResponse])
def get_price_cache(limit: int = 50, db: Session = Depends(get_db)):
    """Get recent price cache entries."""
    prices = db.query(AssetPrice).order_by(AssetPrice.updated_at.desc()).limit(limit).all()
    return prices

@router.post("/manual")
def set_manual_price(data: ManualPriceRequest, db: Session = Depends(get_db)):
    """
    Manually set the price for a ticker in the cache.
    This acts as an override/fallback if live API fails.
    """
    if data.price <= 0:
        raise HTTPException(status_code=400, detail="Price must be positive")
    
    set_price_manually(data.ticker, data.price, db=db, date_val=data.price_date)
    return {
        "message": f"Set {data.ticker.upper()} price to ${data.price} for {data.price_date or date.today()}", 
        "ticker": data.ticker, 
        "price": data.price
    }

@router.get("/{ticker}")
def get_price(ticker: str, db: Session = Depends(get_db)):
    """Get current cached or live price for check."""
    price = get_current_price(ticker, db=db)
    return {"ticker": ticker.upper(), "price": price}
