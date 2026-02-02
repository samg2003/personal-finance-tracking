
import logging
from datetime import date, datetime
from sqlalchemy.orm import Session
from typing import Optional, Dict

from database import AssetPrice, MonthlySnapshot, StockHolding, OptionStrategy
from services.price_service import get_current_price as fetch_live_price

logger = logging.getLogger(__name__)

class ValuationService:
    """
    Centralized service for asset valuation.
    Hierarchy: Manual Override > Live Price > Snapshot Implied > Cost Basis
    """

    @staticmethod
    def get_stock_price(ticker: str, db: Session, force_refresh: bool = False) -> float:
        """
        Get the current best-known price for a stock.
        """
        ticker = ticker.upper()
        today = date.today()

        # 1. Manual Override (Check AssetPrice for today with source='manual')
        manual_price = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker,
            AssetPrice.price_date == today,
            AssetPrice.source == "manual"
        ).first()
        if manual_price:
            return manual_price.price

        # 2. Live Price (Try fetching from yfinance if not cached or forced)
        # Note: price_service.get_current_price handles DB caching for us
        live_price = fetch_live_price(ticker, db, force_refresh)
        if live_price:
            return live_price

        # 3. Snapshot Implied Price (Latest Snapshot)
        # If live fetch failed or returned None, check latest snapshot
        latest_snapshot = db.query(MonthlySnapshot).order_by(
            MonthlySnapshot.snapshot_date.desc()
        ).first()

        if latest_snapshot and latest_snapshot.snapshot_details:
             details = latest_snapshot.snapshot_details
             if "stocks" in details:
                 for s in details["stocks"]:
                     if s.get("ticker") == ticker:
                         implied = s.get("implied_price") or (s.get("current_value", 0) / s.get("shares", 1) if s.get("shares") else 0)
                         if implied > 0:
                             return implied
        
        # 4. Fallback: Last known price in DB (any time)
        last_known = db.query(AssetPrice).filter(
            AssetPrice.ticker == ticker
        ).order_by(AssetPrice.price_date.desc()).first()
        
        if last_known:
            return last_known.price

        return 0.0

    @staticmethod
    def get_option_value(option: OptionStrategy, db: Session) -> float:
        """
        Get current value for an option strategy.
        Hierarchy: Latest Snapshot Value > Premium Paid (Cost Basis)
        """
        # 1. Snapshot Value
        latest_snapshot = db.query(MonthlySnapshot).order_by(
            MonthlySnapshot.snapshot_date.desc()
        ).first()

        if latest_snapshot and latest_snapshot.snapshot_details:
            details = latest_snapshot.snapshot_details
            if "options" in details:
                for opt_detail in details["options"]:
                    if opt_detail.get("id") == option.id:
                        return opt_detail.get("current_value", 0.0)

        # 2. Fallback: Cost Basis (Premium Paid)
        # Check if we have a manual price set for the underlying? 
        # (Advanced: Black Scholes not implemented yet)
        return option.premium_paid * option.quantity

    @staticmethod
    def get_portfolio_summary(db: Session) -> dict:
        """
        Calculate total portfolio value consistently.
        """
        # 1. Get baseline from latest snapshot
        latest_snapshot = db.query(MonthlySnapshot).order_by(
            MonthlySnapshot.snapshot_date.desc()
        ).first()

        if latest_snapshot:
            total_value = latest_snapshot.total_portfolio_value
            stocks_value = latest_snapshot.total_stocks_value
            options_value = latest_snapshot.total_options_value
            cash_balance = latest_snapshot.cash_balance + latest_snapshot.total_bonds_value
        else:
            # Fallback to summing holdings if no snapshot exists
            stocks_value = 0.0
            holdings = db.query(StockHolding).filter(StockHolding.shares > 0).all()
            for h in holdings:
                price = ValuationService.get_stock_price(h.ticker, db)
                stocks_value += h.shares * price

            options_value = 0.0
            options = db.query(OptionStrategy).filter(OptionStrategy.status == "open").all()
            for o in options:
                options_value += ValuationService.get_option_value(o, db)

            cash_balance = 0.0
            total_value = stocks_value + options_value + cash_balance

        # 2. Get expiring options count (within 90 days)
        from datetime import date, timedelta
        target_date = date.today() + timedelta(days=90)
        expiring_soon_count = db.query(OptionStrategy).filter(
            OptionStrategy.status == "open",
            OptionStrategy.expiration_date <= target_date
        ).count()

        return {
            "total_value": total_value,
            "stocks_value": stocks_value,
            "options_value": options_value,
            "cash_balance": cash_balance,
            "stocks_allocation": (stocks_value / total_value * 100) if total_value > 0 else 0,
            "options_allocation": (options_value / total_value * 100) if total_value > 0 else 0,
            "cash_allocation": (cash_balance / total_value * 100) if total_value > 0 else 0,
            "expiring_soon_count": expiring_soon_count
        }
