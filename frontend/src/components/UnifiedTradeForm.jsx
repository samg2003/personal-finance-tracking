import { useState, useEffect } from 'react';
import { Button } from './ui/Button';
import { Input, Label, Select, Textarea } from './ui/Input';
import { Modal } from './ui/Modal';
import { getStockHoldings, getOpenOptions, getLivePrice } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';

const STRATEGY_TYPES = [
    { value: 'vertical_spread', label: 'Vertical Spread' },
    { value: 'leap', label: 'LEAP' },
    { value: 'naked_option', label: 'Naked Call/Put' },
    { value: 'synthetic_covered_call', label: 'Synthetic Covered Call' },
];

export function UnifiedTradeForm({ isOpen, onClose, onSubmitStock, onSubmitOption, onCloseOption, defaultType = 'buy' }) {
    const today = new Date().toISOString().split('T')[0];

    const [tradeType, setTradeType] = useState(defaultType); // 'buy', 'sell', 'option'

    // Holdings for sell dropdown
    const [holdings, setHoldings] = useState([]);
    const [openOptions, setOpenOptions] = useState([]);
    const [loadingHoldings, setLoadingHoldings] = useState(false);

    // Buy stock fields
    const [buyData, setBuyData] = useState({
        ticker: '',
        shares: '',
        price_per_share: '',
        total_value: '',
        trade_date: today,
        isGrant: false,
    });

    // Sell stock fields
    const [sellData, setSellData] = useState({
        holding_id: '',
        ticker: '',
        shares: '',
        price_per_share: '',
        total_value: '',
        trade_date: today,
        max_shares: 0,
        isGrant: false,
    });

    // Option fields
    const [optionData, setOptionData] = useState({
        ticker: '',
        strategy_type: 'vertical_spread',
        expiration_date: '',
        quantity: 1,
        premium_paid: '',
        underlying_price_at_entry: '',
        entry_date: today,
        notes: '',
        direction: 'bullish',
        low_strike: '',
        high_strike: '',
        strike: '',
        option_type: 'call',
        action: 'buy',
        leap_strike: '',
        short_call_strike: '',
        isGrant: false,
    });

    // Fetch holdings when sell tab is active
    useEffect(() => {
        if (tradeType === 'sell' && isOpen) {
            setLoadingHoldings(true);
            Promise.all([getStockHoldings(), getOpenOptions()])
                .then(([stocks, options]) => {
                    setHoldings(stocks.filter(h => h.quantity > 0));
                    setOpenOptions(options || []);
                })
                .finally(() => setLoadingHoldings(false));
        }
    }, [tradeType, isOpen]);

    // Live Price Auto-fill (Buy Stock)
    useEffect(() => {
        const t = buyData.ticker.trim();
        if (t.length >= 1 && tradeType === 'buy') {
            const timer = setTimeout(async () => {
                try {
                    const { price } = await getLivePrice(t);
                    if (price) {
                        setBuyData(prev => ({
                            ...prev,
                            price_per_share: price.toFixed(2),
                            total_value: prev.shares ? (price * parseFloat(prev.shares)).toFixed(2) : prev.total_value
                        }));
                    }
                } catch (err) {
                    console.error("Price fetch failed", err);
                }
            }, 800);
            return () => clearTimeout(timer);
        }
    }, [buyData.ticker, tradeType]);

    // Live Price Auto-fill (Option Ticker)
    useEffect(() => {
        const t = optionData.ticker.trim();
        if (t.length >= 1 && tradeType === 'option') {
            const timer = setTimeout(async () => {
                try {
                    const { price } = await getLivePrice(t);
                    if (price) {
                        setOptionData(prev => ({
                            ...prev,
                            underlying_price_at_entry: price.toFixed(2)
                        }));
                    }
                } catch (err) {
                    console.error("Option underlying fetch failed", err);
                }
            }, 800);
            return () => clearTimeout(timer);
        }
    }, [optionData.ticker, tradeType]);

    const handleBuyChange = (e) => {
        const { name, value } = e.target;

        if (name === 'total_value') {
            setBuyData(prev => {
                const newData = { ...prev, [name]: value };
                if (value && prev.shares) {
                    newData.price_per_share = (parseFloat(value) / parseFloat(prev.shares)).toFixed(2);
                } else if (value && prev.price_per_share) {
                    newData.shares = (parseFloat(value) / parseFloat(prev.price_per_share)).toFixed(3);
                }
                return newData;
            });
        } else if (name === 'shares') {
            setBuyData(prev => {
                const newData = { ...prev, [name]: value };
                if (value && prev.price_per_share) {
                    newData.total_value = (parseFloat(value) * parseFloat(prev.price_per_share)).toFixed(2);
                } else if (value && prev.total_value) {
                    newData.price_per_share = (parseFloat(prev.total_value) / parseFloat(value)).toFixed(2);
                }
                return newData;
            });
        } else if (name === 'price_per_share') {
            setBuyData(prev => {
                const newData = { ...prev, [name]: value };
                if (value && prev.shares) {
                    newData.total_value = (parseFloat(value) * parseFloat(prev.shares)).toFixed(2);
                } else if (value && prev.total_value) {
                    newData.shares = (parseFloat(prev.total_value) / parseFloat(value)).toFixed(3);
                }
                return newData;
            });
        } else {
            setBuyData(prev => ({ ...prev, [name]: value }));
        }
    };

    const handleSellChange = (e) => {
        const { name, value } = e.target;

        if (name === 'holding_id') {
            // Find in stocks or options
            const holding = holdings.find(h => h.id === parseInt(value)) || openOptions.find(o => o.id === parseInt(value));
            if (holding) {
                setSellData(prev => ({
                    ...prev,
                    holding_id: value,
                    ticker: holding.ticker,
                    max_shares: holding.quantity || holding.shares,
                    shares: (holding.quantity || holding.shares || 0).toString(), // Default to full sell
                    total_value: holding.current_price ? ((holding.quantity || holding.shares) * holding.current_price).toFixed(2) : '',
                    price_per_share: holding.current_price ? holding.current_price.toFixed(2) : ''
                }));

                // If price not in holding, fetch live
                if (!holding.current_price) {
                    getLivePrice(holding.ticker).then(({ price }) => {
                        if (price) {
                            setSellData(prev => ({
                                ...prev,
                                price_per_share: price.toFixed(2),
                                total_value: prev.shares ? (parseFloat(prev.shares) * price).toFixed(2) : ''
                            }));
                        }
                    });
                }
            }
        } else if (name === 'total_value') {
            setSellData(prev => {
                const newData = { ...prev, [name]: value };
                if (value && prev.shares) {
                    newData.price_per_share = (parseFloat(value) / parseFloat(prev.shares)).toFixed(2);
                } else if (value && prev.price_per_share) {
                    newData.shares = (parseFloat(value) / parseFloat(prev.price_per_share)).toFixed(3);
                }
                return newData;
            });
        } else if (name === 'shares') {
            setSellData(prev => {
                const newData = { ...prev, [name]: value };
                if (value && prev.price_per_share) {
                    newData.total_value = (parseFloat(value) * parseFloat(prev.price_per_share)).toFixed(2);
                } else if (value && prev.total_value) {
                    newData.price_per_share = (parseFloat(prev.total_value) / parseFloat(value)).toFixed(2);
                }
                return newData;
            });
        } else if (name === 'price_per_share') {
            setSellData(prev => {
                const newData = { ...prev, [name]: value };
                if (value && prev.shares) {
                    newData.total_value = (parseFloat(value) * parseFloat(prev.shares)).toFixed(2);
                } else if (value && prev.total_value) {
                    newData.shares = (parseFloat(prev.total_value) / parseFloat(value)).toFixed(3);
                }
                return newData;
            });
        } else {
            setSellData(prev => ({ ...prev, [name]: value }));
        }
    };

    const handleOptionChange = (e) => {
        const { name, value } = e.target;
        setOptionData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();

        if (tradeType === 'buy') {
            onSubmitStock({
                ticker: buyData.ticker.toUpperCase(),
                action: 'buy',
                quantity: parseFloat(buyData.shares),
                price_per_unit: parseFloat(buyData.price_per_share),
                total_amount: parseFloat(buyData.shares) * parseFloat(buyData.price_per_share),
                trade_date: buyData.trade_date,
                skip_cash_update: buyData.isGrant,
            });
        } else if (tradeType === 'sell') {
            // Determine if it's a stock or option based on holding_id
            const isOption = openOptions.some(o => o.id === parseInt(sellData.holding_id));
            onSubmitStock({
                ticker: sellData.ticker.toUpperCase(),
                action: 'sell',
                quantity: parseFloat(sellData.shares),
                price_per_unit: parseFloat(sellData.price_per_share),
                total_amount: parseFloat(sellData.shares) * parseFloat(sellData.price_per_share),
                trade_date: sellData.trade_date,
                asset_type: isOption ? 'option' : 'stock',
                asset_id: parseInt(sellData.holding_id),
                skip_cash_update: sellData.isGrant,
            });
        } else {
            const basePayload = {
                ticker: optionData.ticker.toUpperCase(),
                strategy_type: optionData.strategy_type,
                expiration_date: optionData.expiration_date,
                quantity: parseInt(optionData.quantity),
                price_per_unit: parseFloat(optionData.premium_paid) / parseInt(optionData.quantity),
                total_amount: parseFloat(optionData.premium_paid),
                action: optionData.action || 'buy',
                premium_paid: parseFloat(optionData.premium_paid),
                underlying_price: optionData.underlying_price_at_entry ? parseFloat(optionData.underlying_price_at_entry) : null,
                underlying_price_at_entry: optionData.underlying_price_at_entry ? parseFloat(optionData.underlying_price_at_entry) : null,
                trade_date: optionData.trade_date,
                notes: optionData.notes || null,
                skip_cash_update: optionData.isGrant,
            };

            switch (optionData.strategy_type) {
                case 'vertical_spread':
                    basePayload.vertical_spread = {
                        direction: optionData.direction,
                        low_strike: parseFloat(optionData.low_strike),
                        high_strike: parseFloat(optionData.high_strike),
                    };
                    break;
                case 'leap':
                    basePayload.leap = {
                        strike: parseFloat(optionData.strike),
                        option_type: optionData.option_type,
                        action: optionData.action,
                    };
                    break;
                case 'naked_option':
                    basePayload.naked_option = {
                        strike: parseFloat(optionData.strike),
                        option_type: optionData.option_type,
                    };
                    break;
                case 'synthetic_covered_call':
                    basePayload.synthetic_covered_call = {
                        leap_strike: parseFloat(optionData.leap_strike),
                        short_call_strike: parseFloat(optionData.short_call_strike),
                    };
                    break;
            }
            onSubmitOption(basePayload);
        }

        // Reset forms
        setBuyData({ ticker: '', shares: '', price_per_share: '', total_value: '', trade_date: today, isGrant: false });
        setSellData({ holding_id: '', ticker: '', shares: '', price_per_share: '', total_value: '', trade_date: today, max_shares: 0, isGrant: false });
        onClose();
    };

    const renderStrategyFields = () => {
        switch (optionData.strategy_type) {
            case 'vertical_spread':
                return (
                    <div className="grid grid-cols-3 gap-3">
                        <div>
                            <Label>Direction</Label>
                            <Select name="direction" value={optionData.direction} onChange={handleOptionChange}>
                                <option value="bullish">Bullish</option>
                                <option value="bearish">Bearish</option>
                            </Select>
                        </div>
                        <div>
                            <Label>Low Strike</Label>
                            <Input type="number" step="0.5" name="low_strike" value={optionData.low_strike} onChange={handleOptionChange} placeholder="130" required />
                        </div>
                        <div>
                            <Label>High Strike</Label>
                            <Input type="number" step="0.5" name="high_strike" value={optionData.high_strike} onChange={handleOptionChange} placeholder="150" required />
                        </div>
                    </div>
                );
            case 'leap':
                return (
                    <div className="grid grid-cols-3 gap-3">
                        <div>
                            <Label>Strike</Label>
                            <Input type="number" step="0.5" name="strike" value={optionData.strike} onChange={handleOptionChange} placeholder="150" required />
                        </div>
                        <div>
                            <Label>Type</Label>
                            <Select name="option_type" value={optionData.option_type} onChange={handleOptionChange}>
                                <option value="call">Call</option>
                                <option value="put">Put</option>
                            </Select>
                        </div>
                        <div>
                            <Label>Action</Label>
                            <Select name="action" value={optionData.action} onChange={handleOptionChange}>
                                <option value="buy">Buy</option>
                                <option value="sell">Sell</option>
                            </Select>
                        </div>
                    </div>
                );
            case 'naked_option':
                return (
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <Label>Strike</Label>
                            <Input type="number" step="0.5" name="strike" value={optionData.strike} onChange={handleOptionChange} placeholder="180" required />
                        </div>
                        <div>
                            <Label>Type</Label>
                            <Select name="option_type" value={optionData.option_type} onChange={handleOptionChange}>
                                <option value="call">Call</option>
                                <option value="put">Put</option>
                            </Select>
                        </div>
                    </div>
                );
            case 'synthetic_covered_call':
                return (
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <Label>LEAP Strike</Label>
                            <Input type="number" step="0.5" name="leap_strike" value={optionData.leap_strike} onChange={handleOptionChange} placeholder="100" required />
                        </div>
                        <div>
                            <Label>Short Call Strike</Label>
                            <Input type="number" step="0.5" name="short_call_strike" value={optionData.short_call_strike} onChange={handleOptionChange} placeholder="150" required />
                        </div>
                    </div>
                );
            default:
                return null;
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Trade" className="max-w-xl">
            <form onSubmit={handleSubmit} className="space-y-4">
                {/* Trade Type Selector - 3 tabs */}
                <div className="flex gap-1 p-1 bg-muted rounded-lg">
                    {[
                        { value: 'buy', label: 'Buy Stock' },
                        { value: 'sell', label: 'Sell Position' },
                        { value: 'option', label: 'Options' },
                    ].map(t => (
                        <button
                            key={t.value}
                            type="button"
                            onClick={() => setTradeType(t.value)}
                            className={`flex-1 py-2 px-3 rounded-md text-sm font-medium transition-colors ${tradeType === t.value
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground'
                                }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {/* Buy Stock Form */}
                {tradeType === 'buy' && (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <Label>Ticker</Label>
                                <Input name="ticker" value={buyData.ticker} onChange={handleBuyChange} placeholder="AAPL" autoFocus required />
                            </div>
                            <div>
                                <Label>Trade Date</Label>
                                <Input type="date" name="trade_date" value={buyData.trade_date} onChange={handleBuyChange} />
                            </div>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <Label>Shares</Label>
                                <Input type="number" step="0.001" name="shares" value={buyData.shares} onChange={handleBuyChange} placeholder="10" required />
                            </div>
                            <div>
                                <Label>Price per Share</Label>
                                <Input type="number" step="0.01" name="price_per_share" value={buyData.price_per_share} onChange={handleBuyChange} placeholder="150.00" required />
                            </div>
                            <div>
                                <Label>Total Value</Label>
                                <Input type="number" step="0.01" name="total_value" value={buyData.total_value} onChange={handleBuyChange} placeholder="1500.00" required />
                            </div>
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                            <input
                                type="checkbox"
                                id="buy_is_grant"
                                checked={buyData.isGrant}
                                onChange={(e) => setBuyData(prev => ({ ...prev, isGrant: e.target.checked }))}
                                className="h-4 w-4 rounded border-border"
                            />
                            <Label htmlFor="buy_is_grant" className="text-sm text-muted-foreground cursor-pointer">
                                Stock/Option Grant (don't update cash)
                            </Label>
                        </div>
                    </>
                )}

                {/* Sell Position Form */}
                {tradeType === 'sell' && (
                    <>
                        {loadingHoldings ? (
                            <div className="text-center py-4 text-muted-foreground">Loading holdings...</div>
                        ) : (holdings.length === 0 && openOptions.length === 0) ? (
                            <div className="text-center py-4 text-muted-foreground">No positions to sell</div>
                        ) : (
                            <>
                                <div>
                                    <Label>Select Position to Sell</Label>
                                    <Select name="holding_id" value={sellData.holding_id} onChange={handleSellChange} required>
                                        <option value="">-- Select a position --</option>
                                        {holdings.length > 0 && (
                                            <optgroup label="Stocks">
                                                {holdings.map(h => (
                                                    <option key={h.id} value={h.id}>
                                                        {h.ticker} - {(h.quantity || 0).toFixed(3)} shares
                                                    </option>
                                                ))}
                                            </optgroup>
                                        )}
                                        {openOptions.length > 0 && (
                                            <optgroup label="Options">
                                                {openOptions.map(o => (
                                                    <option key={o.id} value={o.id}>
                                                        {o.display_name || o.ticker} (x{o.quantity})
                                                    </option>
                                                ))}
                                            </optgroup>
                                        )}
                                    </Select>
                                </div>
                                {sellData.ticker && (
                                    <>
                                        <div className="grid grid-cols-3 gap-3">
                                            <div>
                                                <Label>Shares (Max: {sellData.max_shares.toFixed(3)})</Label>
                                                <Input
                                                    type="number"
                                                    step="0.001"
                                                    name="shares"
                                                    value={sellData.shares}
                                                    onChange={handleSellChange}
                                                    placeholder={sellData.max_shares.toString()}
                                                    max={sellData.max_shares}
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <Label>Sale Price</Label>
                                                <Input type="number" step="0.01" name="price_per_share" value={sellData.price_per_share} onChange={handleSellChange} placeholder="175.00" required />
                                            </div>
                                            <div>
                                                <Label>Total Proceeds</Label>
                                                <Input type="number" step="0.01" name="total_value" value={sellData.total_value} onChange={handleSellChange} placeholder="1750.00" required />
                                            </div>
                                        </div>
                                        <div>
                                            <Label>Sale Date</Label>
                                            <Input type="date" name="trade_date" value={sellData.trade_date} onChange={handleSellChange} />
                                        </div>
                                    </>
                                )}
                            </>
                        )}
                    </>
                )}

                {/* Options Form */}
                {tradeType === 'option' && (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <Label>Ticker</Label>
                                <Input name="ticker" value={optionData.ticker} onChange={handleOptionChange} placeholder="AMZN" required />
                            </div>
                            <div>
                                <Label>Strategy Type</Label>
                                <Select name="strategy_type" value={optionData.strategy_type} onChange={handleOptionChange}>
                                    {STRATEGY_TYPES.map(st => (
                                        <option key={st.value} value={st.value}>{st.label}</option>
                                    ))}
                                </Select>
                            </div>
                        </div>
                        {renderStrategyFields()}
                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <Label>Expiration</Label>
                                <Input type="date" name="expiration_date" value={optionData.expiration_date} onChange={handleOptionChange} required />
                            </div>
                            <div>
                                <Label>Quantity</Label>
                                <Input type="number" name="quantity" value={optionData.quantity} onChange={handleOptionChange} min="1" required />
                            </div>
                            <div>
                                <Label>Premium ($)</Label>
                                <Input type="number" step="0.01" name="premium_paid" value={optionData.premium_paid} onChange={handleOptionChange} placeholder="500" required />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <Label>Underlying Price</Label>
                                <Input type="number" step="0.01" name="underlying_price_at_entry" value={optionData.underlying_price_at_entry} onChange={handleOptionChange} placeholder="175.50" />
                            </div>
                            <div>
                                <Label>Trade Date</Label>
                                <Input type="date" name="trade_date" value={optionData.trade_date} onChange={handleOptionChange} />
                            </div>
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                            <input
                                type="checkbox"
                                id="option_is_grant"
                                checked={optionData.isGrant}
                                onChange={(e) => setOptionData(prev => ({ ...prev, isGrant: e.target.checked }))}
                                className="h-4 w-4 rounded border-border"
                            />
                            <Label htmlFor="option_is_grant" className="text-sm text-muted-foreground cursor-pointer">
                                Option Grant (don't update cash)
                            </Label>
                        </div>
                    </>
                )}

                <div className="flex justify-end gap-3 pt-4">
                    <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                    <Button
                        type="submit"
                        disabled={tradeType === 'sell' && (!sellData.ticker || holdings.length === 0)}
                    >
                        {tradeType === 'buy' && 'Buy Shares'}
                        {tradeType === 'sell' && 'Sell Shares'}
                        {tradeType === 'option' && 'Add Strategy'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
