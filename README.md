# 🚀 Premium Portfolio Tracker

A high-fidelity personal finance dashboard designed to track complex portfolios encompassing stocks and advanced option strategies. It provides real-time P&L, deep performance analytics, and automated S&P 500 benchmarking.

![Dashboard Preview](https://via.placeholder.com/800x450?text=Premium+Dark+UI+Dashboard)

## ✨ Core Features

### 📊 Performance & Analytics
- **Market Benchmarking**: Real-time comparison against S&P 500 (VOO) based on your specific capital entry dates.
- **Lifetime Portfolio View**: Aggregated P&L across all historical tickers, including realized, unrealized, and total gains.
- **Unified P&L Tracking**: Distinct tracking for "Total Change" (including deposits) vs "Market Gain" (pure investment alpha).
- **Net Capital Flow**: Visual tracking of contributions and withdrawals over time.

### 📈 Trading & Inventory
- **Unified Asset Model**: Stocks and options tracked in a single, cohesive ledger.
- **Option Strategy Engine**: Native support for Vertical Spreads, Iron Condors, LEAPs, and Synthetic Covered Calls.
- **Manual Enterprise Logic**: Ability to manually override option prices for illiquid or complex positions.
- **Smart Snapshots**: Record-keeping via a reconciliation workflow that compares live positions to past data.

### 🎨 Visual Excellence
- **Vibrant Dark Mode**: Glassmorphic UI design with curated HSL color palettes.
- **Interactive Charts**: Responsive performance and allocation visualizations powered by Recharts.
- **Expiry Alerts**: Real-time monitoring of upcoming option expirations.

## 🛠 Tech Stack
- **Backend**: FastAPI (Python), SQLAlchemy, yFinance.
- **Frontend**: React (Vite), Tailwind CSS, Lucide Icons, Recharts.
- **Database**: SQLite (Zero-config, portable).

## 🚀 Quick Start

### 1. Backend Setup
```bash
cd backend
pip3 install -r requirements.txt
# NOTE: If you see a database error on first launch, delete backend/portfolio.db 
# (it may be an encrypted placeholder) and restart.
python3 main.py
```
*API running at [http://localhost:8000](http://localhost:8000)*

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
*App running at [http://localhost:5173](http://localhost:5173)*

## 📖 Documentation
Detailed information regarding design decisions, data models, and system coupling can be found in the **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

## 📂 Data Management
- **Source of Truth**: All tracking data is stored in `backend/portfolio.db`.
- **Privacy Core**: The project supports **git-crypt**. If the database is encrypted, you must unlock it with your secret key or delete it to start with a fresh slate.
