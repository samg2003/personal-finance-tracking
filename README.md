# Portfolio Tracker

A personal finance dashboard for tracking stocks, options strategies, and portfolio performance with S&P 500 benchmarking.

## Features

- **Stock Tracking**: Buy/sell trades with automatic cost basis calculation
- **Options Strategies**: Track vertical spreads, LEAPs, naked options, and synthetic covered calls
- **Monthly Snapshots**: Record portfolio value over time
- **S&P 500 Benchmark**: Compare your returns against the market
- **Expiry Alerts**: Get notified when options are expiring within 90 days

## Quick Start

### Backend

```bash
cd backend
pip3 install -r requirements.txt
python3 main.py
```

The API will run at http://localhost:8000

### Frontend

```bash
cd frontend
npm install
npm run dev
```

The app will run at http://localhost:5173

## Data Storage

All data is stored in a single SQLite file (`backend/portfolio.db`). To migrate to a new machine, simply copy this file along with the codebase.

## Project Structure

```
stock_analysis/
├── backend/
│   ├── main.py           # FastAPI entry point
│   ├── database.py       # SQLAlchemy models
│   ├── schemas.py        # Pydantic schemas
│   ├── routers/          # API endpoints
│   │   ├── stocks.py
│   │   ├── options.py
│   │   ├── snapshots.py
│   │   └── benchmark.py
│   └── services/         # Business logic
│       ├── price_service.py
│       └── benchmark_service.py
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── pages/
│   │   ├── components/
│   │   └── lib/
│   └── ...
└── README.md
```

## Adding New Features

### New Options Strategy Type

1. Add to `StrategyType` enum in `backend/database.py`
2. Create schema in `backend/schemas.py`
3. Update `get_strategy_display_name()` in `backend/routers/options.py`
4. Add form fields in `frontend/src/components/StrategyForm.jsx`

### New Asset Class

1. Create new table in `database.py`
2. Create router in `routers/`
3. Add to monthly snapshot if needed
4. Create frontend page and forms
