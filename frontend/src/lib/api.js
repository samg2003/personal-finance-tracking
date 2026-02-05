/**
 * API client for backend communication.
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

    if (config.body && typeof config.body === 'object' && !(config.body instanceof FormData)) {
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

// ============ ASSETS (NEW UNIFIED) ============

export async function getAssets(ticker, assetType, status = 'open') {
    let params = [];
    if (ticker) params.push(`ticker=${ticker}`);
    if (assetType) params.push(`asset_type=${assetType}`);
    if (status) params.push(`status=${status}`);
    const query = params.length ? `?${params.join('&')}` : '';
    return fetchApi(`/assets${query}`);
}

export async function addUnifiedTrade(tradeData) {
    return fetchApi('/assets/trade', {
        method: 'POST',
        body: tradeData,
    });
}

export async function getAssetHistory(assetId) {
    return fetchApi(`/assets/${assetId}/history`);
}

export async function getRecentTrades(limit = 20) {
    return fetchApi(`/assets/trades/recent?limit=${limit}`);
}

// ============ SNAPSHOTS ============

export async function getAllSnapshots() {
    return fetchApi('/snapshots');
}

export async function getReconciliationData() {
    return fetchApi('/snapshots/reconciliation-data');
}

export async function createReconciliationSnapshot(data) {
    return fetchApi('/snapshots/reconcile', {
        method: 'POST',
        body: data,
    });
}

export async function deleteSnapshot(snapshotId) {
    return fetchApi(`/snapshots/${snapshotId}`, { method: 'DELETE' });
}

// ============ BENCHMARK ============

export async function getBenchmarkComparison() {
    return fetchApi('/benchmark/comparison');
}

export async function getPerformanceAnalytics() {
    return fetchApi('/benchmark/analytics');
}

export async function recalculateBenchmark() {
    return fetchApi('/benchmark/recalculate', { method: 'POST' });
}

export async function getSettings() {
    return fetchApi('/settings');
}

export async function updateSetting(key, value) {
    return fetchApi('/settings', {
        method: 'POST',
        body: { key, value },
    });
}

// ============ EXPOSURE ============

export async function getExposureByTicker() {
    return fetchApi('/exposure/by-ticker');
}

export async function getMonthlyCashflow() {
    return fetchApi('/exposure/cashflow/monthly');
}

// ============ BULK ============

export async function bulkImportPortfolio(data) {
    return fetchApi('/bulk/import', {
        method: 'POST',
        body: data,
    });
}

// ============ PRICES ============

export async function setManualPrice(ticker, price, price_date = null, assetId = null) {
    return fetchApi('/prices/manual', {
        method: 'POST',
        body: { ticker, price, price_date, asset_id: assetId },
    });
}

export async function getPriceCache(limit = 50) {
    return fetchApi(`/prices?limit=${limit}`);
}

export async function deletePrice(id) {
    return fetchApi(`/prices/${id}`, { method: 'DELETE' });
}

export async function getLivePrice(ticker) {
    return fetchApi(`/prices/${ticker}`);
}

// LEGACY MAPPINGS (for compatibility during migration)
export const getStockHoldings = () => getAssets(null, 'stock');
export const getOpenOptions = () => getAssets(null, 'option');
export const addStockTrade = (trade) => addUnifiedTrade({ asset_type: 'stock', ...trade });
export const addOptionStrategy = (strategy) => addUnifiedTrade({ asset_type: 'option', ...strategy });
export const closeOptionStrategy = (id, data) => fetchApi(`/assets/${id}/close`, { method: 'PUT', body: data });
export const deleteOptionStrategy = (id) => fetchApi(`/assets/${id}`, { method: 'DELETE' });
export const deleteTrade = (id) => fetchApi(`/assets/trades/${id}`, { method: 'DELETE' });
export const getOptionsExposure = () => fetchApi('/exposure/by-ticker').then(data => (data.exposures || []).filter(e => e.options_count > 0));
export const getExpiringOptions = (days = 90) => getAssets(null, 'option').then(assets => {
    return assets.filter(a => a.days_to_expiry !== null && a.days_to_expiry <= days);
});
export const createSnapshot = (data) => {
    // Legacy maps separate stock/option lists; new backend wants unified asset_values
    const normalized = {
        snapshot_date: data.snapshot_date,
        asset_values: [...(data.stock_values || []), ...(data.option_values || [])],
        cash_balance: data.cash_balance,
        notes: data.notes
    };
    return createReconciliationSnapshot(normalized);
};
export const updateSnapshot = (id, data) => fetchApi(`/snapshots/${id}`, { method: 'PUT', body: data });
export const getBulkTemplate = () => fetchApi('/bulk/template');
