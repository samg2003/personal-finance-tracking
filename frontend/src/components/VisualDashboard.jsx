
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { formatPercent, formatCurrency } from '@/lib/utils';
import { Layers, PieChart as PieIcon } from 'lucide-react';

const COLORS = [
    '#3b82f6', '#8b5cf6', '#eab308', '#22c55e', '#ef4444',
    '#ec4899', '#06b6d4', '#f97316', '#64748b', '#a855f7'
];

export function VisualDashboard({ primaryData, secondaryData, secondaryTitle = "Concentration Analysis" }) {

    // Custom Tooltip
    const CustomTooltip = ({ active, payload }) => {
        if (active && payload && payload.length) {
            const data = payload[0].payload;
            return (
                <div className="bg-popover border border-border p-3 rounded-lg shadow-lg text-white">
                    <div className="font-bold flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ background: data.fill }} />
                        {data.name}
                    </div>
                    <div className="text-xl font-bold mt-1">{formatCurrency(data.value)}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                        Weight: {formatPercent(data.percent)}
                    </div>
                </div>
            );
        }
        return null;
    };

    // Custom Legend
    const CustomLegend = ({ payload }) => {
        return (
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 mt-4 text-xs">
                {payload.map((entry, index) => (
                    <div key={`item-${index}`} className="flex items-center gap-1.5 min-w-[80px]">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                        <span className="text-muted-foreground">{entry.value}</span>
                        <span className="font-mono font-medium opacity-70">
                            {formatPercent(entry.payload.percent)}
                        </span>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className="grid gap-6 md:grid-cols-2 animate-in fade-in duration-500">
            {/* Left: Asset Class */}
            <Card className="glass">
                <CardHeader className="pb-0 border-b border-white/5 bg-white/5">
                    <CardTitle className="text-sm font-bold flex items-center py-2 px-1 gap-2">
                        <Layers className="w-4 h-4 text-primary" />
                        Asset Class Analysis
                    </CardTitle>
                </CardHeader>
                <CardContent className="h-[340px] relative pt-4">
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie
                                data={primaryData}
                                cx="50%"
                                cy="45%"
                                innerRadius={60}
                                outerRadius={80}
                                paddingAngle={5}
                                dataKey="value"
                            >
                                {primaryData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.fill} stroke="rgba(0,0,0,0.1)" strokeWidth={1} />
                                ))}
                            </Pie>
                            <Tooltip content={<CustomTooltip />} />
                            <Legend content={<CustomLegend />} verticalAlign="bottom" height={80} />
                        </PieChart>
                    </ResponsiveContainer>
                    {/* Center Text */}
                    <div className="absolute top-[45%] left-1/2 -translate-x-1/2 -translate-y-[calc(50%+40px)] text-center pointer-events-none">
                        <div className="text-xs text-muted-foreground uppercase tracking-wider font-bold">Total</div>
                        <div className="text-lg font-black text-foreground">
                            {formatCurrency(primaryData.reduce((a, b) => a + b.value, 0))}
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Right: Concentration */}
            <Card className="glass">
                <CardHeader className="pb-0 border-b border-white/5 bg-white/5">
                    <CardTitle className="text-sm font-bold flex items-center py-2 px-1 gap-2">
                        <PieIcon className="w-4 h-4 text-purple-400" />
                        {secondaryTitle}
                    </CardTitle>
                </CardHeader>
                <CardContent className="h-[340px] relative pt-4">
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie
                                data={secondaryData}
                                cx="50%"
                                cy="45%"
                                innerRadius={60}
                                outerRadius={80}
                                paddingAngle={2}
                                dataKey="value"
                            >
                                {secondaryData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.fill} stroke="rgba(0,0,0,0.1)" strokeWidth={1} />
                                ))}
                            </Pie>
                            <Tooltip content={<CustomTooltip />} />
                            <Legend content={<CustomLegend />} verticalAlign="bottom" height={80} />
                        </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute top-[45%] left-1/2 -translate-x-1/2 -translate-y-[calc(50%+40px)] text-center pointer-events-none">
                        <div className="text-xs text-muted-foreground uppercase tracking-wider font-bold opacity-0">.</div>
                        <div className="text-lg font-black text-foreground">
                            {/* Empty center or could put Top Ticker */}
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
