
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy.orm import Session
from backend.database import SessionLocal, SP500Benchmark

def inspect_benchmark():
    db: Session = SessionLocal()
    try:
        benchmarks = db.query(SP500Benchmark).order_by(SP500Benchmark.month).all()
        print(f"Found {len(benchmarks)} benchmark records.")
        for b in benchmarks:
            print(f"Month: {b.month} | Est. Deposit: {b.estimated_deposit} | Cum. Deposit: {b.cumulative_deposit} | Shares: {b.hypothetical_shares:.4f}")
    except Exception as e:
        print(f"Error: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    inspect_benchmark()
