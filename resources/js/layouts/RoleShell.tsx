import { useEffect, useState, type ReactNode } from 'react';
import {
    Bell, Building2, CirclePlus, FileBarChart, ClipboardList, HardHat, HeartPulse, House, LayoutDashboard, LogOut,
    Repeat2, ScrollText, Tag, Timer, User, Users, Wrench, type LucideIcon,
} from 'lucide-react';
import { Navigate, NavLink, Outlet } from 'react-router';
import { NotificationBell } from '../components/NotificationBell';
import { DarkCallout, Person } from '../components/ui';
import { api, propertyTimeZone, roleLabel, toApiError, type Account, type Role, type TechnicianTaskGroups } from '../lib/api';
import { landingPath, useAuth } from '../lib/auth';

interface NavItem { to: string; label: string; icon: LucideIcon }

/** Section links per role, in the order the pen.dev sidebar shows them. */
const navigation: Record<Role, NavItem[]> = {
    resident: [
        { to: '/resident', label: 'Home', icon: House },
        { to: '/resident/complaints/new', label: 'Report a problem', icon: CirclePlus },
        { to: '/resident/complaints', label: 'My complaints', icon: ClipboardList },
        { to: '/resident/notifications', label: 'Notifications', icon: Bell },
    ],
    manager: [
        { to: '/manager', label: 'Home', icon: LayoutDashboard },
        { to: '/manager/complaints', label: 'Complaints', icon: ClipboardList },
        { to: '/manager/technicians', label: 'Technicians', icon: HardHat },
        { to: '/manager/recurring', label: 'Recurring problems', icon: Repeat2 },
        { to: '/manager/health', label: 'Health scores', icon: HeartPulse },
        { to: '/manager/reports', label: 'Reports', icon: FileBarChart },
        { to: '/manager/notifications', label: 'Notifications', icon: Bell },
    ],
    technician: [
        { to: '/technician', label: 'Home', icon: Wrench },
        { to: '/technician/profile', label: 'My profile', icon: User },
        { to: '/technician/notifications', label: 'Notifications', icon: Bell },
    ],
    administrator: [
        { to: '/admin', label: 'Home', icon: House },
        { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/admin/complaints', label: 'Complaints', icon: ClipboardList },
        { to: '/admin/users', label: 'Accounts', icon: Users },
        { to: '/admin/locations', label: 'Locations', icon: Building2 },
        { to: '/admin/categories', label: 'Categories', icon: Tag },
        { to: '/admin/sla-targets', label: 'SLA targets', icon: Timer },
        { to: '/admin/technicians', label: 'Technicians', icon: HardHat },
        { to: '/admin/health', label: 'Health scores', icon: HeartPulse },
        { to: '/admin/audit-logs', label: 'Audit log', icon: ScrollText },
        { to: '/admin/notifications', label: 'Notifications', icon: Bell },
    ],
};

/** Guards a section of the SPA for one role and frames it as in the pen.dev design: a light sidebar card
 * with the role's dark callout under it on large screens, a top bar with scrolling links on small ones. */
export function RoleShell({ role }: { role: Role }) {
    const { account, loading, signOut } = useAuth();

    if (loading) return <FullPage>Loading…</FullPage>;
    if (!account) return <Navigate to="/login" replace />;
    if (account.role !== role) return <Navigate to={landingPath[account.role]} replace />;

    const links = navigation[role];
    const notifications = `${landingPath[role]}/notifications`;

    return (
        <div className="bg-page min-h-screen text-ink-900 lg:flex lg:gap-4 lg:p-6">
            <aside className="hidden lg:sticky lg:top-6 lg:flex lg:h-[calc(100vh-3rem)] lg:w-61 lg:shrink-0 lg:flex-col lg:gap-3.5">
                <div className="flex min-h-0 flex-1 flex-col gap-7 rounded-xl bg-ink-50 px-4 py-6">
                    <Brand />
                    <nav aria-label="Sections" className="-mx-1 flex min-h-0 flex-col gap-0.5 overflow-y-auto px-1">
                        {links.map((link) => <SideLink key={link.to} item={link} />)}
                    </nav>
                    <div className="mt-auto flex flex-col gap-3 px-1.5">
                        <p className="text-[13px] text-ink-500">Signed in</p>
                        <Person name={account.name} detail={personDetail(account)} src={account.avatar_url} />
<AvatarPicker />
                    </div>
                </div>
                <RoleCallout role={role} />
            </aside>

            <div className="min-w-0 flex-1">
                <header className="bg-ink-50 lg:hidden">
                    <div className="flex items-center justify-between gap-2 px-4 py-3">
                        <Brand />
                        <div className="flex items-center gap-1">
                            <NotificationBell to={notifications} />
                            <SignOutButton onClick={() => void signOut()} />
                        </div>
                    </div>
                    <nav aria-label="Sections" className="flex gap-1 overflow-x-auto px-2 pb-1">
                        {links.map((link) => (
                            <NavLink
                                key={link.to} to={link.to} end
                                className={({ isActive }) =>
                                    `inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm focus:outline-2 focus:outline-brand-600 ${
                                        isActive ? 'border-ink-900 font-semibold text-ink-900' : 'border-transparent text-ink-600 hover:text-ink-900'
                                    }`
                                }
                            >
                                {link.label}
                            </NavLink>
                        ))}
                    </nav>
                </header>

                <div className="hidden items-center justify-between gap-4 rounded-xl bg-ink-50 py-2 pl-6 pr-2 lg:flex">
                    <p className="text-[15px] text-ink-600">
                        <span className="text-ink-900">{greeting()}, {account.name.split(' ')[0]}</span> · {today()}
                    </p>
                    <div className="flex items-center gap-1">
                        <NotificationBell to={notifications} />
                        <SignOutButton onClick={() => void signOut()} />
                    </div>
                </div>

                <main className="mx-auto max-w-[1180px] px-4 pb-10 pt-5 md:px-6 lg:px-0 lg:pt-6">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}

function SideLink({ item }: { item: NavItem }) {
    const Icon = item.icon;
    return (
        <NavLink
            to={item.to} end
            className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] focus:outline-2 focus:outline-brand-600 ${
                    isActive ? 'bg-white font-semibold text-ink-900' : 'text-ink-900 hover:bg-white/60'
                }`
            }
        >
            <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
            {item.label}
        </NavLink>
    );
}

function Brand() {
    return (
        <div className="flex items-center gap-3 px-1.5">
            <img src="/images/ikediaman-mark.png" alt="" aria-hidden="true" className="h-11 w-auto shrink-0" />
            <span className="leading-tight">
                <span className="block text-[21px] font-bold tracking-tight text-ink-900">
                    <span className="text-brand-500">i</span>Kediaman
                </span>
                <span className="block text-[11px] text-ink-500">Apartment Maintenance</span>
            </span>
        </div>
    );
}

function personDetail(account: Account): string {
    return account.role === 'resident' && account.unit ? `Resident · ${account.unit.code}` : roleLabel[account.role];
}

/** The dark card under the sidebar: what this role most needs to know right now. */
function RoleCallout({ role }: { role: Role }) {
    if (role === 'manager') return <BreachCallout />;
    if (role === 'technician') return <TaskCallout />;
    if (role === 'administrator') {
        return <DarkCallout title="Audit log" body="Every change to accounts, locations and SLA rules is recorded." action={{ label: 'Open audit log', to: '/admin/audit-logs' }} />;
    }
    return <DarkCallout title="Emergency?" body="For fire, gas leaks or someone trapped in a lift, call the guardhouse right away. Don't wait for a report." />;
}

function BreachCallout() {
    const [breached, setBreached] = useState<number | null>(null);

    useEffect(() => {
        api.get<{ data: { kpis: { breached_open: number } } }>('/dashboard')
            .then((response) => setBreached(response.data.data.kpis.breached_open))
            .catch(() => setBreached(null));
    }, []);

    if (breached === null) return null;
    if (breached === 0) {
        return <DarkCallout title="No SLA breaches" body="Every open complaint is inside its response and resolution targets." action={{ label: 'See complaints', to: '/manager/complaints' }} />;
    }
    return (
        <DarkCallout
            title={`${breached} SLA ${breached === 1 ? 'breach' : 'breaches'}`}
            body="Some complaints are past their target. Review them first."
            action={{ label: 'Review now', to: '/manager/complaints?sla=breached' }}
        />
    );
}

function TaskCallout() {
    const [next, setNext] = useState<{ id: number; title: string; location: string; count: number } | null>(null);

    useEffect(() => {
        api.get<{ data: TechnicianTaskGroups }>('/technician/tasks')
            .then((response) => {
                const groups = response.data.data;
                const active = [...groups.in_progress, ...groups.returned, ...groups.new];
                setNext(active[0] ? { id: active[0].id, title: active[0].title, location: active[0].location.name, count: active.length } : null);
            })
            .catch(() => setNext(null));
    }, []);

    if (!next) return <DarkCallout title="No active tasks" body="New assignments from the management office appear on your home page." />;
    return (
        <DarkCallout
            title={`${next.count} active ${next.count === 1 ? 'task' : 'tasks'}`}
            body={`Next up: ${next.title} · ${next.location}.`}
            action={{ label: 'Open task', to: `/technician/complaints/${next.id}` }}
        />
    );
}

function SignOutButton({ onClick }: { onClick: () => void }) {
    return (
        <button
            type="button" onClick={onClick}
            className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-[15px] text-ink-900 hover:bg-ink-100 focus:outline-2 focus:outline-brand-600"
        >
            <LogOut aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
            Sign out
        </button>
    );
}

/** "Good morning" etc. by the hour in the Property's timezone. */
export function greeting(): string {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: propertyTimeZone }).format(new Date()));

    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function today(): string {
    return new Intl.DateTimeFormat('en-MY', { weekday: 'long', day: 'numeric', month: 'long', timeZone: propertyTimeZone }).format(new Date());
}

function FullPage({ children }: { children: ReactNode }) {
    return <div className="bg-page flex min-h-screen items-center justify-center text-ink-600">{children}</div>;
}
/** Change or remove the signed-in user's profile photo. */
function AvatarPicker() {
    const { account, setAccount } = useAuth();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function upload(file: File) {
        const form = new FormData();
        form.append('photo', file);
        setBusy(true);
        setError(null);
        try {
            const res = await api.post<{ data: Account }>('/me/avatar', form);
            setAccount(res.data.data);
        } catch (e) {
            const err = toApiError(e);
            setError(err.errors.photo?.[0] ?? err.message);
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        setBusy(true);
        try {
            const res = await api.delete<{ data: Account }>('/me/avatar');
            setAccount(res.data.data);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <label className="cursor-pointer text-brand-600 underline">
                {busy ? 'Uploading…' : 'Change photo'}
                <input
                    type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy}
                    onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ''; }}
                />
            </label>
            {account?.avatar_url && (
                <button type="button" onClick={() => void remove()} className="text-ink-600 underline">Remove</button>
            )}
            {error && <p className="w-full text-red-700">{error}</p>}
        </div>
    );
}

