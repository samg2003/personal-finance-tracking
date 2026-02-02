import { useState, useEffect } from 'react';
import { Plus, ChevronDown, ChevronRight, Trash2, X, Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Label } from '@/components/ui/Input';
import { StrategyForm } from '@/components/StrategyForm';
import {
    getOptionsExposure,
    getExpiringOptions,
    addOptionStrategy,
    closeOptionStrategy,
    deleteOptionStrategy
} from '@/lib/api';
import { formatCurrency, formatDate, getExpiryClass } from '@/lib/utils';

export default function Options() {
    const [exposures, setExposures] = useState([]);
    const [expiring, setExpiring] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showStrategyForm, setShowStrategyForm] = useState(false);
    const [expandedTickers, setExpandedTickers] = useState(new Set());
    const [closeModal, setCloseModal] = useState({ open: false, strategy: null });
    const [closePremium, setClosePremium] = useState('');

    const fetchData = async () => {
        try {
            setLoading(true);
            const [exposureData, expiringData] = await Promise.all([
                getOptionsExposure(),
                getExpiringOptions(90),
            ]);
            setExposures(exposureData);
            setExpiring(expiringData);
        } catch (err) {
            console.error('Failed to fetch options:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleAddStrategy = async (strategy) => {
        await addOptionStrategy(strategy);
        fetchData();
    };

    const handleCloseStrategy = async () => {
        if (!closeModal.strategy) return;
        await closeOptionStrategy(closeModal.strategy.id, {
            close_premium: parseFloat(closePremium),
            status: 'closed',
        });
        setCloseModal({ open: false, strategy: null });
        setClosePremium('');
        fetchData();
    };

    const handleDeleteStrategy = async (strategyId) => {
        if (confirm('Are you sure you want to delete this strategy?')) {
            await deleteOptionStrategy(strategyId);
            fetchData();
        }
    };

    const toggleTicker = (ticker) => {
        const newExpanded = new Set(expandedTickers);
        if (newExpanded.has(ticker)) {
            newExpanded.delete(ticker);
        } else {
            newExpanded.add(ticker);
        }
        setExpandedTickers(newExpanded);
    };

    const totalPremium = exposures.reduce((sum, e) => sum + e.total_premium, 0);
    const totalStrategies = exposures.reduce((sum, e) => sum + e.open_strategies_count, 0);

    if (loading) {
        return <div className="text-muted-foreground text-center py-8">Loading...</div>;
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Options Strategies</h1>
                    <p className="text-muted-foreground mt-1">Track your options positions by company</p>
                </div>
                <Button onClick={() => setShowStrategyForm(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Strategy
                </Button>
            </div>

            {/* Summary */}
            <div className="grid gap-4 md:grid-cols-3">
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Total Premium at Risk</div>
                        <div className="text-2xl font-bold">{formatCurrency(totalPremium)}</div>
                    </CardContent>
                </Card>
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Open Strategies</div>
                        <div className="text-2xl font-bold">{totalStrategies}</div>
                    </CardContent>
                </Card>
                <Card className="glass">
                    <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Companies</div>
                        <div className="text-2xl font-bold">{exposures.length}</div>
                    </CardContent>
                </Card>
            </div>

            {/* Expiring Alert */}
            {expiring.length > 0 && (
                <Card className="border-orange-800 bg-orange-900/20">
                    <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-orange-400">
                            <Clock className="h-5 w-5" />
                            Expiring Within 90 Days ({expiring.length})
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-wrap gap-2">
                            {expiring.slice(0, 5).map((s) => (
                                <Badge key={s.id} variant="warning" className="text-sm">
                                    {s.ticker}: {s.display_name} ({s.days_to_expiry}d)
                                </Badge>
                            ))}
                            {expiring.length > 5 && (
                                <Badge variant="outline">+{expiring.length - 5} more</Badge>
                            )}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Exposure by Ticker */}
            <Card className="glass">
                <CardHeader>
                    <CardTitle>Exposure by Company</CardTitle>
                </CardHeader>
                <CardContent>
                    {exposures.length > 0 ? (
                        <div className="space-y-2">
                            {exposures.map((exposure) => (
                                <div key={exposure.ticker} className="border border-border rounded-lg">
                                    <button
                                        onClick={() => toggleTicker(exposure.ticker)}
                                        className="w-full flex items-center justify-between p-4 hover:bg-muted/30 transition-colors"
                                    >
                                        <div className="flex items-center gap-3">
                                            {expandedTickers.has(exposure.ticker) ? (
                                                <ChevronDown className="h-5 w-5" />
                                            ) : (
                                                <ChevronRight className="h-5 w-5" />
                                            )}
                                            <span className="font-semibold text-lg">{exposure.ticker}</span>
                                            <Badge variant="secondary">{exposure.open_strategies_count} strategies</Badge>
                                        </div>
                                        <div className="text-right">
                                            <div className="font-bold">{formatCurrency(exposure.total_premium)}</div>
                                            <div className="text-sm text-muted-foreground">Total Premium</div>
                                        </div>
                                    </button>

                                    {expandedTickers.has(exposure.ticker) && (
                                        <div className="border-t border-border px-4 pb-4">
                                            <div className="space-y-2 pt-3">
                                                {exposure.strategies.map((strategy) => (
                                                    <div
                                                        key={strategy.id}
                                                        className={`flex items-center justify-between p-3 rounded-lg ${getExpiryClass(strategy.days_to_expiry)}`}
                                                    >
                                                        <div>
                                                            <div className="font-medium">{strategy.display_name}</div>
                                                            <div className="text-sm opacity-80">
                                                                Expires: {formatDate(strategy.expiration_date)} ({strategy.days_to_expiry} days)
                                                            </div>
                                                            <div className="text-sm opacity-80">
                                                                Qty: {strategy.quantity} | Entry: {formatCurrency(strategy.underlying_price_at_entry)}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-3">
                                                            <div className="text-right">
                                                                <div className="font-medium">{formatCurrency(strategy.premium_paid * strategy.quantity)}</div>
                                                            </div>
                                                            <div className="flex gap-1">
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setCloseModal({ open: true, strategy });
                                                                    }}
                                                                >
                                                                    Close
                                                                </Button>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleDeleteStrategy(strategy.id);
                                                                    }}
                                                                    className="text-muted-foreground hover:text-destructive"
                                                                >
                                                                    <Trash2 className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-8 text-muted-foreground">
                            No options strategies yet. Add your first strategy to get started.
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Forms/Modals */}
            <StrategyForm
                isOpen={showStrategyForm}
                onClose={() => setShowStrategyForm(false)}
                onSubmit={handleAddStrategy}
            />

            <Modal
                isOpen={closeModal.open}
                onClose={() => setCloseModal({ open: false, strategy: null })}
                title="Close Strategy"
            >
                {closeModal.strategy && (
                    <div className="space-y-4">
                        <div className="p-3 bg-muted rounded-lg">
                            <div className="font-medium">{closeModal.strategy.ticker}: {closeModal.strategy.display_name}</div>
                            <div className="text-sm text-muted-foreground">
                                Original Premium: {formatCurrency(closeModal.strategy.premium_paid * closeModal.strategy.quantity)}
                            </div>
                        </div>
                        <div>
                            <Label htmlFor="close_premium">Close Premium (total received/paid)</Label>
                            <Input
                                type="number"
                                step="0.01"
                                value={closePremium}
                                onChange={(e) => setClosePremium(e.target.value)}
                                placeholder="0.00"
                            />
                        </div>
                        <div className="flex justify-end gap-3">
                            <Button variant="outline" onClick={() => setCloseModal({ open: false, strategy: null })}>
                                Cancel
                            </Button>
                            <Button onClick={handleCloseStrategy}>
                                Close Strategy
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}
