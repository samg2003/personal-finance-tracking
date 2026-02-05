import { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { Save, AlertCircle, DollarSign, Trash2 } from 'lucide-react';
import { updateSetting, setManualPrice, getPriceCache, deletePrice, getAssets } from '@/lib/api';

function PriceDataManager() {
    const [activeTab, setActiveTab] = useState('manual');
    const [prices, setPrices] = useState([]);
    const [loadingCache, setLoadingCache] = useState(false);

    // Manual Entry State
    const [ticker, setTicker] = useState('');
    const [price, setPrice] = useState('');
    const [priceDate, setPriceDate] = useState('');
    const [selectedAssetId, setSelectedAssetId] = useState('');
    const [openAssets, setOpenAssets] = useState([]);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState(null);

    const loadCache = async () => {
        setLoadingCache(true);
        try {
            const data = await getPriceCache(50);
            // Sort by date (newest first)
            const sorted = [...data].sort((a, b) =>
                new Date(b.price_date) - new Date(a.price_date)
            );
            setPrices(sorted);
        } catch (err) {
            console.error(err);
        } finally {
            setLoadingCache(false);
        }
    };

    useEffect(() => {
        if (activeTab === 'cache') {
            loadCache();
        }
    }, [activeTab]);

    useEffect(() => {
        getAssets(null, null, 'open')
            .then(data => setOpenAssets(data))
            .catch(err => console.error("Failed to load assets", err));
    }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const finalTicker = selectedAssetId
            ? openAssets.find(a => a.id === parseInt(selectedAssetId))?.ticker
            : ticker;

        if (!finalTicker || !price) return;

        setLoading(true);
        setMessage(null);
        try {
            await setManualPrice(finalTicker, parseFloat(price), priceDate || null, selectedAssetId ? parseInt(selectedAssetId) : null);
            setMessage({ type: 'success', text: `Successfully set ${finalTicker.toUpperCase()} to $${price} ${priceDate ? `on ${priceDate}` : '(Today)'}` });
            setTicker('');
            setPrice('');
            setPriceDate('');
            setSelectedAssetId('');
            // Clear message after 3s
            setTimeout(() => setMessage(null), 3000);
            // Reload cache if open
            if (activeTab === 'cache') loadCache();
        } catch (err) {
            setMessage({ type: 'error', text: 'Failed to set price' });
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm('Are you sure you want to delete this price record?')) return;
        try {
            await deletePrice(id);
            loadCache(); // Refresh
        } catch (err) {
            console.error("Failed to delete price", err);
        }
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center justify-between">
                    <div>
                        <CardTitle>Price Data Manager</CardTitle>
                        <CardDescription>
                            Manage historical price data and manual overrides.
                        </CardDescription>
                    </div>
                    <div className="flex gap-2">
                        <Button
                            variant={activeTab === 'manual' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setActiveTab('manual')}
                        >
                            <DollarSign className="h-4 w-4 mr-2" />
                            Manual Entry
                        </Button>
                        <Button
                            variant={activeTab === 'cache' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setActiveTab('cache')}
                        >
                            <AlertCircle className="h-4 w-4 mr-2" />
                            View Cache
                        </Button>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                {activeTab === 'manual' ? (
                    <>
                        <form onSubmit={handleSubmit} className="flex flex-col md:flex-row gap-4 items-end">
                            <div className="space-y-2 flex-1 w-full">
                                <Label>Target Asset (Optional)</Label>
                                <select
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                                    value={selectedAssetId}
                                    onChange={e => {
                                        setSelectedAssetId(e.target.value);
                                        if (e.target.value) {
                                            const asset = openAssets.find(a => a.id === parseInt(e.target.value));
                                            if (asset) setTicker(asset.ticker);
                                        }
                                    }}
                                >
                                    <option value="">-- Manual Ticker Entry --</option>
                                    <optgroup label="Open Positions">
                                        {openAssets.map(a => (
                                            <option key={a.id} value={a.id}>
                                                {a.display_name} ({a.ticker})
                                            </option>
                                        ))}
                                    </optgroup>
                                </select>
                            </div>
                            {!selectedAssetId && (
                                <div className="space-y-2 flex-1 w-full animate-in slide-in-from-left-2 duration-200">
                                    <Label htmlFor="manual_ticker">Ticker</Label>
                                    <Input
                                        id="manual_ticker"
                                        value={ticker}
                                        onChange={e => setTicker(e.target.value)}
                                        placeholder="e.g. VOO"
                                        className="uppercase"
                                    />
                                </div>
                            )}
                            <div className="space-y-2 flex-1 w-full">
                                <Label htmlFor="manual_price">Price ($)</Label>
                                <Input
                                    id="manual_price"
                                    type="number"
                                    step="0.01"
                                    value={price}
                                    onChange={e => setPrice(e.target.value)}
                                    placeholder="0.00"
                                />
                            </div>
                            <div className="space-y-2 flex-1 w-full">
                                <Label htmlFor="manual_date">Date (Optional)</Label>
                                <Input
                                    id="manual_date"
                                    type="date"
                                    value={priceDate}
                                    onChange={e => setPriceDate(e.target.value)}
                                />
                            </div>
                            <Button type="submit" disabled={!ticker || !price || loading}>
                                {loading ? 'Saving...' : 'Set Price'}
                            </Button>
                        </form>
                        {message && (
                            <div className={`mt-3 p-3 rounded-md text-sm flex items-center gap-2 ${message.type === 'success' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'
                                }`}>
                                <AlertCircle className="h-4 w-4" />
                                {message.text}
                            </div>
                        )}
                    </>
                ) : (
                    <div className="space-y-4">
                        <div className="flex justify-end">
                            <Button variant="outline" size="sm" onClick={loadCache}><Save className="h-4 w-4 mr-2" /> Refresh</Button>
                        </div>
                        <div className="border rounded-md">
                            <table className="w-full text-sm text-left">
                                <thead className="bg-muted/50">
                                    <tr>
                                        <th className="p-2 font-medium">Ticker</th>
                                        <th className="p-2 font-medium">Price</th>
                                        <th className="p-2 font-medium">Date</th>
                                        <th className="p-2 font-medium">Source</th>
                                        <th className="p-2 font-medium">Updated</th>
                                        <th className="p-2 font-medium">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {prices.map((p) => (
                                        <tr key={p.id} className="border-t border-border/50">
                                            <td className="p-2 font-medium">
                                                {p.display_name && p.display_name !== p.ticker ? (
                                                    <div className="flex flex-col">
                                                        <span>{p.display_name}</span>
                                                        <span className="text-[10px] text-muted-foreground uppercase">{p.ticker}</span>
                                                    </div>
                                                ) : (
                                                    <span className="uppercase">{p.ticker}</span>
                                                )}
                                            </td>
                                            <td className="p-2">${p.price.toFixed(2)}</td>
                                            <td className="p-2">{p.price_date}</td>
                                            <td className="p-2">
                                                <span className={`px-2 py-1 rounded text-xs ${p.source === 'manual' ? 'bg-blue-500/20 text-blue-400' : 'bg-muted text-muted-foreground'}`}>
                                                    {p.source}
                                                </span>
                                            </td>
                                            <td className="p-2 text-muted-foreground text-xs">{new Date(p.updated_at).toLocaleDateString()}</td>
                                            <td className="p-2">
                                                <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive/80" onClick={() => handleDelete(p.id)}>
                                                    <Trash2 className="h-3 w-3" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                    {prices.length === 0 && !loadingCache && (
                                        <tr><td colSpan="5" className="p-4 text-center text-muted-foreground">No cached prices found</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

export default function Settings() {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [settings, setSettings] = useState({
        initial_cash: '',
        benchmark_start_date: ''
    });
    const [message, setMessage] = useState(null);

    useEffect(() => {
        fetch('/api/settings/')
            .then(res => res.json())
            .then(data => {
                setSettings({
                    initial_cash: data.initial_cash || '',
                    benchmark_start_date: data.benchmark_start_date || ''
                });
            })
            .catch(err => console.error(err))
            .finally(() => setLoading(false));
    }, []);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setSettings(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setMessage(null);

        try {
            const payload = {
                initial_cash: settings.initial_cash ? parseFloat(settings.initial_cash) : 0,
                benchmark_start_date: settings.benchmark_start_date || null
            };

            const res = await fetch('/api/settings/', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                setMessage({ type: 'success', text: 'Settings saved successfully' });
            } else {
                setMessage({ type: 'error', text: 'Failed to save settings' });
            }
        } catch (err) {
            setMessage({ type: 'error', text: 'An error occurred' });
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="p-8 text-center text-muted-foreground">Loading settings...</div>;

    return (
        <div className="max-w-2xl mx-auto space-y-6">
            <div>
                <h1 className="text-3xl font-bold">Settings</h1>
                <p className="text-muted-foreground mt-1">Configure your portfolio tracker preferences</p>
            </div>

            <form onSubmit={handleSubmit}>
                <Card>
                    <CardHeader>
                        <CardTitle>Portfolio Configuration</CardTitle>
                        <CardDescription>
                            Set your initial state to ensure accurate performance tracking.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="initial_cash">Initial Cash Capital ($)</Label>
                            <Input
                                id="initial_cash"
                                name="initial_cash"
                                type="number"
                                step="0.01"
                                placeholder="e.g. 10000"
                                value={settings.initial_cash}
                                onChange={handleChange}
                            />
                            <p className="text-xs text-muted-foreground">
                                This amount will be subtracted from your first month's "Deposit" in cash flow
                                charts, so your initial capital isn't counted as a new contribution.
                            </p>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="benchmark_start_date">Benchmark Start Date</Label>
                            <Input
                                id="benchmark_start_date"
                                name="benchmark_start_date"
                                type="date"
                                value={settings.benchmark_start_date}
                                onChange={handleChange}
                            />
                            <p className="text-xs text-muted-foreground">
                                Date to start comparing against the S&P 500. Defaults to your first snapshot date.
                            </p>
                        </div>

                        {message && (
                            <div className={`p-3 rounded-md text-sm flex items-center gap-2 ${message.type === 'success' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'
                                }`}>
                                <AlertCircle className="h-4 w-4" />
                                {message.text}
                            </div>
                        )}

                        <div className="pt-4 flex justify-end">
                            <Button type="submit" disabled={saving}>
                                {saving ? 'Saving...' : 'Save Settings'}
                                <Save className="ml-2 h-4 w-4" />
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </form>

            <PriceDataManager />
        </div>
    );
}
