
import { useState, useEffect } from 'react';
import { getExposureByTicker } from '@/lib/api';
import { formatCurrency, formatPercent, getGainLossClass, cn, formatDate } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend, BarChart, Bar, XAxis, YAxis } from 'recharts';
import { PieChart as PieIcon, Layers, TrendingUp, Briefcase, Calculator } from 'lucide-react';

const COLORS = [
    '#3b82f6', '#8b5cf6', '#eab308', '#22c55e', '#ef4444',
    '#ec4899', '#06b6d4', '#f97316', '#64748b', '#a855f7'
];

export default function Allocations() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('aggregate'); // 'aggregate', 'stocks', 'options'

    useEffect(() => {
        getExposureByTicker()
            .then(res => setData(res))
            .finally(() => setLoading(false));
    }, []);

    if (loading || !data) {
        return <div className="flex justify-center p-12 text-muted-foreground">Loading allocations...</div>;
    }

    // Safeguard values
    const portfolio_total = parseFloat(data.portfolio_total) || 0;
    const cash_balance = parseFloat(data.cash_balance) || 0;
    const stocks_total = parseFloat(data.stocks_total) || 0;
    const options_total = parseFloat(data.options_total) || 0;
    const cash_percentage = portfolio_total > 0 ? (cash_balance / portfolio_total * 100) : 0;
    const exposures = data.exposures || [];

    // Prepare Aggregate data
    const compositeData = [
        { name: 'Stocks', value: stocks_total, fill: '#3b82f6', percent: portfolio_total > 0 ? (stocks_total / portfolio_total * 100) : 0 },
        { name: 'Options', value: options_total, fill: '#a855f7', percent: portfolio_total > 0 ? (options_total / portfolio_total * 100) : 0 },
        { name: 'Cash', value: cash_balance, fill: '#64748b', percent: cash_percentage }
    ].filter(d => d.value > 0);

    const stocksOnly = exposures.filter(e => e.stock_value > 0).sort((a, b) => b.stock_value - a.stock_value);
    const optionsOnly = exposures.filter(e => e.options_value > 0).sort((a, b) => b.options_value - a.options_value);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Portfolio Allocation</h1>
                    <p className="text-muted-foreground mt-1">Unified view of capital distribution and performance</p>
                </div>
            </div>

            {/* Tab Selector */}
            <div className="flex gap-1 p-1 bg-muted/50 rounded-lg w-fit">
                {[
                    { id: 'aggregate', label: 'Aggregate', icon: Layers },
                    { id: 'stocks', label: 'Stocks', icon: Briefcase },
                    { id: 'options', label: 'Options', icon: TrendingUp },
                ].map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                            "flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all",
                            activeTab === tab.id
                                ? "bg-primary text-primary-foreground shadow-lg"
                                : "text-muted-foreground hover:text-foreground hover:bg-muted"
                        )}
                    >
                        <tab.icon className="h-4 w-4" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {activeTab === 'aggregate' && (
                <div className="space-y-6 animate-in fade-in duration-500">
                    <div className="grid gap-6 md:grid-cols-2">
                        {/* Composite Chart */}
                        <Card className="glass overflow-hidden border-t-4 border-t-primary/50">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <PieIcon className="h-5 w-5 text-primary" />
                                    Total Composition
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="h-[300px] relative">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={compositeData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={70}
                                            outerRadius={100}
                                            paddingAngle={8}
                                            dataKey="value"
                                        >
                                            {compositeData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.fill} stroke="none" />
                                            ))}
                                        </Pie>
                                        <RechartsTooltip
                                            formatter={(value) => formatCurrency(value)}
                                            contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff' }}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                                    <div className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Total Value</div>
                                    <div className="text-2xl font-bold">{formatCurrency(portfolio_total)}</div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Top Holdings Bar Chart */}
                        <Card className="glass border-t-4 border-t-purple-500/50">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Calculator className="h-5 w-5 text-purple-400" />
                                    Capital by Ticker
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="h-[300px]">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart
                                        data={exposures.slice(0, 6)}
                                        layout="vertical"
                                        margin={{ top: 5, right: 30, left: 40, bottom: 5 }}
                                    >
                                        <XAxis type="number" hide />
                                        <YAxis dataKey="ticker" type="category" width={50} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                                        <RechartsTooltip
                                            formatter={(value) => formatCurrency(value)}
                                            contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px' }}
                                        />
                                        <Bar dataKey="total_value" fill="#8b5cf6" radius={[0, 4, 4, 0]} barSize={24} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Summary Cards */}
                    <div className="grid gap-4 md:grid-cols-4">
                        {compositeData.map((item, i) => (
                            <Card key={i} className="glass">
                                <CardContent className="pt-6">
                                    <div className="flex justify-between items-start">
                                        <div className="text-sm text-muted-foreground">{item.name}</div>
                                        <Badge variant="outline" className="text-[10px]">{item.percent.toFixed(1)}%</Badge>
                                    </div>
                                    <div className="text-xl font-bold mt-1 text-foreground/90">{formatCurrency(item.value)}</div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </div>
            )}

            {activeTab === 'stocks' && (
                <div className="space-y-4 animate-in slide-in-from-left-4 duration-500">
                    <Card className="glass border-l-4 border-l-blue-500">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-blue-400 flex items-center justify-between">
                                <span>Equity Holdings</span>
                                <span className="text-sm font-normal text-muted-foreground">Total: {formatCurrency(stocks_total)}</span>
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="overflow-x-auto">
                                <table className="w-full">
                                    <thead>
                                        <tr className="border-b border-border/50 text-left text-xs uppercase text-muted-foreground tracking-wider">
                                            <th className="pb-3 px-2 font-semibold">Ticker</th>
                                            <th className="pb-3 px-2 font-semibold text-right">Shares</th>
                                            <th className="pb-3 px-2 font-semibold text-right">Capital Value</th>
                                            <th className="pb-3 px-2 font-semibold text-right">P&L</th>
                                            <th className="pb-3 px-2 font-semibold text-right">% of Total Portfolio</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/30">
                                        {stocksOnly.map((item) => {
                                            const stockVal = parseFloat(item.stock_value) || 0;
                                            const stockCost = parseFloat(item.stock_cost) || 0;
                                            const stockPnl = stockVal - stockCost;
                                            const stockPnlPct = stockCost > 0 ? (stockPnl / stockCost * 100) : 0;
                                            const portfolioPct = portfolio_total > 0 ? (stockVal / portfolio_total * 100) : 0;

                                            // Handle potential missing data gracefully
                                            if (!item.ticker) return null;

                                            return (
                                                <tr key={item.ticker} className="hover:bg-muted/20 transition-colors group">
                                                    <td className="py-4 px-2 font-bold text-lg">{item.ticker}</td>
                                                    <td className="py-4 px-2 text-right font-medium text-muted-foreground">
                                                        {(item.stock_shares || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })}
                                                    </td>
                                                    <td className="py-4 px-2 text-right">
                                                        <div className="font-bold">{formatCurrency(stockVal)}</div>
                                                        <div className="text-[10px] text-muted-foreground flex justify-end gap-1">
                                                            <span>Cost:</span>
                                                            <span>{formatCurrency(stockCost)}</span>
                                                        </div>
                                                    </td>
                                                    <td className="py-4 px-2 text-right">
                                                        <div className={cn("font-bold", getGainLossClass(stockPnl))}>
                                                            {stockPnl >= 0 ? '+' : ''}{formatCurrency(stockPnl)}
                                                        </div>
                                                        <div className={cn("text-[10px] font-medium", getGainLossClass(stockPnl))}>
                                                            {stockPnlPct >= 0 ? '▲' : '▼'} {Math.abs(stockPnlPct).toFixed(2)}%
                                                        </div>
                                                    </td>
                                                    <td className="py-4 px-2 text-right">
                                                        <div className="inline-flex items-center px-2 py-1 rounded bg-secondary text-secondary-foreground text-xs font-bold">
                                                            {portfolioPct.toFixed(2)}%
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {activeTab === 'options' && (
                <div className="space-y-4 animate-in slide-in-from-right-4 duration-500">
                    {optionsOnly.map((item) => (
                        <Card key={item.ticker} className="glass overflow-hidden border-l-4 border-l-purple-500">
                            <CardHeader className="py-3 bg-muted/20">
                                <CardTitle className="flex items-center justify-between text-base">
                                    <div className="flex items-center gap-3">
                                        <span className="text-xl font-bold">{item.ticker}</span>
                                        <Badge variant="outline" className="text-purple-400 border-purple-400/30 bg-purple-400/5">
                                            {(portfolio_total > 0 ? (item.options_value / portfolio_total * 100) : 0).toFixed(2)}% of Portfolio
                                        </Badge>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Net Option Value</div>
                                        <div className="text-lg font-bold">{formatCurrency(item.options_value)}</div>
                                    </div>
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="pt-4">
                                <div className="space-y-3">
                                    {item.strategies.map((strat, i) => {
                                        const stratVal = parseFloat(strat.value) || 0;
                                        const stratPnl = parseFloat(strat.pnl) || 0;
                                        const stratPercent = portfolio_total > 0 ? (stratVal / portfolio_total * 100) : 0;

                                        return (
                                            <div key={i} className="flex items-center justify-between p-4 rounded-lg bg-card/40 border border-border/40 hover:border-purple-500/30 transition-all">
                                                <div className="space-y-1">
                                                    <div className="font-bold text-foreground/90">{strat.display_name}</div>
                                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                        <Badge variant="secondary" className="text-[10px]">{strat.type ? strat.type.replace('_', ' ') : 'OPTION'}</Badge>
                                                        <span>x{strat.quantity}</span>
                                                        {strat.expiration && <span>• Exp: {formatDate(strat.expiration)}</span>}
                                                    </div>
                                                </div>
                                                <div className="flex gap-8 text-right">
                                                    <div className="space-y-1">
                                                        <div className="text-[10px] uppercase text-muted-foreground font-bold">Portfolio Share</div>
                                                        <div className="font-mono text-sm">{stratPercent.toFixed(2)}%</div>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <div className="text-[10px] uppercase text-muted-foreground font-bold">PnL</div>
                                                        <div className={cn("font-bold text-sm", getGainLossClass(stratPnl))}>
                                                            {stratPnl >= 0 ? '+' : ''}{formatCurrency(stratPnl)}
                                                        </div>
                                                    </div>
                                                    <div className="w-24 space-y-1">
                                                        <div className="text-[10px] uppercase text-muted-foreground font-bold">Current Value</div>
                                                        <div className="font-bold text-base">{formatCurrency(stratVal)}</div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                    {optionsOnly.length === 0 && (
                        <div className="text-center py-12 text-muted-foreground bg-muted/20 rounded-xl border border-dashed border-border">
                            No open option positions found
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
