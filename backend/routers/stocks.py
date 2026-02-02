"""
Stocks router - CRUD for stock holdings and trades.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date
from typing import Optional

from database import get_db, StockHolding, StockTrade, TradeAction
from schemas import StockTradeCreate, StockTradeResponse, StockHoldingResponse
from services.price_service import get_current_price, get_prices_batch

router = APIRouter(prefix="/stocks", tags=["stocks"])


@router.get("", response_model=list[StockHoldingResponse])
def get_all_holdings(include_prices: bool = True, db: Session = Depends(get_db)):
    """Get all stock holdings with optional live prices."""
    holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
    
    result = []
    tickers = [h.ticker for h in holdings]
    prices = get_prices_batch(tickers, db=db) if include_prices and tickers else {}
    
    # If prices are missing, try to fill from latest snapshot
    fallback_prices = {}
    if include_prices:
        missing_tickers = [t for t in tickers if not prices.get(t)]
        if missing_tickers:
            # Lazy import to avoid circular dep
            from database import MonthlySnapshot
            latest_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).first()
            if latest_snapshot and latest_snapshot.snapshot_details:
                details = latest_snapshot.snapshot_details
                if "stocks" in details:
                    for s in details["stocks"]:
                        # s is a dict with ticker, implied_price, etc
                        t = s.get("ticker", "").upper()
                        if t in missing_tickers:
                            # Use implied price (Total Value / Shares) if available
                            # Or stores as "implied_price"
                            p = s.get("implied_price")
                            if p:
                                fallback_prices[t] = p

    for holding in holdings:
        resp = StockHoldingResponse(
            id=holding.id,
            ticker=holding.ticker,
            shares=holding.shares,
            avg_cost_basis=holding.avg_cost_basis,
            first_purchase_date=holding.first_purchase_date
        )
        
        if include_prices:
            # Try live price first, then fallback
            price = prices.get(holding.ticker.upper()) or fallback_prices.get(holding.ticker.upper())
            
            if price:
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
    Add a stock trade (buy or sell).
    Automatically updates or creates the holding.
    """
    ticker = trade.ticker.upper()
    trade_date = trade.trade_date or date.today()
    total_amount = trade.shares * trade.price_per_share
    
    # Find or create holding
    holding = db.query(StockHolding).filter(StockHolding.ticker == ticker).first()
    
    if trade.action == "buy":
        if holding:
            # Update average cost basis
            old_total = holding.shares * holding.avg_cost_basis
            new_total = old_total + total_amount
            holding.shares += trade.shares
            holding.avg_cost_basis = new_total / holding.shares if holding.shares > 0 else 0
        else:
            holding = StockHolding(
                ticker=ticker,
                shares=trade.shares,
                avg_cost_basis=trade.price_per_share,
                first_purchase_date=trade_date
            )
            db.add(holding)
            db.flush()  # Get the ID
    else:  # sell
        if not holding or holding.shares < trade.shares:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot sell {trade.shares} shares of {ticker}. Only {holding.shares if holding else 0} available."
            )
        holding.shares -= trade.shares
        # Keep avg_cost_basis unchanged for tax tracking
    
    # Create trade record
    db_trade = StockTrade(
        holding_id=holding.id,
        trade_date=trade_date,
        action=TradeAction(trade.action),
        shares=trade.shares,
        price_per_share=trade.price_per_share,
        total_amount=total_amount,
        notes=trade.notes
    )
    db.add(db_trade)
    db.commit()
    db.refresh(db_trade)
    
    return StockTradeResponse(
        id=db_trade.id,
        ticker=ticker,
        action=trade.action,
        shares=db_trade.shares,
        price_per_share=db_trade.price_per_share,
        total_amount=db_trade.total_amount,
        trade_date=db_trade.trade_date,
        notes=db_trade.notes
    )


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
    """Delete a trade and reverse its effect on holdings."""
    trade = db.query(StockTrade).filter(StockTrade.id == trade_id).first()
    if not trade:
        raise HTTPException(status_code=404, detail="Trade not found")
    
    holding = db.query(StockHolding).filter(StockHolding.id == trade.holding_id).first()
    
    if holding:
        if trade.action == TradeAction.BUY:
            # Reverse buy: reduce shares
            holding.shares -= trade.shares
            # Recalculate avg cost basis from remaining trades
            remaining_trades = db.query(StockTrade).filter(
                StockTrade.holding_id == holding.id,
                StockTrade.id != trade_id,
                StockTrade.action == TradeAction.BUY
            ).all()
            
            if remaining_trades:
                total_cost = sum(t.total_amount for t in remaining_trades)
                total_shares = sum(t.shares for t in remaining_trades)
                holding.avg_cost_basis = total_cost / total_shares if total_shares > 0 else 0
        else:
            # Reverse sell: add back shares
            holding.shares += trade.shares
    
    db.delete(trade)
    db.commit()
    
    return {"message": "Trade deleted successfully"}
