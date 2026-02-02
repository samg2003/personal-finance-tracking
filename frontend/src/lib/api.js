/**
 * API client for backend communication.
 * All API calls go through /api proxy which forwards to FastAPI backend.
 */

const API_BASE = '/api';

async function fetchApi(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;

    const config = {
        headers: {
            'Content-Type': 'application/json',
            ...options.headers,
        },
        ...options,
    };

    if (config.body && typeof config.body === 'object') {
        config.body = JSON.stringify(config.body);
    }

    const response = await fetch(url, config);

    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: 'An error occurred' }));
        throw new Error(error.detail || `HTTP ${response.status}`);
    }

    if (response.status === 204) {
        return null;
    }

    return response.json();
}

// ============ DASHBOARD ============

export async function getDashboardSummary() {
    return fetchApi('/dashboard/summary');
}

export async function getExpiringAlerts() {
    return fetchApi('/dashboard/expiring');
}

// ============ STOCKS ============

export async function getStockHoldings(includePrices = true) {
    return fetchApi(`/stocks?include_prices=${includePrices}`);
}

export async function addStockTrade(trade) {
    return fetchApi('/stocks/trade', {
        method: 'POST',
        body: trade,
    });
}

export async function getTradeHistory(ticker) {
    return fetchApi(`/stocks/${ticker}/history`);
}

export async function getRecentTrades(limit = 20) {
    return fetchApi(`/stocks/trades/recent?limit=${limit}`);
}

export async function deleteTrade(tradeId) {
    return fetchApi(`/stocks/trade/${tradeId}`, { method: 'DELETE' });
}

// ============ OPTIONS ============

export async function getOpenOptions() {
    return fetchApi('/options/open');
}

export async function getAllOptions(status, ticker) {
    let params = [];
    if (status) params.push(`status=${status}`);
    if (ticker) params.push(`ticker=${ticker}`);
    const query = params.length ? `?${params.join('&')}` : '';
    return fetchApi(`/options${query}`);
}

export async function getExpiringOptions(days = 90) {
    return fetchApi(`/options/expiring?days=${days}`);
}

export async function getOptionsExposure() {
    return fetchApi('/options/exposure');
}

export async function getTickerExposure(ticker) {
    return fetchApi(`/options/exposure/${ticker}`);
}

export async function addOptionStrategy(strategy) {
    return fetchApi('/options', {
        method: 'POST',
        body: strategy,
    });
}

export async function closeOptionStrategy(strategyId, closeData) {
    return fetchApi(`/options/${strategyId}/close`, {
        method: 'PUT',
        body: closeData,
    });
}

export async function deleteOptionStrategy(strategyId) {
    return fetchApi(`/options/${strategyId}`, { method: 'DELETE' });
}

// ============ SNAPSHOTS ============

export async function getAllSnapshots() {
    return fetchApi('/snapshots');
}

export async function getLatestSnapshot() {
    return fetchApi('/snapshots/latest');
}

export async function getPrefilledSnapshot() {
    return fetchApi('/snapshots/prefill');
}

export async function createSnapshot(snapshot) {
    return fetchApi('/snapshots', {
        method: 'POST',
        body: snapshot,
    });
}

export async function updateSnapshot(snapshotId, snapshot) {
    return fetchApi(`/snapshots/${snapshotId}`, {
        method: 'PUT',
        body: snapshot,
    });
}

export async function deleteSnapshot(snapshotId) {
    return fetchApi(`/snapshots/${snapshotId}`, { method: 'DELETE' });
}

// ============ BENCHMARK ============

export async function getBenchmarkComparison() {
    return fetchApi('/benchmark/comparison');
}

export async function recalculateBenchmark() {
    return fetchApi('/benchmark/recalculate', { method: 'POST' });
}

export async function getBenchmarkStartDate() {
    return fetchApi('/benchmark/start-date');
}

export async function setBenchmarkStartDate(startDate) {
    return fetchApi(`/benchmark/start-date?start_date=${startDate}`, { method: 'PUT' });
}

// ============ RECONCILIATION & BULK ============

export async function getReconciliationData(forceRefresh = false, skipPrices = false) {
    const params = new URLSearchParams();
    if (forceRefresh) params.append('force_refresh', 'true');
    if (skipPrices) params.append('skip_prices', 'true');
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchApi(`/snapshots/reconciliation-data${query}`);
}

export async function createReconciliationSnapshot(data) {
    return fetchApi('/snapshots/reconcile', {
        method: 'POST',
        body: data,
    });
}

export async function getBulkTemplate() {
    return fetchApi('/bulk/template');
}

export async function bulkImportPortfolio(data) {
    return fetchApi('/bulk/import', {
        method: 'POST',
        body: data,
    });
}

// ============ EXPOSURE ============

export async function getExposureByTicker() {
    return fetchApi('/exposure/by-ticker');
}

export async function getMonthlyCashflow() {
    return fetchApi('/exposure/cashflow/monthly');
}

// ============ SETTINGS ============

export async function getSettings() {
    return fetchApi('/settings');
}

export async function updateSetting(key, value) {
    return fetchApi('/settings', {
        method: 'POST',
        body: JSON.stringify({ key, value }),
    });
}

export async function setManualPrice(ticker, price, price_date = null) {
    return fetchApi('/prices/manual', {
        method: 'POST',
        body: { ticker, price, price_date },
    });
}

export async function getPriceCache(limit = 50) {
    return fetchApi(`/prices?limit=${limit}`);
}

