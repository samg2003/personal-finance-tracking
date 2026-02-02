from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from datetime import date

from database import get_db, Settings

router = APIRouter(prefix="/settings", tags=["settings"])

class SettingsUpdate(BaseModel):
    initial_cash: Optional[float] = None
    benchmark_start_date: Optional[date] = None

class SettingsResponse(BaseModel):
    initial_cash: float = 0
    benchmark_start_date: Optional[date] = None

@router.get("/", response_model=SettingsResponse)
def get_settings(db: Session = Depends(get_db)):
    """Get all application settings."""
    initial_cash_setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
    benchmark_start_setting = db.query(Settings).filter(Settings.key == "benchmark_start_date").first()
    
    return {
        "initial_cash": float(initial_cash_setting.value) if initial_cash_setting else 0,
        "benchmark_start_date": date.fromisoformat(benchmark_start_setting.value) if benchmark_start_setting else None
    }

@router.post("/")
def update_settings(data: SettingsUpdate, db: Session = Depends(get_db)):
    """Update settings."""
    if data.initial_cash is not None:
        setting = db.query(Settings).filter(Settings.key == "initial_cash").first()
        if setting:
            setting.value = str(data.initial_cash)
        else:
            db.add(Settings(key="initial_cash", value=str(data.initial_cash)))
            
    if data.benchmark_start_date is not None:
        setting = db.query(Settings).filter(Settings.key == "benchmark_start_date").first()
        if setting:
            setting.value = data.benchmark_start_date.isoformat()
        else:
            db.add(Settings(key="benchmark_start_date", value=data.benchmark_start_date.isoformat()))
            
    db.commit()
    return {"status": "success"}
