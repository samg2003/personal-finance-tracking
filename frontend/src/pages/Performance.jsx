import { useState, useEffect } from 'react';
import {
    TrendingUp,
    TrendingDown,
    BarChart3,
    Activity,
    Target,
    ArrowUpRight,
    ArrowDownRight,
    Minus,
    Shield,
    AlertTriangle,
    Gauge,
    Info
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { getPerformanceAnalytics } from '@/lib/api';
import { formatCurrency, formatPercent, formatDate, cn } from '@/lib/utils';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
    Legend,
    BarChart,
    Bar,
    ReferenceLine,
} from 'recharts';

const CHART_COLORS = {
    portfolio: '#3b82f6',
    sp500: '#f59e0b',
    positive: '#22c55e',
    negative: '#ef4444',
};

// Info tooltips content for metrics
const METRIC_INFO = {
    alpha: {
        title: "Alpha (Excess Return)",
        description: "Measures your portfolio's outperformance vs the benchmark. Positive alpha means you're beating the market.",
        benchmarks: "Industry 🎯: Elite funds target >3% annually. Any consistent positive alpha is good."
    },
    beta: {
        title: "Beta",
        description: "Measures volatility relative to the market. Beta of 1 = same volatility as S&P 500.",
        benchmarks: "Industry 🎯: β < 1 = defensive, β = 1 = market-like, β > 1.5 = aggressive/risky."
    },
    sharpe: {
        title: "Sharpe Ratio",
        description: "Risk-adjusted return. Higher = better return per unit of risk taken.",
        benchmarks: "Industry 🎯: < 0 = poor, 0-1 = acceptable, 1-2 = good, 2-3 = very good, > 3 = excellent."
    },
    maxDrawdown: {
        title: "Max Drawdown",
        description: "Largest peak-to-trough decline. Shows worst-case loss you would have experienced.",
        benchmarks: "Industry 🎯: < 10% = conservative, 10-20% = moderate, > 20% = aggressive risk exposure."
    },
    volatility: {
        title: "Volatility (Annualized)",
        description: "Standard deviation of returns, annualized. Measures how much your portfolio fluctuates.",
        benchmarks: "Industry 🎯: S&P 500 typically 15-20%. Lower = smoother ride, higher = wilder swings."
    }
};

function InfoTooltip({ info }) {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="relative inline-block">
            <button
                type="button"
                className="text-muted-foreground hover:text-primary transition-colors ml-1"
                onMouseEnter={() => setIsOpen(true)}
                onMouseLeave={() => setIsOpen(false)}
                onClick={() => setIsOpen(!isOpen)}
            >
                <Info className="h-3.5 w-3.5" />
            </button>
            {isOpen && (
                <div className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-3 bg-background border border-border rounded-lg shadow-xl text-sm">
                    <div className="font-semibold text-foreground mb-1">{info.title}</div>
                    <div className="text-muted-foreground text-xs mb-2">{info.description}</div>
                    <div className="text-xs text-primary border-t border-border pt-2">{info.benchmarks}</div>
                    <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 rotate-45 w-2 h-2 bg-background border-r border-b border-border"></div>
                </div>
            )}
        </div>
    );
}

function ReturnBadge({ value }) {
    const isPositive = value >= 0;
    return (
        <span className={cn(
            'inline-flex items-center gap-1 font-semibold',
            isPositive ? 'text-green-500' : 'text-red-500'
        )}>
            {isPositive ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
            {formatPercent(Math.abs(value))}
        </span>
    );
}

function MetricCard({ icon: Icon, label, value, subtext, color = 'default', info }) {
    const colorClasses = {
        default: 'text-foreground',
        green: 'text-green-500',
        red: 'text-red-500',
        yellow: 'text-yellow-500',
    };

    return (
        <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50">
            <div className="p-2 rounded-lg bg-primary/10">
                <Icon className="h-5 w-5 text-primary" />
            </div>
            <div>
                <div className="text-sm text-muted-foreground flex items-center">
                    {label}
                    {info && <InfoTooltip info={info} />}
                </div>
                <div className={cn('text-xl font-bold', colorClasses[color])}>
                    {value}
                </div>
                {subtext && <div className="text-xs text-muted-foreground">{subtext}</div>}
            </div>
        </div>
    );
}

export default function Performance() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                const analytics = await getPerformanceAnalytics();
                setData(analytics);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, []);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <div className="text-muted-foreground">Loading performance analytics...</div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <div className="text-destructive">Error: {error}</div>
            </div>
        );
    }

    if (!data || !data.data_points || data.data_points.length < 2) {
        return (
            <div className="space-y-6">
                <h1 className="text-3xl font-bold">Performance Analytics</h1>
                <Card>
                    <CardContent className="py-12 text-center text-muted-foreground">
                        <Activity className="h-12 w-12 mx-auto mb-4 opacity-50" />
                        <p>Not enough data for performance analytics.</p>
                        <p className="text-sm mt-2">Create at least 2 snapshots to see performance metrics.</p>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const { rolling_returns, period_returns, growth_data, excess_return, risk_metrics } = data;

    // Prepare chart data
    const growthChartData = growth_data.map(d => ({
        month: formatDate(d.month),
        Portfolio: d.portfolio,
        'S&P 500': d.sp500,
    }));

    const periodChartData = period_returns.map(d => ({
        month: formatDate(d.month),
        Portfolio: d.portfolio_return,
        'S&P 500': d.sp500_return,
        Excess: d.excess_return,
    }));

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <h1 className="text-3xl font-bold">Performance Analytics</h1>
                <Badge variant={excess_return >= 0 ? 'default' : 'destructive'} className="text-base px-4 py-2">
                    {excess_return >= 0 ? 'Outperforming' : 'Underperforming'} S&P 500 by {Math.abs(excess_return).toFixed(2)}%
                </Badge>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Card>
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Portfolio Return</div>
                        <div className="flex items-baseline gap-2 mt-1">
                            <span className="text-2xl font-bold">
                                <ReturnBadge value={data.portfolio_return_percent} />
                            </span>
                            {data.portfolio_cagr != null && (
                                <span className={cn("text-sm", data.portfolio_cagr >= 0 ? "text-green-500" : "text-red-500")}>
                                    ({data.portfolio_cagr >= 0 ? '+' : ''}{data.portfolio_cagr}% CAGR)
                                </span>
                            )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                            {formatCurrency(data.total_portfolio_return)} gain/loss
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">S&P 500 Return</div>
                        <div className="flex items-baseline gap-2 mt-1">
                            <span className="text-2xl font-bold">
                                <ReturnBadge value={data.sp500_return_percent} />
                            </span>
                            {data.sp500_cagr != null && (
                                <span className={cn("text-sm", data.sp500_cagr >= 0 ? "text-green-500" : "text-red-500")}>
                                    ({data.sp500_cagr >= 0 ? '+' : ''}{data.sp500_cagr}% CAGR)
                                </span>
                            )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                            {formatCurrency(data.total_sp500_return)} hypothetical
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Excess Return (Alpha)</div>
                        <div className="flex items-baseline gap-2 mt-1">
                            <span className="text-2xl font-bold">
                                <ReturnBadge value={excess_return} />
                            </span>
                            {data.cagr_alpha != null && (
                                <span className={cn("text-sm", data.cagr_alpha >= 0 ? "text-green-500" : "text-red-500")}>
                                    ({data.cagr_alpha >= 0 ? '+' : ''}{data.cagr_alpha}% CAGR)
                                </span>
                            )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                            vs S&P 500 benchmark
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Total Invested</div>
                        <div className="text-2xl font-bold mt-1">
                            {data.data_points.length > 0 && formatCurrency(data.data_points[data.data_points.length - 1].cumulative_deposit)}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                            cumulative deposits
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Rolling Returns Table */}
            {Object.keys(rolling_returns).length > 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <BarChart3 className="h-5 w-5" />
                            Rolling Returns
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-border">
                                        <th className="text-left p-3">Period</th>
                                        <th className="text-right p-3">Portfolio</th>
                                        <th className="text-right p-3">S&P 500</th>
                                        <th className="text-right p-3">Excess</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {['1M', '3M', '6M', 'YTD', '1Y'].map(period => {
                                        const r = rolling_returns[period];
                                        if (!r) return null;
                                        return (
                                            <tr key={period} className="border-b border-border hover:bg-muted/50">
                                                <td className="p-3 font-medium">{period}</td>
                                                <td className="p-3 text-right">
                                                    <ReturnBadge value={r.portfolio} />
                                                </td>
                                                <td className="p-3 text-right">
                                                    <ReturnBadge value={r.sp500} />
                                                </td>
                                                <td className="p-3 text-right">
                                                    <span className={cn(
                                                        'font-semibold',
                                                        r.excess >= 0 ? 'text-green-500' : 'text-red-500'
                                                    )}>
                                                        {r.excess >= 0 ? '+' : ''}{r.excess.toFixed(2)}%
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Risk Metrics */}
            {risk_metrics && (
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Shield className="h-5 w-5" />
                            Risk Metrics
                            {risk_metrics.months_of_data && (
                                <span className="text-xs text-muted-foreground font-normal ml-2">
                                    ({risk_metrics.months_of_data} months of data)
                                </span>
                            )}
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <MetricCard
                                icon={Activity}
                                label="Beta"
                                value={risk_metrics.beta !== null ? risk_metrics.beta.toFixed(2) : 'N/A'}
                                subtext={risk_metrics.beta !== null ? (
                                    risk_metrics.beta > 1 ? 'Higher volatility than market' :
                                        risk_metrics.beta < 1 ? 'Lower volatility than market' :
                                            'Same as market'
                                ) : 'Need more data'}
                                color={risk_metrics.beta !== null && risk_metrics.beta > 1.5 ? 'yellow' : 'default'}
                                info={METRIC_INFO.beta}
                            />
                            <MetricCard
                                icon={Gauge}
                                label="Sharpe Ratio"
                                value={risk_metrics.sharpe_ratio !== null ? risk_metrics.sharpe_ratio.toFixed(2) : 'N/A'}
                                subtext={risk_metrics.sharpe_ratio !== null ? (
                                    risk_metrics.sharpe_ratio > 1 ? 'Good risk-adjusted return' :
                                        risk_metrics.sharpe_ratio > 0 ? 'Positive but moderate' :
                                            'Poor risk-adjusted return'
                                ) : 'Need more data'}
                                color={risk_metrics.sharpe_ratio !== null ? (
                                    risk_metrics.sharpe_ratio > 1 ? 'green' :
                                        risk_metrics.sharpe_ratio < 0 ? 'red' : 'default'
                                ) : 'default'}
                                info={METRIC_INFO.sharpe}
                            />
                            <MetricCard
                                icon={AlertTriangle}
                                label="Max Drawdown"
                                value={`${risk_metrics.max_drawdown.toFixed(1)}%`}
                                subtext="Largest peak-to-trough drop"
                                color={risk_metrics.max_drawdown > 20 ? 'red' :
                                    risk_metrics.max_drawdown > 10 ? 'yellow' : 'default'}
                                info={METRIC_INFO.maxDrawdown}
                            />
                            <MetricCard
                                icon={BarChart3}
                                label="Volatility (Ann.)"
                                value={risk_metrics.volatility !== null ? `${risk_metrics.volatility.toFixed(1)}%` : 'N/A'}
                                subtext={risk_metrics.sp500_volatility !== null ?
                                    `S&P 500: ${risk_metrics.sp500_volatility.toFixed(1)}%` : undefined}
                                info={METRIC_INFO.volatility}
                            />
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Growth of $10K Chart */}
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <TrendingUp className="h-5 w-5" />
                        Growth of $10,000
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <ResponsiveContainer width="100%" height={350}>
                        <AreaChart data={growthChartData}>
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
                            <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                            <YAxis
                                tickFormatter={(v) => `$${(v / 1000).toFixed(0)}K`}
                                tick={{ fontSize: 12 }}
                            />
                            <Tooltip
                                formatter={(value) => [formatCurrency(value), '']}
                                contentStyle={{
                                    backgroundColor: 'hsl(var(--card))',
                                    border: '1px solid hsl(var(--border))',
                                    borderRadius: '8px',
                                }}
                            />
                            <Legend />
                            <Area
                                type="monotone"
                                dataKey="Portfolio"
                                stroke={CHART_COLORS.portfolio}
                                fill="url(#portfolioGradient)"
                                strokeWidth={2}
                            />
                            <Area
                                type="monotone"
                                dataKey="S&P 500"
                                stroke={CHART_COLORS.sp500}
                                fill="url(#sp500Gradient)"
                                strokeWidth={2}
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </CardContent>
            </Card>

            {/* Period-by-Period Returns */}
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Activity className="h-5 w-5" />
                        Period-by-Period Returns
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                        <BarChart data={periodChartData}>
                            <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                            <YAxis
                                tickFormatter={(v) => `${v}%`}
                                tick={{ fontSize: 12 }}
                            />
                            <Tooltip
                                formatter={(value) => [`${value.toFixed(2)}%`, '']}
                                contentStyle={{
                                    backgroundColor: 'hsl(var(--card))',
                                    border: '1px solid hsl(var(--border))',
                                    borderRadius: '8px',
                                }}
                            />
                            <Legend />
                            <ReferenceLine y={0} stroke="hsl(var(--border))" />
                            <Bar dataKey="Portfolio" fill={CHART_COLORS.portfolio} radius={[4, 4, 0, 0]} />
                            <Bar dataKey="S&P 500" fill={CHART_COLORS.sp500} radius={[4, 4, 0, 0]} />
                        </BarChart>
                    </ResponsiveContainer>
                </CardContent>
            </Card>

            {/* Period Returns Table */}
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Target className="h-5 w-5" />
                        Monthly Performance Detail
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-border">
                                    <th className="text-left p-3">Month</th>
                                    <th className="text-right p-3">Portfolio</th>
                                    <th className="text-right p-3">S&P 500</th>
                                    <th className="text-right p-3">Excess</th>
                                    <th className="text-right p-3">Net Deposit</th>
                                </tr>
                            </thead>
                            <tbody>
                                {period_returns.slice().reverse().map((period, idx) => (
                                    <tr key={idx} className="border-b border-border hover:bg-muted/50">
                                        <td className="p-3">{formatDate(period.month)}</td>
                                        <td className="p-3 text-right">
                                            <ReturnBadge value={period.portfolio_return} />
                                        </td>
                                        <td className="p-3 text-right">
                                            <ReturnBadge value={period.sp500_return} />
                                        </td>
                                        <td className="p-3 text-right">
                                            <span className={cn(
                                                'font-semibold',
                                                period.excess_return >= 0 ? 'text-green-500' : 'text-red-500'
                                            )}>
                                                {period.excess_return >= 0 ? '+' : ''}{period.excess_return.toFixed(2)}%
                                            </span>
                                        </td>
                                        <td className="p-3 text-right text-muted-foreground">
                                            {formatCurrency(period.deposit)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
