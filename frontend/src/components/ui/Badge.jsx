import { cn } from '@/lib/utils';

export function Badge({ className, variant = 'default', children, ...props }) {
    const variants = {
        default: 'bg-primary text-primary-foreground',
        secondary: 'bg-secondary text-secondary-foreground',
        destructive: 'bg-destructive text-white',
        outline: 'border border-border text-foreground',
        success: 'bg-emerald-900/30 text-emerald-400 border border-emerald-800',
        warning: 'bg-orange-900/30 text-orange-400 border border-orange-800',
    };

    return (
        <span
            className={cn(
                'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors',
                variants[variant],
                className
            )}
            {...props}
        >
            {children}
        </span>
    );
}
