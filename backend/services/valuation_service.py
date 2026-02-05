
import logging
from datetime import date
from sqlalchemy.orm import Session
from database import Asset, AssetType, AssetStatus, AssetPrice, MonthlySnapshot
from services.price_service import get_current_price as fetch_live_price

logger = logging.getLogger(__name__)

class ValuationService:
    """
    Centralized service for asset valuation using the Unified Model.
    Hierarchy: Manual Override > Live Price > Snapshot Implied > Cost Basis
    """

    @staticmethod
    def get_asset_price(asset: Asset, db: Session, force_refresh: bool = False) -> float:
        """
        Get the current best-known price/unit for an asset.
        Stocks: Ticker-based cache (today) > Manual override > Historical
        Options: Manual override > Snapshot > Cost basis
        """
        today = date.today()

        # For STOCKS: prioritize ticker-based cache from startup refresh
        if asset.asset_type == AssetType.STOCK:
            # 1. Check today's cached price (from startup refresh)
            live = fetch_live_price(asset.ticker, db=db)
            if live:
                return live
            
            # 2. Fallback to asset-specific price (manual or snapshot)
            price_rec = db.query(AssetPrice).filter(
                AssetPrice.asset_id == asset.id
            ).order_by(AssetPrice.price_date.desc()).first()
            if price_rec:
                return price_rec.price
            
            # 3. Global fallback (ticker only, no asset_id)
            last_global = db.query(AssetPrice).filter(
                AssetPrice.ticker == asset.ticker,
                AssetPrice.asset_id == None
            ).order_by(AssetPrice.price_date.desc()).first()
            if last_global:
                return last_global.price
            
            # 4. Last resort: cost basis
            return asset.avg_cost_basis

        # For OPTIONS: prioritize manual/snapshot prices
        else:
            # 1. Check asset-specific price (manual override, snapshot)
            price_rec = db.query(AssetPrice).filter(
                AssetPrice.asset_id == asset.id
            ).order_by(AssetPrice.price_date.desc()).first()
            
            if price_rec:
                return price_rec.price
            
            # 2. Last resort: cost basis
            return asset.avg_cost_basis

    @staticmethod
    def get_portfolio_summary(db: Session) -> dict:
        """
        Unified summary from Asset table.
        """
        assets = db.query(Asset).filter(Asset.status == AssetStatus.OPEN).all()
        
        stocks_value = 0.0
        options_value = 0.0
        
        for a in assets:
            price = ValuationService.get_asset_price(a, db)
            val = a.quantity * price
            if a.asset_type == AssetType.STOCK:
                stocks_value += val
            else:
                options_value += val

        # Cash baseline
        latest_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).first()
        cash_balance = latest_snapshot.cash_balance if latest_snapshot else 0.0
        
        total_value = stocks_value + options_value + cash_balance
        
        # Expiring soon (90 days)
        from datetime import timedelta
        target_date = date.today() + timedelta(days=90)
        # We need to filter by metadata if we want strict option expiry
        # For now, let's keep it simple
        expiring_soon_count = 0
        for a in assets:
            if a.asset_type == AssetType.OPTION:
                metadata = a.metadata_json
                if isinstance(metadata, str):
                    import json
                    try: metadata = json.loads(metadata)
                    except: metadata = {}
                
                exp_str = metadata.get("expiration_date")
                if exp_str:
                    try:
                        exp_date = date.fromisoformat(exp_str)
                        if exp_date <= target_date:
                            expiring_soon_count += 1
                    except: pass

        # Get last snapshot data for reference
        last_snapshot_date = latest_snapshot.snapshot_date.isoformat() if latest_snapshot else None
        last_snapshot_value = latest_snapshot.total_portfolio_value if latest_snapshot else None

        # Calculate invested capital:
        # = cumulative deposits up to last snapshot + grants after last snapshot
        from database import SP500Benchmark, Trade, TradeAction
        
        # Get cumulative deposits from benchmark data
        latest_benchmark = db.query(SP500Benchmark).order_by(SP500Benchmark.month.desc()).first()
        cumulative_deposits = latest_benchmark.cumulative_deposit if latest_benchmark else 0.0
        
        # Add grants (is_grant=1, BUY action) that happened after the last snapshot
        pending_grants = 0.0
        if latest_snapshot:
            grant_trades = db.query(Trade).filter(
                Trade.trade_date > latest_snapshot.snapshot_date,
                Trade.is_grant == 1,
                Trade.action == TradeAction.BUY
            ).all()
            pending_grants = sum(t.total_amount for t in grant_trades)
        
        invested_capital = cumulative_deposits + pending_grants

        return {
            "total_value": total_value,
            "stocks_value": stocks_value,
            "options_value": options_value,
            "cash_balance": cash_balance,
            "stocks_allocation": (stocks_value / total_value * 100) if total_value > 0 else 0,
            "options_allocation": (options_value / total_value * 100) if total_value > 0 else 0,
            "cash_allocation": (cash_balance / total_value * 100) if total_value > 0 else 0,
            "expiring_soon_count": expiring_soon_count,
            "last_snapshot_date": last_snapshot_date,
            "last_snapshot_value": last_snapshot_value,
            "invested_capital": invested_capital,
        }
