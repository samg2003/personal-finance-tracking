
import { useState, useEffect } from 'react';
import { getExposureByTicker } from '@/lib/api';
import { formatCurrency, formatPercent, formatDate } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend, BarChart, Bar, XAxis, YAxis } from 'recharts';
import { ChevronDown, ChevronRight, PieChart as PieIcon, Layers } from 'lucide-react';

const COLORS = [
    '#3b82f6', '#8b5cf6', '#eab308', '#22c55e', '#ef4444',
    '#ec4899', '#06b6d4', '#f97316', '#64748b', '#a855f7'
];

export default function Allocations() {
    const [exposures, setExposures] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expandedTicker, setExpandedTicker] = useState(null);

    useEffect(() => {
        getExposureByTicker()
            .then(data => setExposures(data.exposures || []))
            .finally(() => setLoading(false));
    }, []);

    const toggleExpand = (ticker) => {
        setExpandedTicker(expandedTicker === ticker ? null : ticker);
    };

    if (loading) {
        return <div className="flex justify-center p-12">Loading...</div>;
    }

    // Prepare chart data
    const pieData = exposures.map((e) => ({
        name: e.ticker,
        value: e.total_value,
    })).filter(d => d.value > 0).slice(0, 10); // Top 10

    // Add "Others"
    const top10Value = pieData.reduce((sum, d) => sum + d.value, 0);
    const totalValue = exposures.reduce((sum, e) => sum + e.total_value, 0);
    if (totalValue > top10Value) {
        pieData.push({ name: 'Others', value: totalValue - top10Value });
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Asset Allocation</h1>
                    <p className="text-muted-foreground mt-1">Detailed breakdown of capital across positions</p>
                </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
                {/* Main Allocation Pie */}
                <Card className="glass">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <PieIcon className="h-5 w-5" />
                            Capital Allocation by Ticker
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="h-[300px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={pieData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={60}
                                    outerRadius={100}
                                    paddingAngle={2}
                                    dataKey="value"
                                >
                                    {pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <RechartsTooltip
                                    formatter={(value) => formatCurrency(value)}
                                    contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px' }}
                                />
                                <Legend />
                            </PieChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                {/* Stock vs Options Aggregate */}
                <Card className="glass">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Layers className="h-5 w-5" />
                            Composition: Stock vs Options
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="h-[300px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                                data={exposures.slice(0, 8)} // Top 8 tickers
                                layout="vertical"
                                margin={{ top: 5, right: 30, left: 40, bottom: 5 }}
                            >
                                <XAxis type="number" hide />
                                <YAxis dataKey="ticker" type="category" width={50} tick={{ fill: '#94a3b8' }} />
                                <RechartsTooltip
                                    formatter={(value) => formatCurrency(value)}
                                    contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px' }}
                                />
                                <Legend />
                                <Bar dataKey="stock_value" name="Stocks" stackId="a" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                                <Bar dataKey="options_value" name="Options" stackId="a" fill="#a855f7" radius={[0, 4, 4, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>
            </div>

            {/* Detailed Table */}
            <Card className="glass">
                <CardHeader>
                    <CardTitle>Detailed Breakdown</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        {exposures.map((item) => (
                            <div key={item.ticker} className="border border-border rounded-lg overflow-hidden transition-all bg-card/50">
                                <div
                                    className="p-4 flex items-center justify-between cursor-pointer hover:bg-muted/50"
                                    onClick={() => toggleExpand(item.ticker)}
                                >
                                    <div className="flex items-center gap-3">
                                        {expandedTicker === item.ticker ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-lg">{item.ticker}</span>
                                                <Badge variant="outline">{item.percentage.toFixed(1)}%</Badge>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-6 text-right">
                                        <div>
                                            <div className="text-xs text-muted-foreground">Stock Value</div>
                                            <div className="font-medium text-blue-400">{formatCurrency(item.stock_value)}</div>
                                        </div>
                                        <div>
                                            <div className="text-xs text-muted-foreground">Option Value</div>
                                            <div className="font-medium text-purple-400">{formatCurrency(item.options_value)}</div>
                                        </div>
                                        <div className="w-32">
                                            <div className="text-xs text-muted-foreground">Total</div>
                                            <div className="font-bold text-lg">{formatCurrency(item.total_value)}</div>
                                        </div>
                                    </div>
                                </div>

                                {expandedTicker === item.ticker && (
                                    <div className="bg-muted/20 border-t border-border p-4 grid gap-4 grid-cols-1 md:grid-cols-2">
                                        {/* Stock Details */}
                                        <div className="space-y-2">
                                            <h4 className="text-sm font-semibold text-blue-400 flex items-center gap-2">
                                                Stock Position
                                            </h4>
                                            {item.stock_shares > 0 ? (
                                                <div className="p-3 bg-background/50 rounded text-sm grid grid-cols-2 gap-2">
                                                    <div>Shares: <span className="font-medium">{item.stock_shares}</span></div>
                                                    <div>Avg Cost: <span className="font-medium">{formatCurrency(item.stock_cost_basis)}</span></div>
                                                    <div className="col-span-2 border-t border-border pt-1 mt-1">
                                                        Unrealized: No live price here (see Dashboard)
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="text-sm text-muted-foreground italic">No stock position</div>
                                            )}
                                        </div>

                                        {/* Option Strategies */}
                                        <div className="space-y-2">
                                            <h4 className="text-sm font-semibold text-purple-400 flex items-center gap-2">
                                                Option Strategies
                                            </h4>
                                            {item.strategies && item.strategies.length > 0 ? (
                                                <div className="space-y-2">
                                                    {item.strategies.map((strat, i) => (
                                                        <div key={i} className="p-2 bg-background/50 rounded flex justify-between items-center text-sm">
                                                            <div>
                                                                <span className="font-medium capitalize">{strat.type.replace('_', ' ')}</span>
                                                                <span className="text-muted-foreground ml-2">x{strat.quantity}</span>
                                                            </div>
                                                            <div className="text-right">
                                                                <div>{formatCurrency(strat.value)}</div>
                                                                <div className="text-xs text-muted-foreground">{formatDate(strat.expiration)}</div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="text-sm text-muted-foreground italic">No option strategies</div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
