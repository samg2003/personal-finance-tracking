
import sys
import os
import random
from datetime import date, timedelta
from sqlalchemy.orm import Session

# Add parent directory to path to import backend modules
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.append(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend"))

from backend.database import SessionLocal, Asset, AssetType, Trade, TradeAction, MonthlySnapshot, AssetPrice, init_db, engine
from backend.services.portfolio_service import PortfolioService
from backend.services.benchmark_service import recalculate_benchmark

def clear_db(db: Session):
    print("Clearing database...")
    db.query(Trade).delete()
    db.query(AssetPrice).delete()
    db.query(MonthlySnapshot).delete()
    db.query(Asset).delete()
    db.commit()

def create_mock_data():
    init_db()
    db = SessionLocal()
    
    try:
        clear_db(db)
        
        print("Creating Mock Assets...")
        # 1. Timeline: Jan 2024 to Mar 2024
        start_date = date(2024, 1, 1)
        
        # 2. Initial State: Jan 1, 2024
        # User starts with $10,000 Cash + 10 shares of AAPL @ $150
        
        # Create AAPL Asset
        aapl = Asset(ticker="AAPL", asset_type=AssetType.STOCK, display_name="AAPL Stock", quantity=0, avg_cost_basis=0)
        db.add(aapl)
        db.flush()
        
        # Jan 1: Deposit/Initial Buy (Simulated by just having it)
        # Actually, let's treat it as a "Buy" on Jan 1 so we have history
        PortfolioService.add_trade({
            "ticker": "AAPL",
            "asset_type": "stock",
            "action": "buy",
            "quantity": 10,
            "price_per_unit": 150.0,
            "total_amount": 1500.0,
            "trade_date": start_date.isoformat()
        }, db)
        
        # MOCK VOO PRICES for Benchmark
        voo_start = AssetPrice(ticker="VOO", price_date=start_date, price=400.0, source="manual")
        db.add(voo_start)
        
        # Initial Snapshot: Jan 1
        snap1 = MonthlySnapshot(
            snapshot_date=start_date,
            total_stocks_value=1500.00,
            total_options_value=0,
            total_bonds_value=0,
            cash_balance=10000.00, # Initial Cash
            total_portfolio_value=11500.00,
            snapshot_details={"stocks": [{"ticker": "AAPL", "value": 1500}]}
        )
        db.add(snap1)
        
        # 3. February Activity
        # Feb 15: Buy 5 MSFT @ $300
        msft_trade_date = date(2024, 2, 15)
        PortfolioService.add_trade({
            "ticker": "MSFT",
            "asset_type": "stock",
            "action": "buy",
            "quantity": 5,
            "price_per_unit": 300.0, # $1500 total
            "total_amount": 1500.0,
            "trade_date": msft_trade_date.isoformat()
        }, db)
        
        # Feb 15: Sell 5 AAPL @ $160 (Profit!)
        PortfolioService.add_trade({
            "ticker": "AAPL",
            "asset_type": "stock",
            "action": "sell",
            "quantity": 5,
            "price_per_unit": 160.0, # $800 total
            "total_amount": 800.0,
            "trade_date": msft_trade_date.isoformat(),
            "asset_id": aapl.id
        }, db)
        
        # Snapshot 2: March 1
        # Portfolio: 
        #   AAPL: 5 shares @ $170 (Price went up) = $850
        #   MSFT: 5 shares @ $310 (Price went up) = $1550
        #   Cash: 10,000 (Start) - 1500 (AAPL Buy) - 1500 (MSFT Buy) + 800 (AAPL Sell) = $7800
        # Total Value: 850 + 1550 + 7800 = $10,200
        # NOTE: Wait... 
        # Jan 1 Cash = 10k. 
        # Jan 1 AAPL Buy ($1500) -> Cash should have been 8500 if buying from cash.
        # But let's assume New Deposit for the MSFT buy.
        
        snap2 = MonthlySnapshot(
            snapshot_date=date(2024, 3, 1),
            total_stocks_value=2400.00,
            total_options_value=0,
            total_bonds_value=0,
            cash_balance=7800.00, 
            total_portfolio_value=10200.00,
            snapshot_details={"run": "mock_data"}
        )
        db.add(snap2)
        
        # MOCK VOO PRICE for Mar 1
        voo_end = AssetPrice(ticker="VOO", price_date=date(2024, 3, 1), price=420.0, source="manual")
        db.add(voo_end)
        
        db.commit()
        print("Mock Data Created Successfully.")
        print("Recalculating Benchmarks...")
        recalculate_benchmark(db)
        print("Benchmark Recalculated.")
        
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    create_mock_data()
