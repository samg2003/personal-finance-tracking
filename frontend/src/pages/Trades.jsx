import { useState, useEffect } from 'react';
import { Plus, Trash2, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { UnifiedTradeForm } from '@/components/UnifiedTradeForm';
import { getStockHoldings, getRecentTrades, addStockTrade, addOptionStrategy, deleteTrade } from '@/lib/api';
import { formatCurrency, formatPercent, formatDate, getGainLossClass } from '@/lib/utils';

export default function Trades() {
    const [holdings, setHoldings] = useState([]);
    const [trades, setTrades] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showTradeForm, setShowTradeForm] = useState(false);

    const fetchData = async () => {
        try {
            setLoading(true);
            // Load structure first (fast, DB only)
            const [holdingsData, tradesData] = await Promise.all([
                getStockHoldings(false), // No live prices
                getRecentTrades(50),
            ]);
            setHoldings(holdingsData);
            setTrades(tradesData);
            setLoading(false); // Unblock UI immediately

            // Fetch live prices in background
            const holdingsWithPrices = await getStockHoldings(true);
            setHoldings(holdingsWithPrices);
        } catch (err) {
            console.error('Failed to fetch trades:', err);
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleAddStockTrade = async (trade) => {
        await addStockTrade(trade);
        fetchData();
    };

    const handleAddOptionStrategy = async (strategy) => {
        await addOptionStrategy(strategy);
        fetchData();
    };

    const handleDeleteTrade = async (tradeId) => {
        if (confirm('Are you sure you want to delete this trade?')) {
            await deleteTrade(tradeId);
            fetchData();
        }
    };

    const totalValue = holdings.reduce((sum, h) => sum + (h.current_value || 0), 0);
    const totalGainLoss = holdings.reduce((sum, h) => sum + (h.gain_loss || 0), 0);

    if (loading) {
        return <div className="text-muted-foreground text-center py-8">Loading...</div>;
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Trades</h1>
                    <p className="text-muted-foreground mt-1">Add stocks or options trades</p>
                </div>
                <Button onClick={() => setShowTradeForm(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Trade
                </Button>
            </div>

            {/* Summary */}
            <div className="grid gap-4 md:grid-cols-3">
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Total Stock Value</div>
                        <div className="text-2xl font-bold">{formatCurrency(totalValue)}</div>
                    </CardContent>
                </Card>
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Total Gain/Loss</div>
                        <div className={`text-2xl font-bold ${getGainLossClass(totalGainLoss)}`}>
                            {formatCurrency(totalGainLoss)}
                        </div>
                    </CardContent>
                </Card>
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Positions</div>
                        <div className="text-2xl font-bold">{holdings.length}</div>
                    </CardContent>
                </Card>
            </div>

            {/* Holdings Table */}
            <Card className="glass">
                <CardHeader>
                    <CardTitle>Current Stock Holdings</CardTitle>
                </CardHeader>
                <CardContent>
                    {holdings.length > 0 ? (
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr className="border-b border-border text-left">
                                        <th className="pb-3 font-medium text-muted-foreground">Ticker</th>
                                        <th className="pb-3 font-medium text-muted-foreground">Shares</th>
                                        <th className="pb-3 font-medium text-muted-foreground">Avg Cost</th>
                                        <th className="pb-3 font-medium text-muted-foreground">Current Price</th>
                                        <th className="pb-3 font-medium text-muted-foreground">Value</th>
                                        <th className="pb-3 font-medium text-muted-foreground">Gain/Loss</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {holdings.map((holding) => (
                                        <tr key={holding.id} className="border-b border-border/50">
                                            <td className="py-3 font-semibold">{holding.ticker}</td>
                                            <td className="py-3">{holding.shares.toFixed(3)}</td>
                                            <td className="py-3">{formatCurrency(holding.avg_cost_basis)}</td>
                                            <td className="py-3">{formatCurrency(holding.current_price)}</td>
                                            <td className="py-3 font-medium">{formatCurrency(holding.current_value)}</td>
                                            <td className="py-3">
                                                <div className={`flex items-center gap-1 ${getGainLossClass(holding.gain_loss)}`}>
                                                    {holding.gain_loss > 0 ? (
                                                        <ArrowUpRight className="h-4 w-4" />
                                                    ) : holding.gain_loss < 0 ? (
                                                        <ArrowDownRight className="h-4 w-4" />
                                                    ) : null}
                                                    <span>{formatCurrency(holding.gain_loss)}</span>
                                                    <span className="text-sm">({formatPercent(holding.gain_loss_percent)})</span>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="text-center py-8 text-muted-foreground">
                            No stock holdings yet. Add your first trade to get started.
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Trade History */}
            <Card className="glass">
                <CardHeader>
                    <CardTitle>Recent Stock Trades</CardTitle>
                </CardHeader>
                <CardContent>
                    {trades.length > 0 ? (
                        <div className="space-y-2">
                            {trades.map((trade) => (
                                <div
                                    key={trade.id}
                                    className="flex items-center justify-between p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
                                >
                                    <div className="flex items-center gap-4">
                                        <Badge variant={trade.action === 'buy' ? 'success' : 'destructive'}>
                                            {trade.action.toUpperCase()}
                                        </Badge>
                                        <span className="font-medium">{trade.ticker}</span>
                                        <span className="text-muted-foreground">
                                            {trade.shares} shares @ {formatCurrency(trade.price_per_share)}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-4">
                                        <div className="text-right">
                                            <div className="font-medium">{formatCurrency(trade.total_amount)}</div>
                                            <div className="text-sm text-muted-foreground">{formatDate(trade.trade_date)}</div>
                                        </div>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => handleDeleteTrade(trade.id)}
                                            className="text-muted-foreground hover:text-destructive"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-8 text-muted-foreground">
                            No trades recorded yet.
                        </div>
                    )}
                </CardContent>
            </Card>

            <UnifiedTradeForm
                isOpen={showTradeForm}
                onClose={() => setShowTradeForm(false)}
                onSubmitStock={handleAddStockTrade}
                onSubmitOption={handleAddOptionStrategy}
            />
        </div>
    );
}
