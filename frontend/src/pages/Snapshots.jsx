import { useState, useEffect } from 'react';
import { Plus, Trash2, Calendar, TrendingUp, Save, Upload, RefreshCw, AlertTriangle, Edit } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { UnifiedTradeForm } from '@/components/UnifiedTradeForm';
import {
    getAllSnapshots,
    createSnapshot,
    deleteSnapshot,
    getReconciliationData,
    createReconciliationSnapshot,
    bulkImportPortfolio,
    getBulkTemplate,
    addStockTrade,
    addOptionStrategy,
    getMonthlyCashflow,
    updateSnapshot,
} from '@/lib/api';

function EditSnapshotModal({ snapshot, isOpen, onClose, onSave }) {
    const [formData, setFormData] = useState({
        snapshot_date: '',
        cash_balance: '',
        voo_price: '',
        notes: '',
        stocks: [],
        options: []
    });

    useEffect(() => {
        if (snapshot) {
            const details = snapshot.snapshot_details || { stocks: [], options: [] };
            setFormData({
                snapshot_date: snapshot.snapshot_date,
                cash_balance: snapshot.cash_balance,
                voo_price: snapshot.voo_price || '',
                notes: snapshot.notes || '',
                stocks: details.stocks || [],
                options: details.options || []
            });
        }
    }, [snapshot]);

    const updateAssetValue = (type, index, newValue) => {
        const assets = [...formData[type]];
        const asset = { ...assets[index] };
        asset.current_value = parseFloat(newValue) || 0;
        assets[index] = asset;
        setFormData({ ...formData, [type]: assets });
    };

    const calculateTotals = () => {
        const stocksTotal = formData.stocks.reduce((sum, s) => sum + (s.current_value || 0), 0);
        const optionsTotal = formData.options.reduce((sum, o) => sum + (o.current_value || 0), 0);
        return { stocksTotal, optionsTotal, total: stocksTotal + optionsTotal + parseFloat(formData.cash_balance || 0) };
    };

    const totals = calculateTotals();

    const handleSubmit = (e) => {
        e.preventDefault();

        const payload = {
            snapshot_date: formData.snapshot_date,
            cash_balance: parseFloat(formData.cash_balance),
            notes: formData.notes,
            snapshot_details: {
                stocks: formData.stocks,
                options: formData.options
            }
        };

        if (formData.voo_price) {
            payload.voo_price = parseFloat(formData.voo_price);
        }

        onSave(payload);
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Edit Snapshot">
            <form onSubmit={handleSubmit} className="space-y-4 max-h-[80vh] overflow-y-auto">
                {/* Top Section: Date, Cash, VOO */}
                <div className="grid grid-cols-3 gap-4">
                    <div>
                        <Label>Date</Label>
                        <Input
                            type="date"
                            value={formData.snapshot_date}
                            onChange={e => setFormData({ ...formData, snapshot_date: e.target.value })}
                        />
                    </div>
                    <div>
                        <Label>Cash Balance ($)</Label>
                        <Input
                            type="number" step="0.01"
                            value={formData.cash_balance}
                            onChange={e => setFormData({ ...formData, cash_balance: e.target.value })}
                        />
                    </div>
                    <div>
                        <Label>S&P 500 Price (VOO)</Label>
                        <Input
                            type="number" step="0.01"
                            value={formData.voo_price}
                            onChange={e => setFormData({ ...formData, voo_price: e.target.value })}
                            placeholder="Optional"
                        />
                    </div>
                </div>

                {/* Stocks Table */}
                {formData.stocks.length > 0 && (
                    <div>
                        <Label className="mb-2 block">Stocks</Label>
                        <div className="border border-border rounded-lg overflow-hidden">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/50">
                                    <tr>
                                        <th className="text-left p-2">Ticker</th>
                                        <th className="text-right p-2">Shares</th>
                                        <th className="text-right p-2">Value ($)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {formData.stocks.map((stock, idx) => (
                                        <tr key={idx} className="border-t border-border">
                                            <td className="p-2">{stock.ticker}</td>
                                            <td className="text-right p-2">{stock.quantity || stock.shares}</td>
                                            <td className="text-right p-2">
                                                <Input
                                                    type="number"
                                                    step="0.01"
                                                    value={stock.current_value}
                                                    onChange={e => updateAssetValue('stocks', idx, e.target.value)}
                                                    className="text-right"
                                                />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Options Table */}
                {formData.options.length > 0 && (
                    <div>
                        <Label className="mb-2 block">Options</Label>
                        <div className="border border-border rounded-lg overflow-hidden">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/50">
                                    <tr>
                                        <th className="text-left p-2">Position</th>
                                        <th className="text-right p-2">Contracts</th>
                                        <th className="text-right p-2">Value ($)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {formData.options.map((option, idx) => (
                                        <tr key={idx} className="border-t border-border">
                                            <td className="p-2 text-xs">{option.display_name || option.ticker}</td>
                                            <td className="text-right p-2">{option.quantity}</td>
                                            <td className="text-right p-2">
                                                <Input
                                                    type="number"
                                                    step="0.01"
                                                    value={option.current_value}
                                                    onChange={e => updateAssetValue('options', idx, e.target.value)}
                                                    className="text-right"
                                                />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Totals Summary */}
                <div className="bg-muted/30 p-3 rounded-lg space-y-1 text-sm">
                    <div className="flex justify-between">
                        <span>Stocks Total:</span>
                        <span className="font-semibold">{formatCurrency(totals.stocksTotal)}</span>
                    </div>
                    <div className="flex justify-between">
                        <span>Options Total:</span>
                        <span className="font-semibold">{formatCurrency(totals.optionsTotal)}</span>
                    </div>
                    <div className="flex justify-between">
                        <span>Cash:</span>
                        <span className="font-semibold">{formatCurrency(parseFloat(formData.cash_balance || 0))}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-border text-base">
                        <span className="font-bold">Portfolio Total:</span>
                        <span className="font-bold text-primary">{formatCurrency(totals.total)}</span>
                    </div>
                </div>

                {/* Notes */}
                <div>
                    <Label>Notes</Label>
                    <Textarea
                        value={formData.notes}
                        onChange={e => setFormData({ ...formData, notes: e.target.value })}
                        rows={2}
                    />
                </div>

                {/* Actions */}
                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                    <Button type="submit">Save Changes</Button>
                </div>
            </form>
        </Modal>
    );
}
import { formatCurrency, formatDate, formatPercent, getGainLossClass, getExpiryClass, cn } from '@/lib/utils';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    Legend,
    LineChart,
    Line,
    ReferenceLine,
    Cell,
} from 'recharts';
import { ChevronDown, ChevronRight } from 'lucide-react';

export default function Snapshots() {
    const [snapshots, setSnapshots] = useState([]);
    const [loading, setLoading] = useState(true);
    const [reconcileLoading, setReconcileLoading] = useState(false);
    const [activeTab, setActiveTab] = useState('reconcile'); // 'reconcile', 'history', 'bulk'
    const [expandedSnapshot, setExpandedSnapshot] = useState(null);
    const [cashflowData, setCashflowData] = useState([]);
    const [editingSnapshot, setEditingSnapshot] = useState(null);

    // Reconciliation state
    const [reconcileData, setReconcileData] = useState(null);
    const [stockValues, setStockValues] = useState({});
    const [optionValues, setOptionValues] = useState({});
    const [cashBalance, setCashBalance] = useState(0);
    const [vooPrice, setVooPrice] = useState(0);
    const [notes, setNotes] = useState('');
    const [snapshotDate, setSnapshotDate] = useState(new Date().toISOString().split('T')[0]);
    const [saving, setSaving] = useState(false);

    // Trade form for fixing discrepancies
    const [showTradeForm, setShowTradeForm] = useState(false);

    // Bulk import state
    const [bulkJson, setBulkJson] = useState('');
    const [bulkError, setBulkError] = useState('');
    const [bulkSuccess, setBulkSuccess] = useState('');

    const fetchReconcileData = async () => {
        try {
            setReconcileLoading(true);
            const data = await getReconciliationData();
            setReconcileData(data);
            initializeValues(data);
        } catch (err) {
            console.error('Failed to fetch reconcile data:', err);
        } finally {
            setReconcileLoading(false);
        }
    };

    const initializeValues = (data) => {
        if (!data) return;

        const stockVals = {};
        data.stocks.forEach(s => {
            stockVals[s.id] = s.current_value;
        });
        setStockValues(stockVals);

        const optVals = {};
        data.options.forEach(o => {
            optVals[o.id] = o.current_value;
        });
        setOptionValues(optVals);

        // Unified cash field from new backend Response
        setCashBalance(data.last_cash_balance || 0);
        setVooPrice(data.voo_price || 0);
        setSnapshotDate(new Date().toISOString().split('T')[0]);
    };

    const fetchSnapshots = async () => {
        try {
            setLoading(true);
            const [snapshotsData, cashflowRes] = await Promise.all([
                getAllSnapshots(),
                getMonthlyCashflow()
            ]);
            setSnapshots(snapshotsData);
            setCashflowData(cashflowRes.cashflows || []);
        } catch (err) {
            console.error('Failed to fetch snapshots:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // Load snapshots immediately so UI shows up
        fetchSnapshots();
        // Load reconcile data in background (might be slow due to prices)
        fetchReconcileData();
    }, []);

    const fetchData = (forceRefresh = false) => {
        fetchSnapshots();
        fetchReconcileData(forceRefresh);
    };

    const handleStockValueChange = (id, value) => {
        setStockValues(prev => ({ ...prev, [id]: parseFloat(value) || 0 }));
    };

    const handleOptionValueChange = (id, value) => {
        setOptionValues(prev => ({ ...prev, [id]: parseFloat(value) || 0 }));
    };

    const getTotals = () => {
        const stocksTotal = Object.values(stockValues).reduce((sum, v) => sum + (v || 0), 0);
        const optionsTotal = Object.values(optionValues).reduce((sum, v) => sum + (v || 0), 0);
        const total = stocksTotal + optionsTotal + cashBalance;
        return { stocksTotal, optionsTotal, total };
    };

    const handleSaveSnapshot = async () => {
        setSaving(true);
        try {
            await createReconciliationSnapshot({
                snapshot_date: snapshotDate,
                stock_values: Object.entries(stockValues).map(([id, value]) => ({
                    id: parseInt(id),
                    current_value: value,
                })),
                option_values: Object.entries(optionValues).map(([id, value]) => ({
                    id: parseInt(id),
                    current_value: value,
                })),
                cash_balance: cashBalance,
                sp500_price: vooPrice,
                notes: notes || null,
            });
            setNotes('');
            await fetchData();
            setActiveTab('history');
        } catch (err) {
            alert(`Error saving snapshot: ${err.message}`);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        if (confirm('Are you sure you want to delete this snapshot?')) {
            await deleteSnapshot(id);
            fetchData();
        }
    };

    const handleUpdateSnapshot = async (data) => {
        try {
            await updateSnapshot(editingSnapshot.id, data);
            setEditingSnapshot(null);
            fetchData();
        } catch (err) {
            console.error('Failed to update snapshot:', err);
            alert('Failed to update snapshot');
        }
    };

    const handleLoadTemplate = async () => {
        try {
            const template = await getBulkTemplate();
            setBulkJson(JSON.stringify(template, null, 2));
        } catch (err) {
            setBulkError('Failed to load template');
        }
    };

    const handleBulkImport = async () => {
        setBulkError('');
        setBulkSuccess('');

        try {
            // Sanitize input (remove markdown code blocks if present)
            const cleanJson = bulkJson.replace(/```json/g, '').replace(/```/g, '').trim();
            const data = JSON.parse(cleanJson);
            const result = await bulkImportPortfolio(data);
            setBulkSuccess(`Imported ${result.stocks_added} stocks and ${result.options_added} options!`);
            setBulkJson('');
            fetchData();
        } catch (err) {
            if (err instanceof SyntaxError) {
                setBulkError('Invalid JSON format');
            } else {
                setBulkError(err.message);
            }
        }
    };

    const handleAddStockTrade = async (trade) => {
        await addStockTrade(trade);
        await fetchData();
    };

    const handleAddOptionStrategy = async (strategy) => {
        await addOptionStrategy(strategy);
        await fetchData();
    };

    // Calculate month-over-month changes
    const snapshotsWithChange = snapshots.map((snapshot, i) => {
        const prev = snapshots[i + 1];
        let change = null;
        let changePercent = null;

        if (prev) {
            change = snapshot.total_portfolio_value - prev.total_portfolio_value;
            changePercent = (change / prev.total_portfolio_value) * 100;
        }

        return { ...snapshot, change, changePercent };
    });

    // Chart data
    const chartData = [...snapshots].reverse().map(s => ({
        date: new Date(s.snapshot_date).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        stocks: s.total_stocks_value,
        options: s.total_options_value,
        cash: s.cash_balance,
        total: s.total_portfolio_value,
    }));

    const totals = getTotals();

    if (loading) {
        return <div className="text-muted-foreground text-center py-8">Loading...</div>;
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Monthly Snapshots</h1>
                    <p className="text-muted-foreground mt-1">Record and reconcile your portfolio</p>
                </div>
                <Button onClick={() => fetchData(true)} variant="outline">
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Refresh Prices
                </Button>
            </div>

            {/* Tab Navigation */}
            <div className="flex gap-2 p-1 bg-muted rounded-lg w-fit">
                {[
                    { id: 'reconcile', label: 'Record Snapshot', icon: Save },
                    { id: 'history', label: 'History', icon: Calendar },
                    { id: 'bulk', label: 'Bulk Import', icon: Upload },
                ].map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                            'flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors',
                            activeTab === tab.id
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        <tab.icon className="h-4 w-4" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Reconcile Tab */}
            {activeTab === 'reconcile' && (
                reconcileLoading && !reconcileData ? (
                    <div className="text-center py-12">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
                        <p className="text-muted-foreground">Fetching latest prices for reconciliation...</p>
                    </div>
                ) : reconcileData && (
                    <div className="space-y-6">
                        {/* Snapshot Date & Summary */}
                        <Card className="glass">
                            <CardContent className="pt-6">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-4">
                                        <div>
                                            <Label>Snapshot Date</Label>
                                            <Input
                                                type="date"
                                                value={snapshotDate}
                                                onChange={(e) => setSnapshotDate(e.target.value)}
                                                className="w-40"
                                            />
                                        </div>
                                        <Button variant="outline" size="sm" onClick={() => setShowTradeForm(true)}>
                                            <Plus className="h-4 w-4 mr-1" />
                                            Add Missing Trade
                                        </Button>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-sm text-muted-foreground">Portfolio Total</div>
                                        <div className="text-3xl font-bold">{formatCurrency(totals.total)}</div>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Stocks Section */}
                        <Card className="glass">
                            <CardHeader>
                                <CardTitle className="flex items-center justify-between">
                                    <span>Stocks</span>
                                    <Badge>{formatCurrency(totals.stocksTotal)}</Badge>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                {reconcileData.stocks.length > 0 ? (
                                    <div className="space-y-2">
                                        {reconcileData.stocks.map((stock) => (
                                            <div key={stock.id} className="flex items-center gap-4 p-3 bg-muted/30 rounded-lg">
                                                <div className="w-20 font-semibold">{stock.ticker}</div>
                                                <div className="flex-1 text-sm text-muted-foreground">
                                                    {stock.shares.toFixed(2)} shares @ {formatCurrency(stock.current_price || stock.avg_cost_basis)}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Label className="text-xs">Value:</Label>
                                                    <Input
                                                        type="number"
                                                        step="0.01"
                                                        value={stockValues[stock.id] || ''}
                                                        onChange={(e) => handleStockValueChange(stock.id, e.target.value)}
                                                        className="w-32 text-right"
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-muted-foreground text-center py-4">No stock holdings</p>
                                )}
                            </CardContent>
                        </Card>

                        {/* Options Section */}
                        <Card className="glass">
                            <CardHeader>
                                <CardTitle className="flex items-center justify-between">
                                    <span>Options</span>
                                    <Badge variant="secondary">{formatCurrency(totals.optionsTotal)}</Badge>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                {reconcileData.options.length > 0 ? (
                                    <div className="space-y-2">
                                        {reconcileData.options.map((option) => (
                                            <div
                                                key={option.id}
                                                className={cn(
                                                    "flex items-center gap-4 p-3 rounded-lg",
                                                    getExpiryClass(option.days_to_expiry)
                                                )}
                                            >
                                                <div className="w-20 font-semibold">{option.ticker}</div>
                                                <div className="flex-1">
                                                    <div className="text-sm">{option.display_name}</div>
                                                    <div className="text-xs text-muted-foreground">
                                                        Exp: {formatDate(option.expiration_date)} ({option.days_to_expiry}d)
                                                    </div>
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                    Qty: {option.quantity}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Label className="text-xs">Value:</Label>
                                                    <Input
                                                        type="number"
                                                        step="0.01"
                                                        value={optionValues[option.id] || ''}
                                                        onChange={(e) => handleOptionValueChange(option.id, e.target.value)}
                                                        className="w-32 text-right"
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-muted-foreground text-center py-4">No open options</p>
                                )}
                            </CardContent>
                        </Card>

                        <Card className="glass">
                            <CardHeader>
                                <CardTitle>Market & Cash</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div>
                                    <Label>S&P 500 Price (VOO)</Label>
                                    <div className="flex items-center gap-2">
                                        <Input
                                            type="number"
                                            step="0.01"
                                            value={vooPrice}
                                            onChange={(e) => setVooPrice(parseFloat(e.target.value) || 0)}
                                            placeholder="0.00"
                                            className="max-w-xs"
                                        />
                                        <span className="text-xs text-muted-foreground italic">Required for benchmark accuracy</span>
                                    </div>
                                </div>
                                <div>
                                    <Label>Total Cash (SPAXX, savings, etc.)</Label>
                                    <Input
                                        type="number"
                                        step="0.01"
                                        value={cashBalance}
                                        onChange={(e) => setCashBalance(parseFloat(e.target.value) || 0)}
                                        placeholder="0.00"
                                        className="max-w-xs"
                                    />
                                </div>
                            </CardContent>
                        </Card>

                        {/* Notes & Save */}
                        <Card className="glass">
                            <CardContent className="pt-6">
                                <div className="space-y-4">
                                    <div>
                                        <Label>Notes (optional)</Label>
                                        <Textarea
                                            value={notes}
                                            onChange={(e) => setNotes(e.target.value)}
                                            placeholder="Any notes about this snapshot..."
                                            rows={2}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <div className="grid grid-cols-3 gap-4 text-sm">
                                            <div><span className="text-muted-foreground">Stocks:</span> {formatCurrency(totals.stocksTotal)}</div>
                                            <div><span className="text-muted-foreground">Options:</span> {formatCurrency(totals.optionsTotal)}</div>
                                            <div><span className="text-muted-foreground">Cash:</span> {formatCurrency(cashBalance)}</div>
                                        </div>
                                        <Button onClick={handleSaveSnapshot} disabled={saving} size="lg">
                                            <Save className="h-4 w-4 mr-2" />
                                            {saving ? 'Saving...' : 'Save Snapshot'}
                                        </Button>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                ))}

            {/* History Tab */}
            {activeTab === 'history' && (
                <div className="space-y-6">
                    {/* Chart */}
                    {chartData.length > 1 && (
                        <Card className="glass">
                            <CardHeader>
                                <CardTitle>Portfolio Growth</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ResponsiveContainer width="100%" height={350}>
                                    <AreaChart data={chartData}>
                                        <defs>
                                            <linearGradient id="stocksGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8} />
                                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                            </linearGradient>
                                            <linearGradient id="optionsGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#a855f7" stopOpacity={0.8} />
                                                <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                                            </linearGradient>
                                            <linearGradient id="bondsGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#22c55e" stopOpacity={0.8} />
                                                <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                                        <YAxis
                                            tick={{ fill: '#94a3b8', fontSize: 12 }}
                                            tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                                        />
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: 'hsl(222.2 84% 6.5%)',
                                                border: '1px solid hsl(217.2 32.6% 17.5%)',
                                                borderRadius: '8px'
                                            }}
                                            formatter={(value) => formatCurrency(value)}
                                        />
                                        <Legend />
                                        <Area type="monotone" dataKey="stocks" name="Stocks" stackId="1" stroke="#3b82f6" fill="url(#stocksGrad)" />
                                        <Area type="monotone" dataKey="options" name="Options" stackId="1" stroke="#a855f7" fill="url(#optionsGrad)" />
                                        <Area type="monotone" dataKey="cash" name="Cash" stackId="1" stroke="#22c55e" fill="url(#bondsGrad)" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </CardContent>
                        </Card>
                    )}

                    {/* Cashflow Chart */}
                    {cashflowData.length > 0 && (
                        <Card className="glass">
                            <CardHeader>
                                <CardTitle>Net Capital Flow (Deposits & Withdrawals)</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ResponsiveContainer width="100%" height={300}>
                                    <LineChart data={cashflowData}>
                                        <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                                        <YAxis
                                            tick={{ fill: '#94a3b8', fontSize: 12 }}
                                            tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                                        />
                                        <Tooltip
                                            cursor={{ stroke: 'rgba(255,255,255,0.1)', strokeWidth: 2 }}
                                            contentStyle={{
                                                backgroundColor: 'hsl(222.2 84% 6.5%)',
                                                border: '1px solid hsl(217.2 32.6% 17.5%)',
                                                borderRadius: '8px'
                                            }}
                                            itemStyle={{ color: '#fff' }}
                                            labelStyle={{ color: '#fff' }}
                                            formatter={(value, name) => [formatCurrency(value), name === 'estimated_deposit' ? 'Net Flow' : name]}
                                            labelFormatter={(label) => `Month: ${label}`}
                                        />
                                        <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                                        <defs>
                                            <linearGradient id="lineColor" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#22c55e" stopOpacity={1} />
                                                <stop offset="95%" stopColor="#ef4444" stopOpacity={1} />
                                            </linearGradient>
                                        </defs>
                                        {/* Dynamic color logic is hard in single line, defaulting to primary green for now or using custom dot */}
                                        <Line
                                            type="monotone"
                                            dataKey="estimated_deposit"
                                            name="Net Flow"
                                            stroke="#22c55e"
                                            strokeWidth={2}
                                            dot={(props) => {
                                                const { cx, cy, payload } = props;
                                                const color = payload.estimated_deposit >= 0 ? '#22c55e' : '#ef4444';
                                                return (
                                                    <circle key={props.key} cx={cx} cy={cy} r={4} stroke={color} strokeWidth={2} fill="#0f172a" />
                                                );
                                            }}
                                        />
                                    </LineChart>
                                </ResponsiveContainer>
                            </CardContent>
                        </Card>
                    )}

                    {/* Snapshots List */}
                    <Card className="glass">
                        <CardHeader>
                            <CardTitle>Snapshot History</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {snapshotsWithChange.length > 0 ? (
                                <div className="space-y-3">
                                    {snapshotsWithChange.map((snapshot) => (
                                        <div
                                            key={snapshot.id}
                                            className="p-4 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
                                        >
                                            <div className="flex items-start justify-between">
                                                <div className="flex items-center gap-3">
                                                    <div className="p-2 bg-primary/20 rounded-lg">
                                                        <Calendar className="h-5 w-5 text-primary" />
                                                    </div>
                                                    <div>
                                                        <div className="font-semibold">{formatDate(snapshot.snapshot_date)}</div>
                                                        {snapshot.notes && (
                                                            <div className="text-sm text-muted-foreground">{snapshot.notes}</div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-4">
                                                    <div className="text-right">
                                                        <div className="text-xl font-bold">{formatCurrency(snapshot.total_portfolio_value)}</div>
                                                        {snapshot.change !== null && (
                                                            <div className={`text-sm ${getGainLossClass(snapshot.change)}`}>
                                                                {formatCurrency(snapshot.change)} ({formatPercent(snapshot.changePercent)})
                                                            </div>
                                                        )}
                                                    </div>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => setEditingSnapshot(snapshot)}
                                                        className="text-muted-foreground hover:text-primary"
                                                    >
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => handleDelete(snapshot.id)}
                                                        className="text-muted-foreground hover:text-destructive"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </div>



                                            <div className="grid grid-cols-3 gap-4 mt-4 pt-4 border-t border-border/50">
                                                <div>
                                                    <div className="text-xs text-muted-foreground">Stocks</div>
                                                    <div className="font-medium text-blue-400">{formatCurrency(snapshot.total_stocks_value)}</div>
                                                </div>
                                                <div>
                                                    <div className="text-xs text-muted-foreground">Options</div>
                                                    <div className="font-medium text-purple-400">{formatCurrency(snapshot.total_options_value)}</div>
                                                </div>
                                                <div>
                                                    <div className="text-xs text-muted-foreground">Cash</div>
                                                    <div className="font-medium text-emerald-400">{formatCurrency(snapshot.cash_balance)}</div>
                                                </div>
                                            </div>

                                            {/* Details Expansion */}
                                            {
                                                snapshot.snapshot_details && (
                                                    <div className="mt-4 pt-2 border-t border-border/50">
                                                        <button
                                                            onClick={() => setExpandedSnapshot(expandedSnapshot === snapshot.id ? null : snapshot.id)}
                                                            className="flex items-center gap-2 text-sm text-primary hover:text-primary/80 transition-colors mb-2"
                                                        >
                                                            {expandedSnapshot === snapshot.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                                            View Details
                                                        </button>

                                                        {expandedSnapshot === snapshot.id && (
                                                            <div className="space-y-4 pl-4 border-l-2 border-muted animate-in fade-in zoom-in-95 duration-200">
                                                                {/* Stocks Detail */}
                                                                {snapshot.snapshot_details.stocks && snapshot.snapshot_details.stocks.length > 0 && (
                                                                    <div>
                                                                        <h4 className="text-sm font-semibold mb-2">Stocks</h4>
                                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                                            {snapshot.snapshot_details.stocks.map(s => (
                                                                                <div key={s.id} className="flex justify-between text-sm p-2 bg-background/50 rounded">
                                                                                    <span>{s.ticker} <span className="text-muted-foreground">({s.shares.toFixed(2)} sh)</span></span>
                                                                                    <span>{formatCurrency(s.current_value)}</span>
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    </div>
                                                                )}

                                                                {/* Options Detail */}
                                                                {snapshot.snapshot_details.options && snapshot.snapshot_details.options.length > 0 && (
                                                                    <div>
                                                                        <h4 className="text-sm font-semibold mb-2">Options</h4>
                                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                                            {snapshot.snapshot_details.options.map(o => (
                                                                                <div key={o.id} className="flex justify-between text-sm p-2 bg-background/50 rounded">
                                                                                    <span>{o.display_name || `${o.ticker} ${o.strategy_type}`} <span className="text-muted-foreground">(x{o.quantity})</span></span>
                                                                                    <span>{formatCurrency(o.current_value)}</span>
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                )
                                            }
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-8 text-muted-foreground">
                                    <TrendingUp className="h-12 w-12 mx-auto mb-2 opacity-50" />
                                    <p>No snapshots yet</p>
                                    <p className="text-sm">Record your first snapshot in the "Record Snapshot" tab</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            )
            }

            {/* Bulk Import Tab */}
            {
                activeTab === 'bulk' && (
                    <Card className="glass">
                        <CardHeader>
                            <CardTitle className="flex items-center justify-between">
                                <span>Bulk Portfolio Import</span>
                                <Button variant="outline" size="sm" onClick={handleLoadTemplate}>
                                    Load Template
                                </Button>
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <p className="text-sm text-muted-foreground">
                                Paste JSON data to import your existing portfolio in bulk. This creates buy trades for stocks
                                (so you can sell later) and adds option strategies.
                            </p>

                            <Textarea
                                value={bulkJson}
                                onChange={(e) => setBulkJson(e.target.value)}
                                placeholder='{"stocks": [...], "options": [...], "cash_balance": 0}'
                                rows={15}
                                className="font-mono text-sm"
                            />

                            {bulkError && (
                                <div className="p-3 bg-destructive/20 border border-destructive rounded-lg flex items-center gap-2">
                                    <AlertTriangle className="h-4 w-4 text-destructive" />
                                    <span className="text-sm">{bulkError}</span>
                                </div>
                            )}

                            {bulkSuccess && (
                                <div className="p-3 bg-emerald-900/30 border border-emerald-800 rounded-lg">
                                    <span className="text-sm text-emerald-400">{bulkSuccess}</span>
                                </div>
                            )}

                            <div className="flex justify-end">
                                <Button onClick={handleBulkImport} disabled={!bulkJson.trim()}>
                                    <Upload className="h-4 w-4 mr-2" />
                                    Import Portfolio
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )
            }

            {/* Trade Form Modal */}
            <UnifiedTradeForm
                isOpen={showTradeForm}
                onClose={() => setShowTradeForm(false)}
                onSubmitStock={handleAddStockTrade}
                onSubmitOption={handleAddOptionStrategy}
            />

            <EditSnapshotModal
                isOpen={!!editingSnapshot}
                snapshot={editingSnapshot}
                onClose={() => setEditingSnapshot(null)}
                onSave={handleUpdateSnapshot}
            />
        </div >
    );
}
