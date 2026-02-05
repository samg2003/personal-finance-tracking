
import { useState, useEffect } from 'react';
import { Plus, Trash2, ArrowUpRight, ArrowDownRight, Briefcase, History, Edit2, Check, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { UnifiedTradeForm } from '@/components/UnifiedTradeForm';
import { Modal } from '@/components/ui/Modal';
import { getAssets, getRecentTrades, addUnifiedTrade, setManualPrice } from '@/lib/api';
import { formatCurrency, formatPercent, formatDate, getGainLossClass, cn } from '@/lib/utils';

export default function Trades() {
    const [assets, setAssets] = useState([]);
    const [trades, setTrades] = useState([]);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [viewMode, setViewMode] = useState('open'); // 'open' or 'all'
    const [showTradeForm, setShowTradeForm] = useState(false);
    const [editingAssetId, setEditingAssetId] = useState(null);
    const [tempPrice, setTempPrice] = useState('');
    const [isSavingPrice, setIsSavingPrice] = useState(false);
    const [selectedTrade, setSelectedTrade] = useState(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

    const fetchData = async () => {
        try {
            setLoading(true);
            const [assetsData, tradesData, summaryData] = await Promise.all([
                getAssets(null, null, viewMode),
                getRecentTrades(1000),
                fetch('/api/dashboard/summary').then(r => r.json())
            ]);
            setAssets(assetsData);
            setTrades(tradesData);
            setSummary(summaryData);
        } catch (err) {
            console.error('Failed to fetch trades:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [viewMode]);

    const handleAddTrade = async (tradeData) => {
        await addUnifiedTrade(tradeData);
        fetchData();
    };

    const handleDeleteTrade = async (id) => {
        if (!confirm('Are you sure you want to delete this trade?')) return;
        try {
            const response = await fetch(`/api/assets/trades/${id}`, { method: 'DELETE' });
            if (!response.ok) {
                const err = await response.json();
                alert(err.detail || 'Failed to delete trade');
                return;
            }
            fetchData();
        } catch (err) {
            console.error('Delete failed:', err);
            alert('An error occurred');
        }
    };

    const totalValue = assets.reduce((sum, a) => sum + (a.current_value || 0), 0);
    const stocksOnly = assets.filter(a => a.type === 'stock');
    const optionsOnly = assets.filter(a => a.type === 'option');

    // For snapshot value display
    const snapshotValue = summary?.last_snapshot_value;
    const snapshotDate = summary?.last_snapshot_date;

    if (loading) {
        return <div className="text-muted-foreground text-center py-8">Loading...</div>;
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Portfolio Trades</h1>
                    <div className="flex items-center gap-4 mt-1">
                        <p className="text-muted-foreground">Manage all stocks and options in one place</p>
                        <div className="flex bg-muted/50 p-1 rounded-lg border border-border/50">
                            <button
                                onClick={() => setViewMode('open')}
                                className={cn(
                                    "px-3 py-1 text-xs font-bold rounded-md transition-all",
                                    viewMode === 'open' ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                                )}
                            >
                                Open Only
                            </button>
                            <button
                                onClick={() => setViewMode('all')}
                                className={cn(
                                    "px-3 py-1 text-xs font-bold rounded-md transition-all",
                                    viewMode === 'all' ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                                )}
                            >
                                All Trades
                            </button>
                        </div>
                    </div>
                </div>
                <Button onClick={() => setShowTradeForm(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    New Trade
                </Button>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Total Value</div>
                        <div className="text-2xl font-bold">{formatCurrency(totalValue)}</div>
                        <div className="text-xs text-muted-foreground mt-1">
                            Cash: {summary?.cash_balance ? formatCurrency(summary.cash_balance) : '-'}
                        </div>
                    </CardContent>
                </Card>
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Open Stocks</div>
                        <div className="text-2xl font-bold">{stocksOnly.length}</div>
                    </CardContent>
                </Card>
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Open Options</div>
                        <div className="text-2xl font-bold">{optionsOnly.length}</div>
                    </CardContent>
                </Card>
            </div>

            {/* Conditional Views */}
            {viewMode === 'open' ? (
                <div className="grid gap-6 lg:grid-cols-2">
                    {/* Stocks Card */}
                    <Card className="glass">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Briefcase className="h-5 w-5 text-blue-400" />
                                Open Stocks
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-border text-left">
                                            <th className="pb-3 font-medium text-muted-foreground">Ticker</th>
                                            <th className="pb-3 font-medium text-muted-foreground">Qty</th>
                                            <th className="pb-3 font-medium text-muted-foreground">Avg Cost</th>
                                            <th className="pb-3 font-medium text-muted-foreground">Price</th>
                                            <th className="pb-3 font-medium text-muted-foreground text-right">P/L</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {stocksOnly.map((asset) => {
                                            const pnl = (asset.current_price - asset.avg_cost_basis) * asset.quantity;
                                            const pnlPercent = ((asset.current_price / asset.avg_cost_basis) - 1) * 100;
                                            return (
                                                <tr key={asset.id} className="border-b border-border/50 hover:bg-muted/20 transition-colors">
                                                    <td className="py-3 font-semibold">{asset.ticker}</td>
                                                    <td className="py-3">{asset.quantity}</td>
                                                    <td className="py-3">{formatCurrency(asset.avg_cost_basis)}</td>
                                                    <td className="py-3">{formatCurrency(asset.current_price)}</td>
                                                    <td className={`py-3 text-right font-medium ${getGainLossClass(pnl)}`}>
                                                        {pnl >= 0 ? '+' : ''}{formatCurrency(pnl)}
                                                        <span className="text-xs ml-1">({pnlPercent >= 0 ? '+' : ''}{pnlPercent.toFixed(1)}%)</span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                        {stocksOnly.length === 0 && (
                                            <tr><td colSpan="5" className="py-4 text-center text-muted-foreground">No open stocks</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Options Card */}
                    <Card className="glass">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <ArrowUpRight className="h-5 w-5 text-purple-400" />
                                Open Options
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-border text-left">
                                            <th className="pb-3 font-medium text-muted-foreground">Name</th>
                                            <th className="pb-3 font-medium text-muted-foreground">Qty</th>
                                            <th className="pb-3 font-medium text-muted-foreground">Underlying</th>
                                            <th className="pb-3 font-medium text-muted-foreground text-right">Total Cost</th>
                                            <th className="pb-3 font-medium text-muted-foreground text-right">Total Current Value</th>
                                            <th className="pb-3 font-medium text-muted-foreground text-right">P/L</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {optionsOnly.map((asset) => {
                                            const entryPrice = asset.metadata?.underlying_price_at_entry;
                                            const currentUnderlying = asset.underlying_current_price;
                                            const totalCost = asset.avg_cost_basis * asset.quantity;
                                            const totalValue = asset.current_value;
                                            const pnl = totalValue - totalCost;
                                            const pnlPercent = totalCost > 0 ? (pnl / totalCost * 100) : 0;
                                            const currentPrice = asset.current_price || (asset.quantity > 0 ? totalValue / asset.quantity : 0);

                                            const isEditing = editingAssetId === asset.id;

                                            const handleSavePrice = async () => {
                                                if (!tempPrice || isNaN(tempPrice)) return;
                                                setIsSavingPrice(true);
                                                try {
                                                    await setManualPrice(asset.ticker, parseFloat(tempPrice), null, asset.id);
                                                    setEditingAssetId(null);
                                                    fetchData(); // Refresh to see updated valuation
                                                } catch (err) {
                                                    console.error("Failed to save price", err);
                                                    alert("Failed to save price");
                                                } finally {
                                                    setIsSavingPrice(false);
                                                }
                                            };

                                            return (
                                                <tr key={asset.id} className="border-b border-border/50 hover:bg-muted/20 transition-colors group">
                                                    <td className="py-3">
                                                        <div className="font-semibold text-xs">{asset.display_name}</div>
                                                    </td>
                                                    <td className="py-3">{asset.quantity}</td>
                                                    <td className="py-3">
                                                        <div className="flex flex-col">
                                                            <span className="font-bold text-primary">
                                                                {currentUnderlying ? formatCurrency(currentUnderlying) : '-'}
                                                            </span>
                                                            {entryPrice && (
                                                                <span className="text-[10px] text-muted-foreground">
                                                                    Initial: {formatCurrency(entryPrice)}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 text-right">
                                                        {formatCurrency(totalCost)}
                                                    </td>
                                                    <td className="py-3 text-right font-medium">
                                                        {isEditing ? (
                                                            <div className="flex items-center justify-end gap-1">
                                                                <input
                                                                    type="number"
                                                                    step="0.01"
                                                                    className="w-20 bg-background border border-primary/50 rounded px-1 py-0.5 text-right text-sm"
                                                                    value={tempPrice}
                                                                    onChange={e => setTempPrice(e.target.value)}
                                                                    autoFocus
                                                                    onKeyDown={e => {
                                                                        if (e.key === 'Enter') handleSavePrice();
                                                                        if (e.key === 'Escape') setEditingAssetId(null);
                                                                    }}
                                                                />
                                                                <button onClick={handleSavePrice} disabled={isSavingPrice} className="text-emerald-500 hover:text-emerald-400">
                                                                    <Check className="h-4 w-4" />
                                                                </button>
                                                                <button onClick={() => setEditingAssetId(null)} className="text-muted-foreground hover:text-foreground">
                                                                    <X className="h-4 w-4" />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="flex items-center justify-end gap-2 group-hover:bg-muted/30 rounded px-1 -mr-1 transition-colors">
                                                                <span>{formatCurrency(totalValue)}</span>
                                                                <button
                                                                    onClick={() => {
                                                                        setEditingAssetId(asset.id);
                                                                        setTempPrice(currentPrice.toFixed(2));
                                                                    }}
                                                                    className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-primary"
                                                                >
                                                                    <Edit2 className="h-3 w-3" />
                                                                </button>
                                                            </div>
                                                        )}
                                                        <div className="text-[10px] text-muted-foreground">
                                                            {isEditing ? 'price / unit' : `@ ${formatCurrency(currentPrice)}`}
                                                        </div>
                                                    </td>
                                                    <td className={`py-3 text-right font-medium ${getGainLossClass(pnl)}`}>
                                                        <div className="flex flex-col items-end">
                                                            <span>{pnl >= 0 ? '+' : ''}{formatCurrency(pnl)}</span>
                                                            <span className="text-[10px]">
                                                                {pnlPercent >= 0 ? '▲' : '▼'} {Math.abs(pnlPercent).toFixed(1)}%
                                                            </span>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                        {optionsOnly.length === 0 && (
                                            <tr><td colSpan="6" className="py-4 text-center text-muted-foreground">No open options</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            ) : (
                <Card className="glass">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <History className="h-5 w-5 text-blue-400" />
                            Lifetime Portfolio (Ticker Summary)
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-border text-left font-black uppercase text-[10px] tracking-widest text-muted-foreground/60">
                                        <th className="pb-3 px-2">Ticker</th>
                                        <th className="pb-3">Type Split</th>
                                        <th className="pb-3 text-right">Realized P&L</th>
                                        <th className="pb-3 text-right">Unrealized P&L</th>
                                        <th className="pb-3 text-right">Total P&L</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(() => {
                                        const grouped = assets.reduce((acc, a) => {
                                            if (!acc[a.ticker]) acc[a.ticker] = { ticker: a.ticker, totalPnl: 0, realizedPnl: 0, unrealizedPnl: 0, sTotalPnl: 0, oTotalPnl: 0 };
                                            const t = acc[a.ticker];
                                            t.totalPnl += (a.total_pnl || 0);
                                            t.realizedPnl += (a.realized_pnl || 0);
                                            t.unrealizedPnl += (a.unrealized_pnl || 0);
                                            if (a.type === 'stock') {
                                                t.sTotalPnl += (a.total_pnl || 0);
                                            } else {
                                                t.oTotalPnl += (a.total_pnl || 0);
                                            }
                                            return acc;
                                        }, {});

                                        return Object.values(grouped)
                                            .sort((a, b) => b.totalPnl - a.totalPnl)
                                            .map((g) => (
                                                <tr key={g.ticker} className="border-b border-border/50 hover:bg-muted/10 transition-colors group">
                                                    <td className="py-4 px-2">
                                                        <div className="font-black text-xl tracking-tighter">{g.ticker}</div>
                                                    </td>
                                                    <td className="py-4">
                                                        <div className="flex flex-col gap-1">
                                                            <div className="flex items-center gap-2">
                                                                <span className="text-[10px] uppercase font-bold text-blue-400/80">Stock</span>
                                                                <span className={cn("text-xs font-bold", getGainLossClass(g.sTotalPnl))}>{formatCurrency(g.sTotalPnl)}</span>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="text-[10px] uppercase font-bold text-purple-400/80">Options</span>
                                                                <span className={cn("text-xs font-bold", getGainLossClass(g.oTotalPnl))}>{formatCurrency(g.oTotalPnl)}</span>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className={cn("py-4 text-right font-bold", getGainLossClass(g.realizedPnl))}>
                                                        {formatCurrency(g.realizedPnl)}
                                                    </td>
                                                    <td className={cn("py-4 text-right font-bold", getGainLossClass(g.unrealizedPnl))}>
                                                        {formatCurrency(g.unrealizedPnl)}
                                                    </td>
                                                    <td className={cn("py-4 text-right font-black text-lg tracking-tighter", getGainLossClass(g.totalPnl))}>
                                                        {formatCurrency(g.totalPnl)}
                                                    </td>
                                                </tr>
                                            ));
                                    })()}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>
            )}

            <Card className="glass">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <History className="h-5 w-5 text-purple-400" />
                        Recent Unified Trades
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="space-y-2">
                        {trades.map((trade) => (
                            <div
                                key={trade.id}
                                className="flex items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors group cursor-pointer"
                                onClick={() => {
                                    setSelectedTrade(trade);
                                    setIsDetailModalOpen(true);
                                }}
                            >
                                <div className="flex items-center gap-4">
                                    <Badge variant={trade.action === 'buy' ? 'success' : 'destructive'} className="w-12 justify-center px-0 text-[10px]">
                                        {trade.action.toUpperCase()}
                                    </Badge>
                                    <div className="w-24">
                                        <div className="font-bold tracking-tight">{trade.ticker}</div>
                                        <div className="text-[10px] text-muted-foreground truncate max-w-[100px]">{trade.type}</div>
                                    </div>
                                    <div className="hidden md:block w-32">
                                        <div className="text-sm font-medium">
                                            {trade.quantity} @ {formatCurrency(trade.price_per_unit)}
                                        </div>
                                    </div>
                                    <div className="w-24 text-right">
                                        <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Total Trade</div>
                                        <div className="font-bold">{formatCurrency(trade.total_amount)}</div>
                                    </div>
                                    {trade.asset_status === 'open' && (
                                        <div className="w-24 text-right hidden lg:block">
                                            <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Net P&L</div>
                                            <div className={cn("font-bold text-sm", getGainLossClass(trade.pnl))}>
                                                {trade.pnl >= 0 ? '+' : ''}{formatCurrency(trade.pnl)}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="flex items-center gap-4">
                                    <div className="text-right text-xs text-muted-foreground w-20">
                                        {formatDate(trade.trade_date)}
                                    </div>
                                    <div className="w-8 flex justify-end">
                                        {trade.can_delete && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="opacity-0 group-hover:opacity-100 text-destructive h-8 w-8 p-0"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeleteTrade(trade.id);
                                                }}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>

            <Modal
                isOpen={isDetailModalOpen}
                onClose={() => setIsDetailModalOpen(false)}
                title="Trade Details"
                className="max-w-md"
            >
                {selectedTrade && (
                    <div className="space-y-6">
                        <div className="flex justify-between items-start">
                            <div>
                                <div className="text-2xl font-bold">{selectedTrade.ticker}</div>
                                <div className="text-sm text-muted-foreground">{selectedTrade.display_name}</div>
                            </div>
                            <Badge variant={selectedTrade.action === 'buy' ? 'success' : 'destructive'} className="text-sm px-3 py-1">
                                {selectedTrade.action.toUpperCase()}
                            </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Type / Date</div>
                                <div className="font-medium">{selectedTrade.type.toUpperCase()} • {formatDate(selectedTrade.trade_date)}</div>
                            </div>
                            <div className="space-y-1 text-right">
                                <div className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Status</div>
                                <div>
                                    {selectedTrade.is_grant ? (
                                        <Badge variant="outline" className="text-[10px] bg-purple-500/10 text-purple-400 border-purple-500/20">GRANT (NO CASH)</Badge>
                                    ) : (
                                        <Badge variant="outline" className="text-[10px] bg-blue-500/10 text-blue-400 border-blue-500/20">NORMAL</Badge>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="p-4 rounded-lg bg-muted/40 grid grid-cols-2 gap-y-4">
                            <div>
                                <div className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Quantity</div>
                                <div className="text-lg font-bold">{selectedTrade.quantity}</div>
                            </div>
                            <div className="text-right">
                                <div className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Price per Unit</div>
                                <div className="text-lg font-bold">{formatCurrency(selectedTrade.price_per_unit)}</div>
                            </div>
                            <div className="col-span-2 pt-2 border-t border-border/50 flex justify-between items-baseline">
                                <div className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Total Amount</div>
                                <div className="text-2xl font-black text-primary">{formatCurrency(selectedTrade.total_amount)}</div>
                            </div>
                        </div>

                        {selectedTrade.notes && (
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Notes</div>
                                <div className="text-sm p-3 rounded bg-muted/20 border border-border/50 italic">
                                    "{selectedTrade.notes}"
                                </div>
                            </div>
                        )}

                        <div className="pt-4 flex gap-3">
                            {!selectedTrade.can_delete && (
                                <div className="text-xs text-orange-500/80 bg-orange-500/5 p-3 rounded-md border border-orange-500/10 flex-1">
                                    This trade occurred on or before the last snapshot date and cannot be modified or deleted.
                                </div>
                            )}
                            {selectedTrade.can_delete && (
                                <Button
                                    variant="destructive"
                                    className="w-full"
                                    onClick={() => {
                                        setIsDetailModalOpen(false);
                                        handleDeleteTrade(selectedTrade.id);
                                    }}
                                >
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Delete Trade
                                </Button>
                            )}
                        </div>
                    </div>
                )}
            </Modal>

            <UnifiedTradeForm
                isOpen={showTradeForm}
                onClose={() => setShowTradeForm(false)}
                onSubmitStock={(data) => handleAddTrade(data)}
                onSubmitOption={(data) => handleAddTrade({ ...data, asset_type: 'option' })}
            />
        </div>
    );
}
