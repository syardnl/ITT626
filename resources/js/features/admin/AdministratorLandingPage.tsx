import { ArrowUpRight, Building2, HardHat, ScrollText, Tag, Timer, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '../../components/ui';

const tiles: { to: string; title: string; body: string; icon: LucideIcon; tone: string; chip: string }[] = [
    { to: '/admin/users', title: 'Accounts', body: 'Residents, managers, technicians and administrators', icon: Users, tone: 'bg-ink-900 text-white', chip: 'bg-white/12' },
    { to: '/admin/locations', title: 'Locations', body: 'Blocks, floors, units and common areas', icon: Building2, tone: 'bg-brand-200 text-ink-900', chip: 'bg-white' },
    { to: '/admin/categories', title: 'Categories', body: 'Problem categories with their default priorities', icon: Tag, tone: 'bg-lime text-ink-900', chip: 'bg-white' },
    { to: '/admin/sla-targets', title: 'SLA targets', body: 'Response and resolution times per priority', icon: Timer, tone: 'bg-ink-50 text-ink-900', chip: 'bg-white' },
    { to: '/admin/technicians', title: 'Technicians', body: 'Skills, availability and maximum tasks', icon: HardHat, tone: 'bg-ink-50 text-ink-900', chip: 'bg-white' },
    { to: '/admin/audit-logs', title: 'Audit log', body: 'Every recorded change, newest first', icon: ScrollText, tone: 'bg-ink-50 text-ink-900', chip: 'bg-white' },
];

/** The Administrator's home (pen.dev "Admin · Home"): one tile per part of the system setup. */
export function AdministratorLandingPage() {
    return (
        <section className="space-y-5">
            <PageHeader title="System setup" subtitle="Manage who can sign in, where problems happen, and how fast they must be handled." />
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {tiles.map(({ to, title, body, icon: Icon, tone, chip }) => (
                    <li key={to}>
                        <Link to={to} className={`group flex min-h-64 flex-col justify-between rounded-xl p-7 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 ${tone}`}>
                            <span className="flex items-start justify-between">
                                <span className={`flex size-13 items-center justify-center rounded-xl ${chip}`}>
                                    <Icon aria-hidden="true" className="size-6" strokeWidth={1.75} />
                                </span>
                                <ArrowUpRight aria-hidden="true" className="size-6 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={1.75} />
                            </span>
                            <span>
                                <span className="block text-3xl font-light group-hover:underline">{title}</span>
                                <span className="mt-2 block text-sm opacity-80">{body}</span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
