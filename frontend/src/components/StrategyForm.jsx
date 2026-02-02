import { useState } from 'react';
import { Button } from './ui/Button';
import { Input, Label, Select, Textarea } from './ui/Input';
import { Modal } from './ui/Modal';

const STRATEGY_TYPES = [
    { value: 'vertical_spread', label: 'Vertical Spread' },
    { value: 'leap', label: 'LEAP' },
    { value: 'naked_option', label: 'Naked Call/Put' },
    { value: 'synthetic_covered_call', label: 'Synthetic Covered Call' },
];

export function StrategyForm({ isOpen, onClose, onSubmit }) {
    const today = new Date().toISOString().split('T')[0];

    const [formData, setFormData] = useState({
        ticker: '',
        strategy_type: 'vertical_spread',
        expiration_date: '',
        quantity: 1,
        premium_paid: '',
        underlying_price_at_entry: '',
        entry_date: today,
        notes: '',
        // Strategy-specific fields
        direction: 'bullish',
        low_strike: '',
        high_strike: '',
        strike: '',
        option_type: 'call',
        action: 'buy',
        leap_strike: '',
        short_call_strike: '',
    });

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();

        const basePayload = {
            ticker: formData.ticker.toUpperCase(),
            strategy_type: formData.strategy_type,
            expiration_date: formData.expiration_date,
            quantity: parseInt(formData.quantity),
            premium_paid: parseFloat(formData.premium_paid),
            underlying_price_at_entry: formData.underlying_price_at_entry ? parseFloat(formData.underlying_price_at_entry) : null,
            entry_date: formData.entry_date,
            notes: formData.notes || null,
        };

        // Add strategy-specific details
        switch (formData.strategy_type) {
            case 'vertical_spread':
                basePayload.vertical_spread = {
                    direction: formData.direction,
                    low_strike: parseFloat(formData.low_strike),
                    high_strike: parseFloat(formData.high_strike),
                };
                break;
            case 'leap':
                basePayload.leap = {
                    strike: parseFloat(formData.strike),
                    option_type: formData.option_type,
                    action: formData.action,
                };
                break;
            case 'naked_option':
                basePayload.naked_option = {
                    strike: parseFloat(formData.strike),
                    option_type: formData.option_type,
                };
                break;
            case 'synthetic_covered_call':
                basePayload.synthetic_covered_call = {
                    leap_strike: parseFloat(formData.leap_strike),
                    short_call_strike: parseFloat(formData.short_call_strike),
                };
                break;
        }

        onSubmit(basePayload);
        onClose();
    };

    const renderStrategyFields = () => {
        switch (formData.strategy_type) {
            case 'vertical_spread':
                return (
                    <>
                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <Label htmlFor="direction">Direction</Label>
                                <Select name="direction" value={formData.direction} onChange={handleChange}>
                                    <option value="bullish">Bullish</option>
                                    <option value="bearish">Bearish</option>
                                </Select>
                            </div>
                            <div>
                                <Label htmlFor="low_strike">Low Strike</Label>
                                <Input
                                    type="number"
                                    step="0.5"
                                    name="low_strike"
                                    value={formData.low_strike}
                                    onChange={handleChange}
                                    placeholder="130"
                                    required
                                />
                            </div>
                            <div>
                                <Label htmlFor="high_strike">High Strike</Label>
                                <Input
                                    type="number"
                                    step="0.5"
                                    name="high_strike"
                                    value={formData.high_strike}
                                    onChange={handleChange}
                                    placeholder="150"
                                    required
                                />
                            </div>
                        </div>
                    </>
                );

            case 'leap':
                return (
                    <>
                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <Label htmlFor="strike">Strike</Label>
                                <Input
                                    type="number"
                                    step="0.5"
                                    name="strike"
                                    value={formData.strike}
                                    onChange={handleChange}
                                    placeholder="150"
                                    required
                                />
                            </div>
                            <div>
                                <Label htmlFor="option_type">Type</Label>
                                <Select name="option_type" value={formData.option_type} onChange={handleChange}>
                                    <option value="call">Call</option>
                                    <option value="put">Put</option>
                                </Select>
                            </div>
                            <div>
                                <Label htmlFor="action">Action</Label>
                                <Select name="action" value={formData.action} onChange={handleChange}>
                                    <option value="buy">Buy</option>
                                    <option value="sell">Sell</option>
                                </Select>
                            </div>
                        </div>
                    </>
                );

            case 'naked_option':
                return (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <Label htmlFor="strike">Strike</Label>
                                <Input
                                    type="number"
                                    step="0.5"
                                    name="strike"
                                    value={formData.strike}
                                    onChange={handleChange}
                                    placeholder="180"
                                    required
                                />
                            </div>
                            <div>
                                <Label htmlFor="option_type">Type</Label>
                                <Select name="option_type" value={formData.option_type} onChange={handleChange}>
                                    <option value="call">Call</option>
                                    <option value="put">Put</option>
                                </Select>
                            </div>
                        </div>
                    </>
                );

            case 'synthetic_covered_call':
                return (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <Label htmlFor="leap_strike">LEAP Strike</Label>
                                <Input
                                    type="number"
                                    step="0.5"
                                    name="leap_strike"
                                    value={formData.leap_strike}
                                    onChange={handleChange}
                                    placeholder="100"
                                    required
                                />
                            </div>
                            <div>
                                <Label htmlFor="short_call_strike">Short Call Strike</Label>
                                <Input
                                    type="number"
                                    step="0.5"
                                    name="short_call_strike"
                                    value={formData.short_call_strike}
                                    onChange={handleChange}
                                    placeholder="150"
                                    required
                                />
                            </div>
                        </div>
                    </>
                );

            default:
                return null;
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Add Options Strategy" className="max-w-xl">
            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <Label htmlFor="ticker">Ticker</Label>
                        <Input
                            name="ticker"
                            value={formData.ticker}
                            onChange={handleChange}
                            placeholder="AMZN"
                            required
                        />
                    </div>
                    <div>
                        <Label htmlFor="strategy_type">Strategy Type</Label>
                        <Select name="strategy_type" value={formData.strategy_type} onChange={handleChange}>
                            {STRATEGY_TYPES.map(st => (
                                <option key={st.value} value={st.value}>{st.label}</option>
                            ))}
                        </Select>
                    </div>
                </div>

                {/* Strategy-specific fields */}
                {renderStrategyFields()}

                <div className="grid grid-cols-3 gap-3">
                    <div>
                        <Label htmlFor="expiration_date">Expiration</Label>
                        <Input
                            type="date"
                            name="expiration_date"
                            value={formData.expiration_date}
                            onChange={handleChange}
                            required
                        />
                    </div>
                    <div>
                        <Label htmlFor="quantity">Quantity</Label>
                        <Input
                            type="number"
                            name="quantity"
                            value={formData.quantity}
                            onChange={handleChange}
                            min="1"
                            required
                        />
                    </div>
                    <div>
                        <Label htmlFor="premium_paid">Premium ($)</Label>
                        <Input
                            type="number"
                            step="0.01"
                            name="premium_paid"
                            value={formData.premium_paid}
                            onChange={handleChange}
                            placeholder="500"
                            required
                        />
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <Label htmlFor="underlying_price_at_entry">Underlying Price (optional)</Label>
                        <Input
                            type="number"
                            step="0.01"
                            name="underlying_price_at_entry"
                            value={formData.underlying_price_at_entry}
                            onChange={handleChange}
                            placeholder="175.50"
                        />
                    </div>
                    <div>
                        <Label htmlFor="entry_date">Entry Date</Label>
                        <Input
                            type="date"
                            name="entry_date"
                            value={formData.entry_date}
                            onChange={handleChange}
                        />
                    </div>
                </div>

                <div>
                    <Label htmlFor="notes">Notes (optional)</Label>
                    <Textarea
                        name="notes"
                        value={formData.notes}
                        onChange={handleChange}
                        placeholder="Additional notes..."
                        rows={2}
                    />
                </div>

                <div className="flex justify-end gap-3 pt-4">
                    <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                    <Button type="submit">Add Strategy</Button>
                </div>
            </form>
        </Modal>
    );
}
