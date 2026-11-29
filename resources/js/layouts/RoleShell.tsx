import type { ReactNode } from 'react';
import { Navigate, NavLink, Outlet } from 'react-router';
import { NotificationBell } from '../components/NotificationBell';
import { propertyTimeZone, roleLabel, type Role } from '../lib/api';
import { landingPath, useAuth } from '../lib/auth';

/** Section links per role; each later ticket adds its screens here. */
const navigation: Record<Role, { to: string; label: string }[]> = {
    resident: [
        { to: '/resident', label: 'Home' },
        { to: '/resident/complaints/new', label: 'Report a problem' },
        { to: '/resident/complaints', label: 'My Complaints' },
    ],
    manager: [
        { to: '/manager', label: 'Home' },
        { to: '/manager/complaints', label: 'Complaints' },
        { to: '/manager/technicians', label: 'Technicians' },
        { to: '/manager/recurring', label: 'Recurring problems' },
        { to: '/manager/health', label: 'Health scores' },
    ],
    technician: [
        { to: '/technician', label: 'Home' },
        { to: '/technician/profile', label: 'My profile' },
    ],
    administrator: [
        { to: '/admin', label: 'Home' },
        { to: '/admin/dashboard', label: 'Dashboard' },
        { to: '/admin/complaints', label: 'Complaints' },
        { to: '/admin/users', label: 'Accounts' },
        { to: '/admin/locations', label: 'Locations' },
        { to: '/admin/categories', label: 'Categories' },
        { to: '/admin/sla-targets', label: 'SLA Targets' },
        { to: '/admin/technicians', label: 'Technicians' },
        { to: '/admin/health', label: 'Health scores' },
        { to: '/admin/audit-logs', label: 'Audit log' },
    ],
};

/** Guards a section of the SPA for one role and frames it: a sidebar on large screens, a top bar with
 * scrolling links on small ones, and the patterned banner with the page sheet over it. */
export function RoleShell({ role }: { role: Role }) {
    const { account, loading, signOut } = useAuth();

    if (loading) return <FullPage>Loading…</FullPage>;
    if (!account) return <Navigate to="/login" replace />;
    if (account.role !== role) return <Navigate to={landingPath[account.role]} replace />;

    const links = navigation[role];
    const notifications = `${landingPath[role]}/notifications`;

    return (
        <div className="min-h-screen lg:flex">
            <aside className="hidden border-r border-ink-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:p-4">
                <Brand />
                <nav aria-label="Sections" className="mt-6 flex flex-col gap-1 overflow-y-auto">
                    {links.map((link) => (
                        <NavLink
                            key={link.to} to={link.to} end
                            className={({ isActive }) =>
                                `flex min-h-11 items-center rounded-lg px-3.5 text-sm focus:outline-2 focus:outline-brand-600 ${
                                    isActive ? 'bg-brand-100 font-bold text-brand-900' : 'font-medium text-ink-700 hover:bg-ink-100'
                                }`
                            }
                        >
                            {link.label}
                        </NavLink>
                    ))}
                </nav>
                <div className="mt-auto flex items-center gap-3 border-t border-ink-200 pt-4">
                    <Initials name={account.name} />
                    <div className="min-w-0 text-sm">
                        <p className="truncate font-semibold">{account.name}</p>
                        <p className="text-ink-600">{roleLabel[account.role]}</p>
                    </div>
                </div>
            </aside>

            <div className="min-w-0 flex-1">
                <header className="border-b border-ink-200 bg-white lg:hidden">
                    <div className="flex items-center justify-between gap-2 px-4 py-3">
                        <Brand />
                        <div className="flex items-center gap-2">
                            <NotificationBell to={notifications} />
                            <SignOutButton onClick={() => void signOut()} tone="plain" />
                        </div>
                    </div>
                    {links.length > 0 && (
                        <nav aria-label="Sections" className="flex gap-1 overflow-x-auto px-2">
                            {links.map((link) => (
                                <NavLink
                                    key={link.to} to={link.to} end
                                    className={({ isActive }) =>
                                        `inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium focus:outline-2 focus:outline-brand-600 ${
                                            isActive ? 'border-brand-700 text-brand-800' : 'border-transparent text-ink-600 hover:text-ink-900'
                                        }`
                                    }
                                >
                                    {link.label}
                                </NavLink>
                            ))}
                        </nav>
                    )}
                </header>

                <div className="bg-dots px-4 pb-20 pt-6 text-white md:px-8 md:pt-8">
                    <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-4">
                        <div>
                            <p className="text-sm font-semibold text-brand-200">{greeting()}, {account.name.split(' ')[0]}</p>
                            <p className="mt-1 text-brand-100">{today()} · {roleLabel[account.role]}</p>
                        </div>
                        <div className="hidden items-center gap-2 lg:flex">
                            <NotificationBell to={notifications} tone="onBrand" />
                            <SignOutButton onClick={() => void signOut()} tone="onBrand" />
                        </div>
                    </div>
                </div>

                <main className="mx-auto -mt-14 max-w-6xl px-4 pb-8 md:px-8">
                    <div className="rounded-xl bg-white p-4 shadow-sheet md:p-8">
                        <Outlet />
                    </div>
                </main>
            </div>
        </div>
    );
}

function Brand() {
    return (
        <div className="flex items-center gap-2.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-700">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
                </svg>
            </span>
            <span className="text-[15px] font-extrabold leading-tight">Apartment Maintenance</span>
        </div>
    );
}

function Initials({ name }: { name: string }) {
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join('');

    return (
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-200 text-sm font-bold text-amber-950">
            {initials}
        </span>
    );
}

function SignOutButton({ onClick, tone }: { onClick: () => void; tone: 'plain' | 'onBrand' }) {
    return (
        <button
            type="button" onClick={onClick}
            className={`min-h-11 whitespace-nowrap rounded-md border px-4 text-sm font-semibold focus:outline-2 ${
                tone === 'onBrand'
                    ? 'border-white/35 bg-white/10 text-white hover:bg-white/20 focus:outline-white'
                    : 'border-ink-300 hover:bg-ink-100 focus:outline-brand-600'
            }`}
        >
            Sign out
        </button>
    );
}

/** "Good morning" etc. by the hour in the Property's timezone. */
function greeting(): string {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: propertyTimeZone }).format(new Date()));

    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function today(): string {
    return new Intl.DateTimeFormat('en-MY', { weekday: 'long', day: 'numeric', month: 'long', timeZone: propertyTimeZone }).format(new Date());
}

function FullPage({ children }: { children: ReactNode }) {
    return <div className="flex min-h-screen items-center justify-center text-ink-600">{children}</div>;
}
