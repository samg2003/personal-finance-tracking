
import sys
import os
import unittest
from datetime import date, timedelta
from sqlalchemy.orm import Session

# Add parent directory to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Add backend directory to path so internal imports work
sys.path.append(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend"))

from backend.database import SessionLocal, Asset, AssetType, Trade, AssetPrice, MonthlySnapshot, init_db
from backend.services.portfolio_service import PortfolioService
from backend.services.benchmark_service import recalculate_benchmark, estimate_monthly_deposit
from backend.services.valuation_service import ValuationService
from backend.services.price_service import set_price_manually

class TestPortfolioLogic(unittest.TestCase):
    def setUp(self):
        init_db()
        self.db = SessionLocal()
        # Clear DB
        self.db.query(Trade).delete()
        self.db.query(AssetPrice).delete()
        self.db.query(MonthlySnapshot).delete()
        self.db.query(Asset).delete()
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_backdated_trade_consistency(self):
        """
        Scenario: User adds a trade AFTER creating a snapshot that covers that date.
        Expected: Discrepancy in benchmark flow vs snapshot value.
        """
        print("\nRunning test_backdated_trade_consistency...")
        
        # 1. Jan 1 Snapshot: $10k Cash
        snap1 = MonthlySnapshot(
            snapshot_date=date(2024, 1, 1),
            cash_balance=10000.0,
            total_portfolio_value=10000.0
        )
        self.db.add(snap1)
        
        # 2. Feb 1 Snapshot: $10k Cash (User forgot to record the trade, or cash didn't move?)
        # Let's assume User manually entered this snapshot thinking "Nothing changed"
        snap2 = MonthlySnapshot(
            snapshot_date=date(2024, 2, 1),
            cash_balance=10000.0,
            total_portfolio_value=10000.0
        )
        self.db.add(snap2)
        self.db.commit()
        
        # 3. Add Backdated Trade (Jan 15): Buy $1000 Stock
        # "Oh, I forgot I bought this!"
        PortfolioService.add_trade({
            "ticker": "TEST",
            "asset_type": "stock",
            "action": "buy",
            "quantity": 10,
            "price_per_unit": 100.0,
            "total_amount": 1000.0,
            "trade_date": "2024-01-15"
        }, self.db)
        
        # 4. Verify Benchmark Logic
        # It should detect: Cash Delta ($0) - Net Trade Flow (-$1000) = Deposit (+$1000)
        # Because we spent $1000 on stock, but Cash didn't drop, we must have added $1000.
        
        # Inject Mock VOO Price for recalculate to work
        self.db.add(AssetPrice(ticker="VOO", price_date=date(2024, 1, 1), price=400, source="manual"))
        self.db.add(AssetPrice(ticker="VOO", price_date=date(2024, 2, 1), price=410, source="manual"))
        self.db.commit()

        benchmarks = recalculate_benchmark(self.db)
        feb_bench = next(b for b in benchmarks if b.month == date(2024, 2, 1))
        
        print(f"Feb Benchmark: Est. Deposit = {feb_bench.estimated_deposit}")
        
        # Assertion: logic treats this as a $1000 deposit
        self.assertEqual(feb_bench.estimated_deposit, 1000.0)
        
        # Observation for Report:
        # The System is "Self-Healing" in terms of Math, but the Snapshot is technically "Wrong" 
        # (it doesn't reflect the stock ownership... or does it?).
        # Snapshot Details are JSON. Checking if they auto-update? They DO NOT.
        # So Feb 1 Snapshot says "Total Value $10k", but we own $1000 stock + $10k Cash (implied).
        # Actual Portfolio Value should be $11k.
        # The Snapshot is STALE.
    
    def test_price_priority_manual_vs_trade(self):
        """
        Scenario: Manual Price set. Trade added later. Manual price should persist.
        """
        print("\nRunning test_price_priority_manual_vs_trade...")
        
        # Set Manual Price
        set_price_manually("AAPL", 500.0, self.db, date(2024, 1, 1))
        
        # Add Trade with different price
        PortfolioService.add_trade({
            "ticker": "AAPL",
            "asset_type": "stock",
            "action": "buy",
            "quantity": 1,
            "price_per_unit": 150.0,
            "total_amount": 150.0,
            "trade_date": "2024-01-01"
        }, self.db)
        
        # Check AssetPrice
        price_rec = self.db.query(AssetPrice).filter(
            AssetPrice.ticker == "AAPL",
            AssetPrice.price_date == date(2024, 1, 1)
        ).first()
        
        print(f"Price Source: {price_rec.source} | Value: {price_rec.price}")
        self.assertEqual(price_rec.source, "manual")
        self.assertEqual(price_rec.price, 500.0)

    def test_snapshot_blocks_trade_deletion(self):
        """
        Scenario: Try to delete a trade that is 'covered' by a future snapshot.
        Should Fail.
        """
        print("\nRunning test_snapshot_blocks_trade_deletion...")
        
        # 1. Add Trade Jan 1
        t = PortfolioService.add_trade({
            "ticker": "BLOCK",
            "asset_type": "stock",
            "action": "buy",
            "quantity": 1,
            "price_per_unit": 100,
            "total_amount": 100,
            "trade_date": "2024-01-01"
        }, self.db)
        
        # 2. Add Snapshot Feb 1
        self.db.add(MonthlySnapshot(snapshot_date=date(2024, 2, 1)))
        self.db.commit()
        
        # 3. Try Delete
        try:
            PortfolioService.delete_trade(t.id, self.db)
            self.fail("Should have raised Exception")
        except Exception as e:
            print(f"Caught expected exception: {e}")
            self.assertIn("Snapshot exists", str(e))

if __name__ == "__main__":
    unittest.main()
