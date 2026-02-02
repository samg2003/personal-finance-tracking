
import { useState, useEffect } from 'react';
import { getExposureByTicker } from '@/lib/api';
import { formatCurrency, formatPercent, getGainLossClass, cn, formatDate } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend, BarChart, Bar, XAxis, YAxis } from 'recharts';
import { PieChart as PieIcon, Layers, TrendingUp, Briefcase, Calculator, ChevronDown, ChevronUp } from 'lucide-react';

const COLORS = [
    '#3b82f6', '#8b5cf6', '#eab308', '#22c55e', '#ef4444',
    '#ec4899', '#06b6d4', '#f97316', '#64748b', '#a855f7'
];

export default function Allocations() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('aggregate'); // 'aggregate', 'stocks', 'options'
    const [expandedTickers, setExpandedTickers] = useState({});

    const toggleTicker = (ticker) => {
        setExpandedTickers(prev => ({ ...prev, [ticker]: !prev[ticker] }));
    };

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

    // --- DATA PREPARATION ---
    const invested_total = stocks_total + options_total;
    const stocksOnly = exposures.filter(e => e.stock_value > 0).sort((a, b) => b.stock_value - a.stock_value);
    const optionsOnly = exposures.filter(e => e.options_value > 0).sort((a, b) => b.options_value - a.options_value);

    // 1. High-level Asset Class Breakdown (Global Nav)
    const assetClassData = [
        { name: 'Stocks', value: stocks_total, fill: '#3b82f6', percent: portfolio_total > 0 ? (stocks_total / portfolio_total * 100) : 0 },
        { name: 'Options', value: options_total, fill: '#8b5cf6', percent: portfolio_total > 0 ? (options_total / portfolio_total * 100) : 0 },
        { name: 'Cash', value: cash_balance, fill: '#64748b', percent: cash_percentage }
    ].filter(d => d.value > 0);

    // Helper for relative company concentration
    const getCompanyData = (items, totalValue, maxItems = 7) => {
        const sorted = [...items].sort((a, b) => (b.total_value || b.stock_value || b.options_value) - (a.total_value || a.stock_value || a.options_value));
        const top = sorted.slice(0, maxItems);
        const others = sorted.slice(maxItems).reduce((acc, e) => acc + (e.total_value || e.stock_value || e.options_value), 0);

        const data = top.map((e, idx) => {
            const val = e.total_value || e.stock_value || e.options_value;
            return {
                name: e.ticker,
                value: val,
                fill: COLORS[idx % COLORS.length],
                percent: totalValue > 0 ? (val / totalValue * 100) : 0
            };
        });

        if (others > 0) {
            data.push({
                name: 'Others',
                value: others,
                fill: '#94a3b8',
                percent: totalValue > 0 ? (others / totalValue * 100) : 0
            });
        }
        return data;
    };

    // 2. Aggregate Company Concentration (Relative to Invested Total)
    const aggregateCompanyData = getCompanyData(exposures, invested_total);

    // 3. Stocks Specific Concentration (Relative to Stocks Total)
    const stocksConcentrationData = getCompanyData(stocksOnly.map(s => ({ ...s, total_value: s.stock_value })), stocks_total);

    // 4. Options Specific Concentration (Relative to Options Total)
    const optionsConcentrationData = getCompanyData(optionsOnly.map(o => ({ ...o, total_value: o.options_value })), options_total);

    // --- REUSABLE CHART SECTION ---
    const VisualDashboard = ({ primaryData, secondaryData, secondaryTitle }) => (
        <div className="grid gap-6 md:grid-cols-2">
            <Card className="glass">
                <CardHeader className="pb-0 border-b border-white/5 bg-white/5">
                    <CardTitle className="text-sm font-bold flex items-center py-2 px-1">
                        <PieIcon className="h-4 w-4 mr-2 text-indigo-400" />
                        Asset Class Analysis
                    </CardTitle>
                </CardHeader>
                <CardContent className="h-[340px] relative pt-4">
                    {primaryData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={primaryData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={75}
                                    outerRadius={105}
                                    paddingAngle={4}
                                    dataKey="value"
                                    animationDuration={1500}
                                >
                                    {primaryData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.fill} stroke="rgba(255,255,255,0.05)" strokeWidth={2} />
                                    ))}
                                </Pie>
                                <RechartsTooltip
                                    formatter={(value, name, props) => [
                                        formatCurrency(value),
                                        `${name} (${props.payload.percent.toFixed(1)}%)`
                                    ]}
                                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '12px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.5)' }}
                                />
                                <Legend
                                    verticalAlign="bottom"
                                    height={48}
                                    iconType="circle"
                                    formatter={(value, entry) => (
                                        <span className="text-[10px] font-black uppercase text-muted-foreground mr-2">
                                            {value} <span className="text-primary/70">{entry.payload.percent.toFixed(1)}%</span>
                                        </span>
                                    )}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
                            <Briefcase className="h-8 w-8 opacity-20" />
                            <p className="italic text-sm">No data available</p>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card className="glass overflow-hidden">
                <CardHeader className="pb-0 border-b border-white/5 bg-white/5">
                    <CardTitle className="text-sm font-bold flex items-center py-2 px-1">
                        <Calculator className="h-4 w-4 mr-2 text-purple-400" />
                        {secondaryTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent className="h-[340px] relative pt-4">
                    {secondaryData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={secondaryData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={75}
                                    outerRadius={105}
                                    paddingAngle={4}
                                    dataKey="value"
                                    animationDuration={1500}
                                >
                                    {secondaryData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.fill} stroke="rgba(255,255,255,0.05)" strokeWidth={2} />
                                    ))}
                                </Pie>
                                <RechartsTooltip
                                    formatter={(value, name, props) => [
                                        formatCurrency(value),
                                        `${name} (${props.payload.percent.toFixed(1)}%)`
                                    ]}
                                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '12px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.5)' }}
                                />
                                <Legend
                                    verticalAlign="bottom"
                                    height={48}
                                    iconType="circle"
                                    formatter={(value, entry) => (
                                        <span className="text-[10px] font-black uppercase text-muted-foreground mr-2">
                                            {value} <span className="text-primary/70">{entry.payload.percent.toFixed(1)}%</span>
                                        </span>
                                    )}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
                            <Calculator className="h-8 w-8 opacity-20" />
                            <p className="italic text-sm">No active positions</p>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );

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
                    {/* Portfolio Pulse Indicators */}
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                        <Card className="glass relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                <Briefcase className="h-12 w-12" />
                            </div>
                            <CardContent className="pt-6">
                                <div className="text-[10px] text-muted-foreground uppercase tracking-widest font-black mb-1">Total Net Worth</div>
                                <div className="text-3xl font-black tracking-tight">{formatCurrency(portfolio_total)}</div>
                                <div className="flex items-center gap-1.5 mt-2">
                                    <div className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    <span className="text-[10px] text-muted-foreground font-bold uppercase">Real-time valuation</span>
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="glass relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                <TrendingUp className="h-12 w-12" />
                            </div>
                            <CardContent className="pt-6">
                                <div className="text-[10px] text-muted-foreground uppercase tracking-widest font-black mb-1">Unrealized P&L</div>
                                <div className={cn("text-3xl font-black tracking-tight", getGainLossClass(data.total_pnl))}>
                                    {data.total_pnl >= 0 ? '+' : ''}{formatCurrency(data.total_pnl)}
                                </div>
                                <div className={cn("text-xs font-black flex items-center gap-1 mt-1", getGainLossClass(data.total_pnl))}>
                                    {data.total_pnl >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingUp className="h-3 w-3 rotate-180" />}
                                    {(data.total_pnl_percent || 0).toFixed(2)}% Over Cost
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="glass relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                <Layers className="h-12 w-12" />
                            </div>
                            <CardContent className="pt-6">
                                <div className="text-[10px] text-muted-foreground uppercase tracking-widest font-black mb-1">Active Exposure</div>
                                <div className="text-3xl font-black tracking-tight">{formatCurrency(stocks_total + options_total)}</div>
                                <div className="text-[10px] text-muted-foreground mt-1 font-bold">
                                    {exposures.length} TICKERS • {exposures.reduce((acc, e) => acc + (e.strategies?.length || 0), 0)} STRATEGIES
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="glass relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                                <PieIcon className="h-12 w-12" />
                            </div>
                            <CardContent className="pt-6">
                                <div className="text-[10px] text-muted-foreground uppercase tracking-widest font-black mb-1">Cash Allocation</div>
                                <div className="text-3xl font-black tracking-tight">{formatCurrency(cash_balance)}</div>
                                <div className="mt-2 h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-slate-500 rounded-full transition-all duration-1000"
                                        style={{ width: `${Math.min(cash_percentage, 100)}%` }}
                                    />
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    <VisualDashboard
                        primaryData={assetClassData}
                        secondaryData={aggregateCompanyData}
                        secondaryTitle="Invested Concentration"
                    />

                    {/* Performance Table */}
                    <Card className="glass border-t border-white/5">
                        <CardHeader className="py-4">
                            <CardTitle className="text-sm font-bold flex items-center justify-between">
                                <span>Ticker Breakdown & Performance</span>
                                <Badge variant="secondary" className="font-bold text-[10px] tracking-tight">TOP {Math.min(exposures.length, 10)} HOLDINGS</Badge>
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-1">
                            <div className="space-y-1">
                                {exposures.slice(0, 10).map((e, idx) => (
                                    <div key={idx} className="flex items-center justify-between p-4 rounded-lg hover:bg-white/5 transition-all group border border-transparent hover:border-white/5">
                                        <div className="flex items-center gap-4">
                                            <div className="text-xl font-black text-muted-foreground/30 font-mono w-6">{(idx + 1).toString().padStart(2, '0')}</div>
                                            <div>
                                                <div className="font-black text-lg leading-tight tracking-tighter">{e.ticker}</div>
                                                <div className="flex items-center gap-2 mt-0.5">
                                                    <div className="h-1 w-24 bg-slate-800 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-indigo-500 rounded-full"
                                                            style={{ width: `${Math.min(e.percentage * 2, 100)}%` }}
                                                        />
                                                    </div>
                                                    <span className="text-[10px] text-muted-foreground font-black uppercase">{e.percentage.toFixed(1)}% Weight</span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="text-right flex items-center gap-8">
                                            <div className="hidden md:block">
                                                <div className="text-[10px] text-muted-foreground uppercase font-black tracking-widest text-right">Allocation</div>
                                                <div className="font-bold text-sm">{formatCurrency(e.total_value)}</div>
                                            </div>
                                            <div className="w-24">
                                                <div className="text-[10px] text-muted-foreground uppercase font-black tracking-widest text-right">Net P&L</div>
                                                <div className={cn("font-black text-sm", getGainLossClass(e.pnl))}>
                                                    {e.pnl >= 0 ? '+' : ''}{formatCurrency(e.pnl)}
                                                </div>
                                                <div className={cn("text-[10px] font-black uppercase text-right", getGainLossClass(e.pnl))}>
                                                    {e.pnl >= 0 ? '▲' : '▼'} {(e.pnl_percent || 0).toFixed(1)}%
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {activeTab === 'stocks' && (
                <div className="space-y-6 animate-in slide-in-from-left-4 duration-500">
                    <VisualDashboard
                        primaryData={assetClassData}
                        secondaryData={stocksConcentrationData}
                        secondaryTitle="Equity Concentration"
                    />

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
                                                            <span>Total Cost:</span>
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
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
                    <VisualDashboard
                        primaryData={assetClassData}
                        secondaryData={optionsConcentrationData}
                        secondaryTitle="Options Concentration"
                    />

                    {/* Options Table Header (Dashed for layout) */}
                    <div className="hidden lg:grid grid-cols-12 gap-4 px-6 py-2 text-[10px] uppercase font-black tracking-widest text-muted-foreground/60">
                        <div className="col-span-3">Company / Ticker</div>
                        <div className="col-span-2 text-right">Option Value</div>
                        <div className="col-span-2 text-right">Total Cost</div>
                        <div className="col-span-2 text-right">Aggregate P&L</div>
                        <div className="col-span-2 text-right">Portfolio Share</div>
                        <div className="col-span-1"></div>
                    </div>

                    {optionsOnly.map((item) => {
                        const isExpanded = expandedTickers[item.ticker];
                        const optVal = parseFloat(item.options_value) || 0;
                        const optCost = parseFloat(item.options_cost) || 0;
                        const optPnl = optVal - optCost;
                        const optPnlPct = optCost > 0 ? (optPnl / optCost * 100) : 0;
                        const portfolioPct = portfolio_total > 0 ? (optVal / portfolio_total * 100) : 0;

                        return (
                            <Card key={item.ticker} className={cn(
                                "glass overflow-hidden transition-all duration-300 border-l-4",
                                isExpanded ? "border-l-purple-500 ring-1 ring-purple-500/20" : "border-l-purple-500/40"
                            )}>
                                <div
                                    className="grid grid-cols-12 gap-4 p-5 lg:p-6 items-center cursor-pointer hover:bg-white/5 transition-colors"
                                    onClick={() => toggleTicker(item.ticker)}
                                >
                                    {/* Ticker Info */}
                                    <div className="col-span-6 lg:col-span-3">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center font-black text-purple-400 border border-purple-500/20">
                                                {item.ticker[0]}
                                            </div>
                                            <div>
                                                <div className="text-xl font-black tracking-tighter">{item.ticker}</div>
                                                <div className="text-[10px] text-muted-foreground font-bold uppercase">
                                                    {item.strategies?.length || 0} Open Strategies
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Option Value */}
                                    <div className="hidden lg:block lg:col-span-2 text-right">
                                        <div className="font-black text-lg">{formatCurrency(optVal)}</div>
                                        <div className="text-[10px] text-muted-foreground uppercase font-bold">Market Extent</div>
                                    </div>

                                    {/* Total Cost */}
                                    <div className="hidden lg:block lg:col-span-2 text-right">
                                        <div className="font-bold text-base text-foreground/80">{formatCurrency(optCost)}</div>
                                        <div className="text-[10px] text-muted-foreground uppercase font-bold">Total Basis</div>
                                    </div>

                                    {/* P&L */}
                                    <div className="col-span-4 lg:col-span-2 text-right">
                                        <div className={cn("font-black text-lg", getGainLossClass(optPnl))}>
                                            {optPnl >= 0 ? '+' : ''}{formatCurrency(optPnl)}
                                        </div>
                                        <div className={cn("text-[10px] font-black uppercase", getGainLossClass(optPnl))}>
                                            {optPnl >= 0 ? '▲' : '▼'} {Math.abs(optPnlPct).toFixed(1)}%
                                        </div>
                                    </div>

                                    {/* Portfolio % */}
                                    <div className="hidden lg:block lg:col-span-2 text-right">
                                        <div className="inline-flex items-center px-2 py-1 rounded bg-purple-500/10 text-purple-400 font-black text-xs border border-purple-500/20">
                                            {portfolioPct.toFixed(2)}%
                                        </div>
                                    </div>

                                    {/* Toggle Icon */}
                                    <div className="col-span-2 lg:col-span-1 flex justify-end">
                                        {isExpanded ? <ChevronUp className="text-muted-foreground" /> : <ChevronDown className="text-muted-foreground" />}
                                    </div>

                                    {/* Mobile Metrics (Visible only on mobile) */}
                                    <div className="col-span-12 lg:hidden mt-2 pt-2 border-t border-white/5 flex justify-between items-center text-[10px] text-muted-foreground font-bold uppercase">
                                        <span>Value: {formatCurrency(optVal)}</span>
                                        <span>Cost: {formatCurrency(optCost)}</span>
                                        <span>Weight: {portfolioPct.toFixed(2)}%</span>
                                    </div>
                                </div>

                                {isExpanded && (
                                    <CardContent className="pt-0 pb-6 px-6 animate-in slide-in-from-top-2 duration-300">
                                        <div className="space-y-3 pt-4 border-t border-white/5">
                                            <div className="text-[10px] font-black text-muted-foreground/50 uppercase tracking-[0.2em] mb-4">Individual Strategies</div>
                                            {item.strategies.map((strat, i) => {
                                                const stratVal = parseFloat(strat.value) || 0;
                                                const stratPnl = parseFloat(strat.pnl) || 0;
                                                const stratCost = parseFloat(strat.cost) || 0;
                                                const stratPercent = portfolio_total > 0 ? (stratVal / portfolio_total * 100) : 0;

                                                return (
                                                    <div key={i} className="flex flex-col md:flex-row md:items-center justify-between p-4 rounded-xl bg-muted/20 border border-white/5 hover:border-purple-500/30 transition-all group">
                                                        <div className="space-y-1 mb-3 md:mb-0">
                                                            <div className="font-black text-foreground tracking-tight flex items-center gap-2">
                                                                {strat.display_name}
                                                                <Badge variant="outline" className="text-[9px] uppercase font-black bg-purple-500/5 text-purple-400 border-purple-500/20">
                                                                    {strat.type ? strat.type.replace('_', ' ') : 'OPTION'}
                                                                </Badge>
                                                            </div>
                                                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-bold uppercase">
                                                                <span className="text-purple-400/80">Contracts: x{strat.quantity}</span>
                                                                {strat.expiration && (
                                                                    <>
                                                                        <span className="opacity-30">•</span>
                                                                        <span>Exp: {formatDate(strat.expiration)}</span>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-2 md:flex gap-4 lg:gap-8 text-right">
                                                            <div>
                                                                <div className="text-[9px] uppercase text-muted-foreground font-black tracking-widest">Strategy P&L</div>
                                                                <div className={cn("font-black text-sm", getGainLossClass(stratPnl))}>
                                                                    {stratPnl >= 0 ? '+' : ''}{formatCurrency(stratPnl)}
                                                                </div>
                                                            </div>
                                                            <div>
                                                                <div className="text-[9px] uppercase text-muted-foreground font-black tracking-widest">Market Value</div>
                                                                <div className="font-black text-sm">{formatCurrency(stratVal)}</div>
                                                                <div className="text-[10px] text-muted-foreground/60 font-bold"> {stratPercent.toFixed(2)}% Weight</div>
                                                            </div>
                                                            <div className="hidden lg:block w-24">
                                                                <div className="text-[9px] uppercase text-muted-foreground font-black tracking-widest">Entry Basis</div>
                                                                <div className="font-bold text-sm text-foreground/70">{formatCurrency(stratCost)}</div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </CardContent>
                                )}
                            </Card>
                        );
                    })}

                    {optionsOnly.length === 0 && (
                        <Card className="glass border-dashed">
                            <CardContent className="flex flex-col items-center justify-center py-16 gap-3">
                                <Calculator className="h-12 w-12 text-muted-foreground/20" />
                                <div className="text-muted-foreground font-bold uppercase tracking-widest text-xs italic">No active option positions in portfolio</div>
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}
        </div>
    );
}
