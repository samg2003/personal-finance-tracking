"""
Stocks router - CRUD for stock holdings and trades.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date
from typing import Optional

from database import get_db, StockHolding, StockTrade, TradeAction
from schemas import StockTradeCreate, StockTradeResponse, StockHoldingResponse
from services.valuation_service import ValuationService
from services.portfolio_service import PortfolioService

router = APIRouter(prefix="/stocks", tags=["stocks"])


@router.get("", response_model=list[StockHoldingResponse])
def get_all_holdings(include_prices: bool = True, db: Session = Depends(get_db)):
    """Get all stock holdings with consolidated valuation."""
    holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
    
    result = []
    
    # Batch fetching not explicitly optimized in ValuationService yet, 
    # but cache will handle subsequent calls fast.
    # Future optimization: ValuationService.get_prices_batch()

    for holding in holdings:
        resp = StockHoldingResponse(
            id=holding.id,
            ticker=holding.ticker,
            shares=holding.shares,
            avg_cost_basis=holding.avg_cost_basis,
            first_purchase_date=holding.first_purchase_date
        )
        
        if include_prices:
            # Use unified Valuation Service
            price = ValuationService.get_stock_price(holding.ticker, db)
            
            if price > 0:
                resp.current_price = price
                resp.current_value = price * holding.shares
                cost_basis_total = holding.avg_cost_basis * holding.shares
                resp.gain_loss = resp.current_value - cost_basis_total
                resp.gain_loss_percent = (resp.gain_loss / cost_basis_total * 100) if cost_basis_total > 0 else 0
        
        result.append(resp)
    
    return result


@router.get("/all", response_model=list[StockHoldingResponse])
def get_all_holdings_including_sold(db: Session = Depends(get_db)):
    """Get all holdings including those with 0 shares (sold)."""
    holdings = db.query(StockHolding).all()
    return [StockHoldingResponse.model_validate(h) for h in holdings]


@router.post("/trade", response_model=StockTradeResponse)
def add_trade(trade: StockTradeCreate, db: Session = Depends(get_db)):
    """
    Add a stock trade via PortfolioService.
    """
    try:
        db_trade = PortfolioService.add_trade(trade, db)
        
        return StockTradeResponse(
            id=db_trade.id,
            ticker=db_trade.holding.ticker, # holding relationship
            action=trade.action,
            shares=db_trade.shares,
            price_per_share=db_trade.price_per_share,
            total_amount=db_trade.total_amount,
            trade_date=db_trade.trade_date,
            notes=db_trade.notes
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{ticker}/history", response_model=list[StockTradeResponse])
def get_trade_history(ticker: str, db: Session = Depends(get_db)):
    """Get trade history for a specific ticker."""
    ticker = ticker.upper()
    holding = db.query(StockHolding).filter(StockHolding.ticker == ticker).first()
    
    if not holding:
        return []
    
    trades = db.query(StockTrade).filter(
        StockTrade.holding_id == holding.id
    ).order_by(StockTrade.trade_date.desc()).all()
    
    return [
        StockTradeResponse(
            id=t.id,
            ticker=ticker,
            action=t.action.value,
            shares=t.shares,
            price_per_share=t.price_per_share,
            total_amount=t.total_amount,
            trade_date=t.trade_date,
            notes=t.notes
        )
        for t in trades
    ]


@router.get("/trades/recent", response_model=list[StockTradeResponse])
def get_recent_trades(limit: int = 20, db: Session = Depends(get_db)):
    """Get recent trades across all tickers."""
    trades = db.query(StockTrade).order_by(
        StockTrade.trade_date.desc()
    ).limit(limit).all()
    
    result = []
    for t in trades:
        holding = db.query(StockHolding).filter(StockHolding.id == t.holding_id).first()
        result.append(StockTradeResponse(
            id=t.id,
            ticker=holding.ticker if holding else "UNKNOWN",
            action=t.action.value,
            shares=t.shares,
            price_per_share=t.price_per_share,
            total_amount=t.total_amount,
            trade_date=t.trade_date,
            notes=t.notes
        ))
    
    return result


@router.delete("/trade/{trade_id}")
def delete_trade(trade_id: int, db: Session = Depends(get_db)):
    """Delete a trade via PortfolioService."""
    try:
        PortfolioService.delete_trade(trade_id, db)
        return {"message": "Trade deleted successfully"}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
