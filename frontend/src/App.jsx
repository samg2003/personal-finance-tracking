import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import { LayoutDashboard, TrendingUp, Target, Calendar, Briefcase, Settings as SettingsIcon, PieChart, Activity } from 'lucide-react';
import Dashboard from './pages/Dashboard';
import Trades from './pages/Trades';
import Snapshots from './pages/Snapshots';
import Allocations from './pages/Allocations';
import Performance from './pages/Performance';
import Settings from './pages/Settings';
import { cn } from './lib/utils';

const NAV_ITEMS = [
    { path: '/', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/performance', label: 'Performance', icon: Activity },
    { path: '/allocations', label: 'Allocation', icon: PieChart },
    { path: '/trades', label: 'Trades', icon: TrendingUp },
    { path: '/snapshots', label: 'Snapshots', icon: Calendar },
    { path: '/settings', label: 'Settings', icon: SettingsIcon },
];

function Sidebar() {
    return (
        <aside className="fixed left-0 top-0 h-screen w-64 bg-card border-r border-border flex flex-col">
            {/* Logo */}
            <div className="p-6 border-b border-border">
                <h1 className="text-xl font-bold gradient-text">Portfolio Tracker</h1>
            </div>

            {/* Navigation */}
            <nav className="flex-1 p-4 space-y-1">
                {NAV_ITEMS.map((item) => (
                    <NavLink
                        key={item.path}
                        to={item.path}
                        className={({ isActive }) =>
                            cn(
                                'flex items-center gap-3 px-4 py-3 rounded-lg transition-colors',
                                isActive
                                    ? 'bg-primary/20 text-primary'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            )
                        }
                    >
                        <item.icon className="h-5 w-5" />
                        <span>{item.label}</span>
                    </NavLink>
                ))}
            </nav>

            {/* Footer */}
            <div className="p-4 border-t border-border">
                <div className="text-xs text-muted-foreground text-center">
                    Data stored locally in SQLite
                </div>
            </div>
        </aside>
    );
}

function App() {
    return (
        <BrowserRouter>
            <div className="min-h-screen bg-background">
                <Sidebar />
                <main className="ml-64 p-8">
                    <Routes>
                        <Route path="/" element={<Dashboard />} />
                        <Route path="/performance" element={<Performance />} />
                        <Route path="/allocations" element={<Allocations />} />
                        <Route path="/trades" element={<Trades />} />
                        <Route path="/snapshots" element={<Snapshots />} />
                        <Route path="/settings" element={<Settings />} />
                    </Routes>
                </main>
            </div>
        </BrowserRouter>
    );
}

export default App;
