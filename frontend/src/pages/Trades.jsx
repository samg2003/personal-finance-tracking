
import { useState, useEffect } from 'react';
import { Plus, Trash2, ArrowUpRight, ArrowDownRight, Briefcase, History } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { UnifiedTradeForm } from '@/components/UnifiedTradeForm';
import { getAssets, getRecentTrades, addUnifiedTrade } from '@/lib/api';
import { formatCurrency, formatPercent, formatDate, getGainLossClass } from '@/lib/utils';

export default function Trades() {
    const [assets, setAssets] = useState([]);
    const [trades, setTrades] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showTradeForm, setShowTradeForm] = useState(false);

    const fetchData = async () => {
        try {
            setLoading(true);
            const [assetsData, tradesData] = await Promise.all([
                getAssets(),
                getRecentTrades(50),
            ]);
            setAssets(assetsData);
            setTrades(tradesData);
        } catch (err) {
            console.error('Failed to fetch trades:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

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

    if (loading) {
        return <div className="text-muted-foreground text-center py-8">Loading...</div>;
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Unified Portfolio</h1>
                    <p className="text-muted-foreground mt-1">Manage all stocks and options in one place</p>
                </div>
                <Button onClick={() => setShowTradeForm(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    New Trade
                </Button>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Total Portfolio Value</div>
                        <div className="text-2xl font-bold">{formatCurrency(totalValue)}</div>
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

            <Card className="glass">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Briefcase className="h-5 w-5 text-blue-400" />
                        Current Open Positions
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="border-b border-border text-left">
                                    <th className="pb-3 font-medium text-muted-foreground">Asset</th>
                                    <th className="pb-3 font-medium text-muted-foreground">Type</th>
                                    <th className="pb-3 font-medium text-muted-foreground">Quantity</th>
                                    <th className="pb-3 font-medium text-muted-foreground">Avg Cost</th>
                                    <th className="pb-3 font-medium text-muted-foreground">Current Price</th>
                                    <th className="pb-3 font-medium text-muted-foreground text-right">Value</th>
                                </tr>
                            </thead>
                            <tbody>
                                {assets.map((asset) => (
                                    <tr key={asset.id} className="border-b border-border/50 hover:bg-muted/20 transition-colors">
                                        <td className="py-3">
                                            <div className="font-semibold">{asset.ticker}</div>
                                            <div className="text-xs text-muted-foreground">{asset.display_name}</div>
                                        </td>
                                        <td className="py-3">
                                            <Badge variant="outline" className="capitalize">{asset.type}</Badge>
                                        </td>
                                        <td className="py-3">{asset.quantity}</td>
                                        <td className="py-3">{formatCurrency(asset.avg_cost_basis)}</td>
                                        <td className="py-3">{formatCurrency(asset.current_price)}</td>
                                        <td className="py-3 font-bold text-right">{formatCurrency(asset.current_value)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>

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
                            <div key={trade.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors group">
                                <div className="flex items-center gap-4">
                                    <Badge variant={trade.action === 'buy' ? 'success' : 'destructive'}>
                                        {trade.action.toUpperCase()}
                                    </Badge>
                                    <div>
                                        <div className="font-medium">{trade.ticker} <span className="text-xs font-normal text-muted-foreground">({trade.type})</span></div>
                                        <div className="text-xs text-muted-foreground">{trade.display_name}</div>
                                    </div>
                                    <div className="text-sm text-muted-foreground">
                                        {trade.quantity} @ {formatCurrency(trade.price_per_unit)}
                                    </div>
                                </div>
                                <div className="flex items-center gap-4">
                                    <div className="text-right">
                                        <div className="font-medium">{formatCurrency(trade.total_amount)}</div>
                                        <div className="text-xs text-muted-foreground">{formatDate(trade.trade_date)}</div>
                                    </div>
                                    {trade.can_delete && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="opacity-0 group-hover:opacity-100 text-destructive hover:bg-destructive/10 transition-all"
                                            onClick={() => handleDeleteTrade(trade.id)}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>

            <UnifiedTradeForm
                isOpen={showTradeForm}
                onClose={() => setShowTradeForm(false)}
                onSubmitStock={(data) => handleAddTrade({ ...data, asset_type: 'stock' })}
                onSubmitOption={(data) => handleAddTrade({ ...data, asset_type: 'option' })}
            />
        </div>
    );
}
