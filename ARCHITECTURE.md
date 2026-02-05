# System Architecture

This document describes the high-level architecture, data models, and core design decisions of the Portfolio Tracker.

## Overview

The Portfolio Tracker is a personal finance application built to monitor investment performance across stocks and complex option strategies. It bridges the gap between simple brokerage views and professional-grade performance analytics.

```mermaid
graph TD
    Client[React Frontend] --> API[FastAPI Backend]
    API --> Services[Service Layer]
    Services --> DB[(SQLite / SQLAlchemy)]
    Services --> YFinance[yFinance API]
    
    subgraph Services
        VS[Valuation Service]
        PS[Portfolio Service]
        PriceS[Price Service]
        BS[Benchmark Service]
    end
```

## Data Model (ER)

The core of the system is a **Unified Asset-Trade Model**.

### 1. Unified Assets (`Asset`)
Instead of separate tables for stocks and options, everything is an "Asset".
- **Asset Types**: `stock`, `option`.
- **Metadata**: Options store expiration, strikes, and strategy types in a flexible `metadata_json` column.
- **Hierarchical**: Assets can reference an `underlying_asset_id` (e.g., an Option references its underlying Stock).

### 2. Transaction Ledger (`Trade`)
Every change in position is recorded as a `Trade` linked to an `Asset`.
- **Actions**: `buy`, `sell`.
- **Grants**: Specialized handling for `is_grant` trades (RSU/Option grants) which increase quantity without direct cash outlay.

### 3. Valuation & Snapshots
- **`MonthlySnapshot`**: Captures a point-in-time state of the entire portfolio. It is the source of truth for historical growth.
- **`AssetPrice`**: A smart cache for ticker prices. It tracks the source of truth for every value (`yfinance`, `manual`, or `snapshot`).

## Core Services

### Valuation Hierarchy
The `ValuationService` determines an asset's price using a strict priority ladder:
1. **Manual Override**: Specifically set for an asset ID.
2. **Live Feed**: Fetched from yfinance.
3. **Snapshot Implied**: The value used in the most recent historical snapshot.
4. **Cost Basis**: Fallback to the purchase price.

### Benchmark Logic
The `BenchmarkService` maintains a "Shadow Portfolio". 
- When you deposit money into your real portfolio, the benchmark logic "buys" an equivalent dollar amount of **VOO** (S&P 500 ETF) on that same date.
- This creates an apples-to-apples comparison of your returns vs. a passive index fund.

## Component Design

### Frontend Component Patterns
- **UnifiedTradeForm**: A singleton modal that handles multi-leg option strategies and simple stock buys through an adaptive UI.
- **Glassmorphic Cards**: All UI elements use a custom "Glass" CSS class for a premium, semi-transparent aesthetic.
- **Dynamic Recharts**: Charts (Area, Line, Pie) are configured with dynamic Y-axes and harmonized color palettes to highlight performance differentials.

## Key Decisions

1. **Snapshot-Based Reconciliation**: Instead of trying to reconstruct historical value from individual trades (which is brittle for options), we use point-in-time snapshots for performance tracking.
2. **SQLite for Simplicity**: Using SQLite ensures the entire database is a single file, making the application extremely portable.
3. **Implicit Net Capital Flow**: Capital contributions are estimated by comparing snapshot cash balances against trade-related cash impacts. This avoids needing separate "Deposit" forms.
