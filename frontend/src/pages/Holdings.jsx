import { useEffect, useState } from 'react';
import { getExposureByTicker, getMonthlyCashflow } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Briefcase, TrendingUp, TrendingDown, DollarSign, PieChart } from 'lucide-react';

export default function Holdings() {
    const [exposures, setExposures] = useState([]);
    const [cashflows, setCashflows] = useState([]);
    const [totals, setTotals] = useState({ grand_total: 0, ticker_count: 0, total_deposits: 0 });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        Promise.all([getExposureByTicker(), getMonthlyCashflow()])
            .then(([exposureData, cashflowData]) => {
                setExposures(exposureData.exposures || []);
                setTotals({
                    grand_total: exposureData.grand_total || 0,
                    ticker_count: exposureData.ticker_count || 0,
                    total_deposits: cashflowData.total_deposits || 0,
                });
                setCashflows(cashflowData.cashflows || []);
            })
            .finally(() => setLoading(false));
    }, []);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
        );
    }

    return (
        <div className="space-y-6 p-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold">Holdings & Cash Flow</h1>
                    <p className="text-muted-foreground">View your exposure by ticker and monthly cash flows</p>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className="bg-gradient-to-br from-blue-600/20 to-blue-800/20 border-blue-800/50">
                    <CardContent className="pt-6">
                        <div className="flex items-center gap-4">
                            <div className="p-3 rounded-lg bg-blue-500/20">
                                <Briefcase className="w-6 h-6 text-blue-400" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Total Holdings Value</p>
                                <p className="text-2xl font-bold">{formatCurrency(totals.grand_total)}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-gradient-to-br from-green-600/20 to-green-800/20 border-green-800/50">
                    <CardContent className="pt-6">
                        <div className="flex items-center gap-4">
                            <div className="p-3 rounded-lg bg-green-500/20">
                                <DollarSign className="w-6 h-6 text-green-400" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Total Deposits (est.)</p>
                                <p className="text-2xl font-bold">{formatCurrency(totals.total_deposits)}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-gradient-to-br from-purple-600/20 to-purple-800/20 border-purple-800/50">
                    <CardContent className="pt-6">
                        <div className="flex items-center gap-4">
                            <div className="p-3 rounded-lg bg-purple-500/20">
                                <PieChart className="w-6 h-6 text-purple-400" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Positions</p>
                                <p className="text-2xl font-bold">{totals.ticker_count} tickers</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Per-Ticker Exposure */}
            <Card>
                <CardHeader>
                    <CardTitle>Exposure by Ticker</CardTitle>
                </CardHeader>
                <CardContent>
                    {exposures.length === 0 ? (
                        <p className="text-muted-foreground text-center py-8">No holdings found. Add some trades first!</p>
                    ) : (
                        <div className="space-y-3">
                            {exposures.map((exp) => (
                                <div
                                    key={exp.ticker}
                                    className="p-4 rounded-lg bg-card border border-border hover:border-primary/50 transition-colors"
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <div className="flex items-center gap-3">
                                            <span className="text-lg font-bold">{exp.ticker}</span>
                                            <span className="text-sm px-2 py-0.5 rounded bg-primary/20 text-primary">
                                                {exp.percentage.toFixed(1)}%
                                            </span>
                                        </div>
                                        <span className="text-xl font-bold">{formatCurrency(exp.total_value)}</span>
                                    </div>

                                    {/* Bar showing stock vs options allocation */}
                                    <div className="h-2 rounded-full bg-muted overflow-hidden mb-2">
                                        {exp.total_value > 0 && (
                                            <div
                                                className="h-full bg-gradient-to-r from-blue-500 to-purple-500"
                                                style={{
                                                    width: `${(exp.stock_value / exp.total_value) * 100}%`,
                                                }}
                                            />
                                        )}
                                    </div>

                                    <div className="flex justify-between text-sm text-muted-foreground">
                                        <span>
                                            <span className="text-blue-400">●</span> Stocks: {formatCurrency(exp.stock_value)}
                                            {exp.stock_shares > 0 && ` (${exp.stock_shares.toFixed(2)} shares)`}
                                        </span>
                                        <span>
                                            <span className="text-purple-400">●</span> Options: {formatCurrency(exp.options_value)}
                                            {exp.options_count > 0 && ` (${exp.options_count} contracts)`}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Monthly Cash Flow */}
            <Card>
                <CardHeader>
                    <CardTitle>Monthly Cash Flow (Estimated)</CardTitle>
                </CardHeader>
                <CardContent>
                    {cashflows.length === 0 ? (
                        <p className="text-muted-foreground text-center py-8">
                            No snapshots found. Create monthly snapshots to track cash flow.
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead>
                                    <tr className="border-b border-border">
                                        <th className="text-left py-3 px-4 font-medium">Month</th>
                                        <th className="text-right py-3 px-4 font-medium">Deposit/Withdrawal</th>
                                        <th className="text-right py-3 px-4 font-medium">Cumulative Deposits</th>
                                        <th className="text-right py-3 px-4 font-medium">Portfolio Value</th>
                                        <th className="text-right py-3 px-4 font-medium">Gain/Loss</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {cashflows.map((cf, idx) => {
                                        const gainLoss = cf.portfolio_value - cf.cumulative_deposits;
                                        const gainLossPercent = cf.cumulative_deposits > 0
                                            ? ((gainLoss / cf.cumulative_deposits) * 100).toFixed(1)
                                            : 0;
                                        return (
                                            <tr key={cf.month} className="border-b border-border/50 hover:bg-muted/30">
                                                <td className="py-3 px-4 font-medium">{cf.month}</td>
                                                <td className="py-3 px-4 text-right">
                                                    <span className={`flex items-center justify-end gap-1 ${cf.is_withdrawal ? 'text-red-400' : 'text-green-400'}`}>
                                                        {cf.is_withdrawal ? (
                                                            <TrendingDown className="w-4 h-4" />
                                                        ) : (
                                                            <TrendingUp className="w-4 h-4" />
                                                        )}
                                                        {formatCurrency(Math.abs(cf.estimated_deposit))}
                                                    </span>
                                                </td>
                                                <td className="py-3 px-4 text-right">{formatCurrency(cf.cumulative_deposits)}</td>
                                                <td className="py-3 px-4 text-right">{formatCurrency(cf.portfolio_value)}</td>
                                                <td className="py-3 px-4 text-right">
                                                    <span className={gainLoss >= 0 ? 'text-green-400' : 'text-red-400'}>
                                                        {formatCurrency(gainLoss)} ({gainLossPercent}%)
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
