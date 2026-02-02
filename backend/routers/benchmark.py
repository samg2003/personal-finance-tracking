"""
Benchmark router - S&P 500 comparison and settings.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date
from typing import Optional

from database import get_db
from schemas import BenchmarkComparisonResponse
from services.benchmark_service import (
    get_comparison_data,
    get_detailed_analytics,
    recalculate_benchmark,
    get_benchmark_start_date,
    set_benchmark_start_date
)

router = APIRouter(prefix="/benchmark", tags=["benchmark"])


@router.get("/comparison", response_model=BenchmarkComparisonResponse)
def get_benchmark_comparison(db: Session = Depends(get_db)):
    """Get portfolio vs S&P 500 comparison data."""
    data = get_comparison_data(db)
    return BenchmarkComparisonResponse(**data)


@router.get("/analytics")
def get_performance_analytics(db: Session = Depends(get_db)):
    """Get detailed performance analytics with rolling returns and period analysis."""
    return get_detailed_analytics(db)


@router.post("/recalculate")
def recalculate(db: Session = Depends(get_db)):
    """Force recalculation of benchmark data."""
    benchmarks = recalculate_benchmark(db)
    return {"message": f"Recalculated {len(benchmarks)} benchmark data points"}


@router.get("/start-date")
def get_start_date(db: Session = Depends(get_db)):
    """Get the current benchmark start date."""
    start_date = get_benchmark_start_date(db)
    return {"start_date": start_date.isoformat() if start_date else None}


@router.put("/start-date")
def update_start_date(start_date: date, db: Session = Depends(get_db)):
    """Set the benchmark comparison start date."""
    set_benchmark_start_date(db, start_date)
    recalculate_benchmark(db)
    return {"message": f"Benchmark start date set to {start_date}"}
