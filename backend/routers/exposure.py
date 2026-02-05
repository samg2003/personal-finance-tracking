
"""
Exposure router - per-ticker combined stock + options exposure.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date, datetime

from database import get_db, Asset, AssetStatus, AssetType
from services.valuation_service import ValuationService

router = APIRouter(prefix="/exposure", tags=["exposure"])

@router.get("/by-ticker")
def get_exposure_by_ticker(db: Session = Depends(get_db)):
    """
    Unified exposure per ticker. Groups all asset types (Stocks, Options, etc.) by Ticker.
    Percentages are relative to the TOTAL portfolio (including cash).
    """
    open_assets = db.query(Asset).filter(Asset.status == AssetStatus.OPEN).all()
    today = date.today()
    
    # Get latest cash
    from database import MonthlySnapshot
    latest_snapshot = db.query(MonthlySnapshot).order_by(MonthlySnapshot.snapshot_date.desc()).first()
    cash_balance = latest_snapshot.cash_balance if latest_snapshot else 0.0

    exposure = {}
    total_stocks_value = 0
    total_stocks_cost = 0
    total_options_value = 0
    total_options_cost = 0
    
    for asset in open_assets:
        ticker = asset.ticker.upper()
        if ticker not in exposure:
            exposure[ticker] = {
                "ticker": ticker,
                "stock_shares": 0.0,
                "stock_value": 0.0,
                "stock_cost": 0.0,
                "options_value": 0.0,
                "options_cost": 0.0,
                "total_value": 0.0,
                "total_cost": 0.0,
                "strategies": []
            }
        
        price = ValuationService.get_asset_price(asset, db)
        val = asset.quantity * price
        cost = asset.quantity * asset.avg_cost_basis

        if asset.asset_type == AssetType.STOCK:
            exposure[ticker]["stock_shares"] += asset.quantity
            exposure[ticker]["stock_value"] += val
            exposure[ticker]["stock_cost"] += cost
            exposure[ticker]["stock_price"] = price # Current price
            exposure[ticker]["stock_avg_cost"] = asset.avg_cost_basis
            total_stocks_value += val
            total_stocks_cost += cost
        else:
            exposure[ticker]["options_value"] += val
            exposure[ticker]["options_cost"] += cost
            total_options_value += val
            total_options_cost += cost
            
            # Metadata extraction
            metadata = asset.metadata_json
            if isinstance(metadata, str):
                import json
                try: metadata = json.loads(metadata)
                except: metadata = {}
            
            exp_date_str = metadata.get("expiration_date") if isinstance(metadata, dict) else None
            underlying_entry = metadata.get("underlying_price_at_entry") if isinstance(metadata, dict) else None
            
            # Dynamic fetch if missing
            if underlying_entry is None:
                from database import Trade, TradeAction
                from services.price_service import get_price
                entry_trade = db.query(Trade).filter(
                    Trade.asset_id == asset.id,
                    Trade.action == TradeAction.BUY
                ).order_by(Trade.trade_date.asc()).first()
                
                if entry_trade:
                    underlying_entry = get_price(asset.ticker, target_date=entry_trade.trade_date, db=db)
                    if underlying_entry:
                        # Update and persist
                        if isinstance(asset.metadata_json, dict):
                            asset.metadata_json["underlying_price_at_entry"] = underlying_entry
                            from sqlalchemy.orm.attributes import flag_modified
                            flag_modified(asset, "metadata_json")
                            db.commit()

            from services.price_service import get_current_price
            underlying_current = get_current_price(asset.ticker, db=db)

            exposure[ticker]["strategies"].append({
                "id": asset.id,
                "display_name": asset.display_name,
                "quantity": asset.quantity,
                "value": val,
                "cost": cost,
                "pnl": val - cost,
                "pnl_percent": ((val / cost - 1) * 100) if cost > 0 else 0,
                "expiration": exp_date_str,
                "type": metadata.get("strategy_type", "option") if isinstance(metadata, dict) else "option",
                "underlying_entry_price": underlying_entry,
                "underlying_current_price": underlying_current
            })
            # Ensure top-level ticker has the current price for UI scannability
            if exposure[ticker].get("stock_price") is None:
                exposure[ticker]["stock_price"] = underlying_current

    # Total Portfolio Value
    portfolio_total = total_stocks_value + total_options_value + cash_balance
    total_pnl = (total_stocks_value + total_options_value) - (total_stocks_cost + total_options_cost)
    
    # Final ticker-level calculations
    result = []
    for ticker, data in exposure.items():
        data["total_value"] = data["stock_value"] + data["options_value"]
        data["total_cost"] = data["stock_cost"] + data["options_cost"]
        data["pnl"] = data["total_value"] - data["total_cost"]
        data["pnl_percent"] = ((data["total_value"] / data["total_cost"] - 1) * 100) if data["total_cost"] > 0 else 0
        data["percentage"] = (data["total_value"] / portfolio_total * 100) if portfolio_total > 0 else 0
        result.append(data)
            
    result.sort(key=lambda x: x["total_value"], reverse=True)
    
    return {
        "exposures": result,
        "portfolio_total": portfolio_total,
        "total_pnl": total_pnl,
        "total_pnl_percent": (total_pnl / (total_stocks_cost + total_options_cost) * 100) if (total_stocks_cost + total_options_cost) > 0 else 0,
        "cash_balance": cash_balance,
        "cash_percentage": (cash_balance / portfolio_total * 100) if portfolio_total > 0 else 0,
        "stocks_total": total_stocks_value,
        "options_total": total_options_value
    }

@router.get("/cashflow/monthly")
def get_monthly_cashflow(db: Session = Depends(get_db)):
    """
    Get estimated monthly cash flows.
    NOTE: Using new Trade model for estimation.
    """
    from database import MonthlySnapshot, Trade, Settings, TradeAction
    from datetime import timedelta
    
    # Get settings
    initial_cash_setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
    initial_cash = float(initial_cash_setting.value) if initial_cash_setting else 0
    
    # Get all snapshots in order
    snapshots = db.query(MonthlySnapshot).order_by(
        MonthlySnapshot.snapshot_date
    ).all()
    
    if len(snapshots) < 1:
        return {"cashflows": [], "total_deposits": 0}
    
    cashflows = []
    total_deposits = 0
    
    for i, snapshot in enumerate(snapshots):
        month_end = snapshot.snapshot_date
        current_cash = snapshot.cash_balance
        
        if i == 0:
            raw_deposit = snapshot.total_portfolio_value
            estimated_deposit = raw_deposit - initial_cash
        else:
            prev_snapshot = snapshots[i - 1]
            prev_cash = prev_snapshot.cash_balance
            month_start = prev_snapshot.snapshot_date + timedelta(days=1)
            
            # Get trades in this period (any cash impact)
            trades = db.query(Trade).filter(
                Trade.trade_date >= month_start,
                Trade.trade_date <= month_end
            ).all()
            
            # Net trade flow: money spent (negative) or received (positive)
            # In our Trade model, total_amount is likely the CASH impact?
            # actually we should clarify if total_amount includes signs.
            # Usually: Buy = money out (-), Sell = money in (+)
            net_trade_flow = 0
            for trade in trades:
                if trade.action == TradeAction.SELL:
                    net_trade_flow += abs(trade.total_amount)
                else:
                    net_trade_flow -= abs(trade.total_amount)
            
            cash_change = current_cash - prev_cash
            estimated_deposit = cash_change - net_trade_flow
        
        total_deposits += estimated_deposit
        
        cashflows.append({
            "month": snapshot.snapshot_date.strftime("%Y-%m"),
            "snapshot_date": snapshot.snapshot_date.isoformat(),
            "estimated_deposit": round(estimated_deposit, 2),
            "cumulative_deposits": round(total_deposits, 2),
            "portfolio_value": snapshot.total_portfolio_value,
            "cash_balance": current_cash,
            "is_withdrawal": estimated_deposit < 0,
        })
    
    return {
        "cashflows": cashflows,
        "total_deposits": round(total_deposits, 2),
        "initial_capital": initial_cash
    }
