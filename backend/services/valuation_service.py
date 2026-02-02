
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
        Priority: Manual/Snapshot/Trade (AssetID) > Live (Ticker) > Global Last Known (Ticker) > Cost Basis
        """
        today = date.today()

        # 1. Manual Override / Recent Cache for specific AssetID
        # We check AssetPrice strictly for this asset_id
        price_rec = db.query(AssetPrice).filter(
            AssetPrice.asset_id == asset.id
        ).order_by(AssetPrice.price_date.desc()).first()
        
        # If we have a price for today or it's a manual entry, use it
        if price_rec:
            if price_rec.price_date == today or price_rec.source == "manual":
                 return price_rec.price

        # 2. Live Price (Only for Stocks)
        if asset.asset_type == AssetType.STOCK:
            live = fetch_live_price(asset.ticker, db, force_refresh)
            if live: 
                # Proactively update the cache for this specific asset_id
                from services.portfolio_service import PortfolioService
                PortfolioService._update_price_cache(db, asset.ticker, live, today, asset_id=asset.id)
                return live

        # 3. Snapshot / Historical fallback for specifically this AssetID
        # (price_rec was already sorted by date desc, so use it if available)
        if price_rec:
            return price_rec.price

        # 4. Global Fallback for Stocks (Ticker based, no asset_id)
        if asset.asset_type == AssetType.STOCK:
            last_global = db.query(AssetPrice).filter(
                AssetPrice.ticker == asset.ticker,
                AssetPrice.asset_id == None
            ).order_by(AssetPrice.price_date.desc()).first()
            if last_global: return last_global.price

        # 5. Last Resort: Cost Basis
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
