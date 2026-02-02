import { useState } from 'react';
import { Button } from './ui/Button';
import { Input, Label, Select } from './ui/Input';
import { Modal } from './ui/Modal';

export function TradeForm({ isOpen, onClose, onSubmit }) {
    const today = new Date().toISOString().split('T')[0];

    const [formData, setFormData] = useState({
        ticker: '',
        action: 'buy',
        shares: '',
        price_per_share: '',
        trade_date: today,
        notes: '',
    });

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();

        onSubmit({
            ticker: formData.ticker.toUpperCase(),
            action: formData.action,
            shares: parseFloat(formData.shares),
            price_per_share: parseFloat(formData.price_per_share),
            trade_date: formData.trade_date,
            notes: formData.notes || null,
        });

        // Reset form
        setFormData({
            ticker: '',
            action: 'buy',
            shares: '',
            price_per_share: '',
            trade_date: today,
            notes: '',
        });
        onClose();
    };

    const totalAmount = formData.shares && formData.price_per_share
        ? (parseFloat(formData.shares) * parseFloat(formData.price_per_share)).toFixed(2)
        : '0.00';

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Add Stock Trade">
            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <Label htmlFor="ticker">Ticker</Label>
                        <Input
                            name="ticker"
                            value={formData.ticker}
                            onChange={handleChange}
                            placeholder="AAPL"
                            required
                        />
                    </div>
                    <div>
                        <Label htmlFor="action">Action</Label>
                        <Select name="action" value={formData.action} onChange={handleChange}>
                            <option value="buy">Buy</option>
                            <option value="sell">Sell</option>
                        </Select>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <Label htmlFor="shares">Shares</Label>
                        <Input
                            type="number"
                            step="0.001"
                            name="shares"
                            value={formData.shares}
                            onChange={handleChange}
                            placeholder="100"
                            required
                        />
                    </div>
                    <div>
                        <Label htmlFor="price_per_share">Price per Share</Label>
                        <Input
                            type="number"
                            step="0.01"
                            name="price_per_share"
                            value={formData.price_per_share}
                            onChange={handleChange}
                            placeholder="150.00"
                            required
                        />
                    </div>
                </div>

                <div>
                    <Label htmlFor="trade_date">Trade Date</Label>
                    <Input
                        type="date"
                        name="trade_date"
                        value={formData.trade_date}
                        onChange={handleChange}
                    />
                </div>

                <div className="p-3 bg-muted rounded-md">
                    <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Total Amount:</span>
                        <span className="font-semibold">${totalAmount}</span>
                    </div>
                </div>

                <div className="flex justify-end gap-3 pt-4">
                    <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                    <Button type="submit">
                        {formData.action === 'buy' ? 'Buy' : 'Sell'} Shares
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
