"""
Portfolio Tracker API - Main entry point.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from database import init_db, SessionLocal
from routers import assets, snapshots, benchmark, bulk, exposure, settings, prices, dashboard
from services.price_service import refresh_all_open_positions

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database and refresh prices on startup."""
    init_db()
    
    # Refresh stock prices on startup
    try:
        db = SessionLocal()
        refreshed = refresh_all_open_positions(db)
        print(f"Refreshed {len(refreshed)} stock prices on startup")
        db.close()
    except Exception as e:
        print(f"Price refresh on startup failed: {e}")
    
    yield

app = FastAPI(
    title="Portfolio Tracker",
    description="Personal finance dashboard for stocks and options",
    version="1.1.0",
    lifespan=lifespan
)

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(assets.router)
app.include_router(snapshots.router)
app.include_router(benchmark.router)
app.include_router(bulk.router)
app.include_router(exposure.router)
app.include_router(settings.router)
app.include_router(prices.router)
app.include_router(dashboard.router)

@app.get("/")
def root():
    """Health check endpoint. Triggered reload."""
    return {"status": "ok", "message": "Portfolio Tracker API v1.1.0"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
