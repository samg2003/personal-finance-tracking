import { AlertTriangle, Clock } from 'lucide-react';
import { formatDate, getExpiryClass } from '@/lib/utils';

export function ExpiryAlerts({ alerts }) {
    if (!alerts || alerts.length === 0) {
        return (
            <div className="text-center py-8 text-muted-foreground">
                <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p>No options expiring within 90 days</p>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            {alerts.map((alert) => (
                <div
                    key={alert.id}
                    className={`flex items-center justify-between p-3 rounded-lg border ${getExpiryClass(alert.days_to_expiry)}`}
                >
                    <div className="flex items-center gap-3">
                        {alert.days_to_expiry <= 7 && (
                            <AlertTriangle className="h-5 w-5 text-red-400 flex-shrink-0" />
                        )}
                        <div>
                            <div className="font-medium">{alert.ticker}</div>
                            <div className="text-sm opacity-80">{alert.display_name}</div>
                        </div>
                    </div>
                    <div className="text-right">
                        <div className="font-medium">
                            {alert.days_to_expiry} {alert.days_to_expiry === 1 ? 'day' : 'days'}
                        </div>
                        <div className="text-sm opacity-80">{formatDate(alert.expiration_date)}</div>
                    </div>
                </div>
            ))}
        </div>
    );
}
