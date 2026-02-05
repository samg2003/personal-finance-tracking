import { useState, useEffect } from 'react';
import {
    TrendingUp,
    TrendingDown,
    PieChart,
    DollarSign,
    AlertTriangle,
    Plus,
    BarChart3,
    Calendar
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ExpiryAlerts } from '@/components/ExpiryAlerts';
import { UnifiedTradeForm } from '@/components/UnifiedTradeForm';
import {
    getDashboardSummary,
    getExpiringAlerts,
    getBenchmarkComparison,
    addStockTrade,
    addOptionStrategy,
    getMonthlyCashflow
} from '@/lib/api';
import { formatCurrency, formatPercent, formatDate, getGainLossClass, cn } from '@/lib/utils';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    Legend,
    PieChart as RechartsPie,
    Pie,
    Cell,
    LineChart,
    Line,
    ReferenceLine
} from 'recharts';

const CHART_COLORS = {
    stocks: '#3b82f6',
    options: '#a855f7',
    bonds: '#22c55e',
    portfolio: '#3b82f6',
    sp500: '#f59e0b',
};

export default function Dashboard() {
    const [summary, setSummary] = useState(null);
    const [alerts, setAlerts] = useState([]);
    const [benchmark, setBenchmark] = useState(null);
    const [cashflowData, setCashflowData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [showTradeForm, setShowTradeForm] = useState(false);

    const fetchData = async () => {
        try {
            setLoading(true);
            const [summaryData, alertsData, benchmarkData, cashflowRes] = await Promise.all([
                getDashboardSummary(),
                getExpiringAlerts(),
                getBenchmarkComparison(),
                getMonthlyCashflow()
            ]);
            setSummary(summaryData);
            setAlerts(alertsData);
            setBenchmark(benchmarkData);
            setCashflowData(cashflowRes.cashflows || []);
        } catch (err) {
            setError(err.message);
        } finally {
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

    if (loading) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <div className="text-muted-foreground">Loading dashboard...</div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <div className="text-center">
                    <AlertTriangle className="h-12 w-12 mx-auto text-destructive mb-4" />
                    <p className="text-lg font-medium">Failed to load dashboard</p>
                    <p className="text-muted-foreground">{error}</p>
                    <Button onClick={fetchData} className="mt-4">Retry</Button>
                </div>
            </div>
        );
    }

    const allocationData = summary ? [
        { name: 'Stocks', value: summary.stocks_value, color: CHART_COLORS.stocks },
        { name: 'Options', value: summary.options_value, color: CHART_COLORS.options },
        { name: 'Cash & SPAXX', value: summary.cash_balance, color: CHART_COLORS.bonds },
    ].filter(d => d.value > 0) : [];

    const performanceData = benchmark?.data_points?.map(dp => ({
        month: new Date(dp.month).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        portfolio: dp.portfolio_value,
        sp500: dp.sp500_hypothetical_value,
    })) || [];

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold gradient-text">Portfolio Dashboard</h1>
                    <p className="text-muted-foreground mt-1">Track your investments and performance</p>
                </div>
                <div className="flex gap-3">
                    <Button onClick={() => setShowTradeForm(true)}>
                        <Plus className="h-4 w-4 mr-2" />
                        Add Trade
                    </Button>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Card className={cn(
                    "glass border-l-4",
                    (summary?.total_value || 0) > (summary?.invested_capital || 0)
                        ? "border-l-emerald-500"
                        : "border-l-orange-500"
                )}>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Portfolio Value</CardTitle>
                        <DollarSign className="h-4 w-4 text-primary" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{formatCurrency(summary?.total_value || 0)}</div>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="text-xs text-muted-foreground">
                                Invested: {formatCurrency(summary?.invested_capital || 0)}
                            </span>
                            {summary?.total_value && summary?.invested_capital && (
                                <Badge variant={summary.total_value > summary.invested_capital ? "success" : "warning"} className="text-[10px] px-1 py-0 h-4">
                                    {summary.total_value > summary.invested_capital ? '+' : ''}
                                    {formatCurrency(summary.total_value - summary.invested_capital)}
                                </Badge>
                            )}
                        </div>
                    </CardContent>
                </Card>

                <Card className="glass">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Stocks</CardTitle>
                        <BarChart3 className="h-4 w-4 text-blue-400" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{formatCurrency(summary?.stocks_value || 0)}</div>
                        <p className="text-xs text-muted-foreground">{summary?.stocks_allocation?.toFixed(1)}% of portfolio</p>
                    </CardContent>
                </Card>

                <Card className="glass">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Options</CardTitle>
                        <TrendingUp className="h-4 w-4 text-purple-400" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{formatCurrency(summary?.options_value || 0)}</div>
                        <p className="text-xs text-muted-foreground">{summary?.options_allocation?.toFixed(1)}% of portfolio</p>
                    </CardContent>
                </Card>

                <Card className="glass">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Cash & SPAXX</CardTitle>
                        <PieChart className="h-4 w-4 text-emerald-400" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">
                            {formatCurrency(summary?.cash_balance || 0)}
                        </div>
                        <p className="text-xs text-muted-foreground">{summary?.cash_allocation?.toFixed(1)}% of portfolio</p>
                    </CardContent>
                </Card>

            </div>

            {/* Charts Row */}
            <div className="grid gap-6 lg:grid-cols-2">
                {/* Performance Chart */}
                <Card className="glass">
                    <CardHeader>
                        <CardTitle className="flex items-center justify-between">
                            <span>Portfolio vs S&P 500</span>
                            {benchmark && (
                                <div className="flex gap-4 text-sm">
                                    <span className={getGainLossClass(benchmark.portfolio_return_percent)}>
                                        Portfolio: {formatPercent(benchmark.portfolio_return_percent)}
                                    </span>
                                    <span className={getGainLossClass(benchmark.sp500_return_percent)}>
                                        S&P: {formatPercent(benchmark.sp500_return_percent)}
                                    </span>
                                </div>
                            )}
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {performanceData.length > 0 ? (
                            <ResponsiveContainer width="100%" height={300}>
                                <AreaChart data={performanceData}>
                                    <defs>
                                        <linearGradient id="portfolioGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor={CHART_COLORS.portfolio} stopOpacity={0.3} />
                                            <stop offset="95%" stopColor={CHART_COLORS.portfolio} stopOpacity={0} />
                                        </linearGradient>
                                        <linearGradient id="sp500Gradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor={CHART_COLORS.sp500} stopOpacity={0.3} />
                                            <stop offset="95%" stopColor={CHART_COLORS.sp500} stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                                    <YAxis
                                        tick={{ fill: '#94a3b8', fontSize: 12 }}
                                        tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                                        domain={['auto', 'auto']}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: 'hsl(222.2 84% 6.5%)',
                                            border: '1px solid hsl(217.2 32.6% 17.5%)',
                                            borderRadius: '8px',
                                        }}
                                        itemStyle={{ color: '#fff' }}
                                        labelStyle={{ color: '#fff' }}
                                        formatter={(value) => formatCurrency(value)}
                                    />
                                    <Legend />
                                    <Area
                                        type="monotone"
                                        dataKey="portfolio"
                                        name="Portfolio"
                                        stroke={CHART_COLORS.portfolio}
                                        fill="url(#portfolioGradient)"
                                        strokeWidth={2}
                                    />
                                    <Area
                                        type="monotone"
                                        dataKey="sp500"
                                        name="S&P 500"
                                        stroke={CHART_COLORS.sp500}
                                        fill="url(#sp500Gradient)"
                                        strokeWidth={2}
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                                <div className="text-center">
                                    <BarChart3 className="h-12 w-12 mx-auto mb-2 opacity-50" />
                                    <p>No snapshot data yet</p>
                                    <p className="text-sm">Create your first monthly snapshot to see performance</p>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Deposit Chart */}
                <Card className="glass">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <DollarSign className="h-5 w-5 text-emerald-400" />
                            Net Capital Flow
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {cashflowData.length > 0 ? (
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
                                        formatter={(value) => [formatCurrency(value), 'Net Flow']}
                                    />
                                    <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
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
                        ) : (
                            <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                                <div className="text-center">
                                    <BarChart3 className="h-12 w-12 mx-auto mb-2 opacity-50" />
                                    <p>No deposit data yet</p>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Bottom Row */}
            <div className="grid gap-6 lg:grid-cols-2">
                {/* Expiring Options */}
                <Card className="glass">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-orange-400" />
                            Expiring Soon
                            {alerts.length > 0 && (
                                <Badge variant="warning">{alerts.length}</Badge>
                            )}
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <ExpiryAlerts alerts={alerts} />
                    </CardContent>
                </Card>

                {/* Allocation Pie Chart */}
                <Card className="glass">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <PieChart className="h-5 w-5 text-emerald-400" />
                            Asset Allocation
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {allocationData.length > 0 ? (
                            <ResponsiveContainer width="100%" height={300}>
                                <RechartsPie>
                                    <Pie
                                        data={allocationData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={60}
                                        outerRadius={100}
                                        paddingAngle={5}
                                        dataKey="value"
                                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                                        labelLine={{ stroke: '#64748b' }}
                                    >
                                        {allocationData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Pie>
                                    <Tooltip
                                        formatter={(value) => formatCurrency(value)}
                                        contentStyle={{
                                            backgroundColor: 'hsl(222.2 84% 6.5%)',
                                            border: '1px solid hsl(217.2 32.6% 17.5%)',
                                            borderRadius: '8px',
                                        }}
                                        itemStyle={{ color: '#fff' }}
                                        labelStyle={{ color: '#fff' }}
                                    />
                                </RechartsPie>
                            </ResponsiveContainer>
                        ) : (
                            <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                                <div className="text-center">
                                    <PieChart className="h-12 w-12 mx-auto mb-2 opacity-50" />
                                    <p>No allocation data</p>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Trade Form Modal */}
            <UnifiedTradeForm
                isOpen={showTradeForm}
                onClose={() => setShowTradeForm(false)}
                onSubmitStock={handleAddStockTrade}
                onSubmitOption={handleAddOptionStrategy}
            />
        </div>
    );
}
