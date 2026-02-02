import { useState } from 'react';
import { Button } from './ui/Button';
import { Input, Label, Textarea } from './ui/Input';
import { Modal } from './ui/Modal';
import { formatCurrency } from '@/lib/utils';

export function SnapshotForm({ isOpen, onClose, onSubmit, prefillData }) {
    const today = new Date().toISOString().split('T')[0];

    const [formData, setFormData] = useState({
        snapshot_date: prefillData?.snapshot_date || today,
        total_stocks_value: prefillData?.total_stocks_value || 0,
        total_options_value: prefillData?.total_options_value || 0,
        total_bonds_value: prefillData?.total_bonds_value || 0,
        cash_balance: prefillData?.cash_balance || 0,
        notes: '',
    });

    const handleChange = (e) => {
        const { name, value, type } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'number' ? parseFloat(value) || 0 : value,
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        onSubmit(formData);
        onClose();
    };

    const totalValue =
        formData.total_stocks_value +
        formData.total_options_value +
        formData.total_bonds_value +
        formData.cash_balance;

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Monthly Snapshot" className="max-w-lg">
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <Label htmlFor="snapshot_date">Snapshot Date</Label>
                    <Input
                        type="date"
                        name="snapshot_date"
                        value={formData.snapshot_date}
                        onChange={handleChange}
                    />
                </div>

                <div className="space-y-3">
                    <div>
                        <div className="flex justify-between items-center mb-1">
                            <Label htmlFor="total_stocks_value">Stocks Value</Label>
                            {prefillData?.stocks_auto_calculated && (
                                <span className="text-xs text-muted-foreground">Auto-calculated from live prices</span>
                            )}
                        </div>
                        <Input
                            type="number"
                            step="0.01"
                            name="total_stocks_value"
                            value={formData.total_stocks_value}
                            onChange={handleChange}
                        />
                    </div>

                    <div>
                        <Label htmlFor="total_options_value">Options Value</Label>
                        <Input
                            type="number"
                            step="0.01"
                            name="total_options_value"
                            value={formData.total_options_value}
                            onChange={handleChange}
                            placeholder="Enter current options value"
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                            Manually enter the current total value of your options positions
                        </p>
                    </div>

                    <div>
                        <Label htmlFor="total_bonds_value">SPAXX / Money Market</Label>
                        <Input
                            type="number"
                            step="0.01"
                            name="total_bonds_value"
                            value={formData.total_bonds_value}
                            onChange={handleChange}
                        />
                    </div>

                    <div>
                        <Label htmlFor="cash_balance">Cash Balance</Label>
                        <Input
                            type="number"
                            step="0.01"
                            name="cash_balance"
                            value={formData.cash_balance}
                            onChange={handleChange}
                        />
                    </div>
                </div>

                <div className="p-4 bg-gradient-to-r from-primary/20 to-purple-500/20 rounded-lg border border-primary/30">
                    <div className="flex justify-between items-center">
                        <span className="text-sm font-medium">Total Portfolio Value</span>
                        <span className="text-2xl font-bold gradient-text">{formatCurrency(totalValue)}</span>
                    </div>
                </div>

                <div>
                    <Label htmlFor="notes">Notes (optional)</Label>
                    <Textarea
                        name="notes"
                        value={formData.notes}
                        onChange={handleChange}
                        placeholder="Any notes about this snapshot..."
                        rows={2}
                    />
                </div>

                <div className="flex justify-end gap-3 pt-4">
                    <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                    <Button type="submit">Save Snapshot</Button>
                </div>
            </form>
        </Modal>
    );
}
