import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert } from '../../components/Alert';
import {
    api, availabilityLabel, complaintStatusLabel, formatDateTime, priorityLabel, toApiError,
    type Availability, type ComplaintStatus, type Priority,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

interface ActionComplaint {
    id: number;
    reference_no: string;
    title: string;
    status: ComplaintStatus;
    priority: Priority;
    location: { code: string; name: string };
    created_at: string;
}

interface Compliance {
    met: number;
    eligible: number;
    excluded_not_due: number;
    rate: number | null;
}

interface Dashboard {
    period: { days: number; from: string; to: string };
    kpis: { open: number; awaiting_review: number; breached_open: number; pending_verification: number; resolved_awaiting_resident: number };
    complaints_per_day: { date: string; count: number }[];
    complaints_by_category: { category_id: number | null; name: string; count: number }[];
    complaints_by_block: { block_id: number | null; name: string; count: number }[];
    sla_compliance: { response: Compliance; resolution: Compliance };
    workload: { technician_id: number; name: string; availability: Availability; active_tasks: number; max_tasks: number }[];
    cost_by_category: { category_id: number | null; name: string; total: string; currency: string }[];
    actions: {
        awaiting_review: { total: number; items: ActionComplaint[] };
        breached: { total: number; items: ActionComplaint[] };
        pending_verification: { total: number; items: ActionComplaint[] };
        open_recurring_flags: {
            total: number;
            items: { id: number; location: { code: string; name: string }; category: string; complaint_count: number; active: boolean; last_reported_at: string }[];
        };
    };
}

const ACCENT = '#1d4ed8';

const shortDay = (date: string) =>
    new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * The office dashboard (design §9): the Manager's home page. The Administrator sees the same
 * figures read-only, without links into Manager-only pages.
 */
export function DashboardPage({ readOnly = false }: { readOnly?: boolean }) {
    const { account } = useAuth();
    const [data, setData] = useState<Dashboard | null>(null);
    const [error, setError] = useState<string | null>(null);
    const complaintsPath = readOnly ? '/admin/complaints' : '/manager/complaints';

    useEffect(() => {
        api.get<{ data: Dashboard }>('/dashboard')
            .then((response) => setData(response.data.data))
            .catch((caught) => setError(toApiError(caught).message));
    }, []);

    return (
        <section className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold md:text-3xl">{readOnly ? 'Dashboard' : `Welcome, ${account?.name}`}</h1>
                {data && (
                    <p className="mt-1 text-slate-600">
                        Charts cover the last {data.period.days} days, {shortDay(data.period.from)} to {shortDay(data.period.to)}.
                        {readOnly && ' Read-only view.'}
                    </p>
                )}
            </div>
            {error && <Alert kind="error">{error}</Alert>}
            {!data && !error && <p className="text-slate-600">Loading…</p>}
            {data && (
                <>
                    <Kpis kpis={data.kpis} />
                    <div className="grid gap-4 lg:grid-cols-2">
                        <PerDayChart days={data.complaints_per_day} />
                        <Compliances compliance={data.sla_compliance} />
                        <CountBars title="By Category" rows={data.complaints_by_category} />
                        <CountBars title="By Block" rows={data.complaints_by_block} />
                        <Workload rows={data.workload} />
                        <Cost rows={data.cost_by_category} />
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                        <ComplaintList title="Awaiting review" list={data.actions.awaiting_review} basePath={complaintsPath} empty="Nothing waiting for review." />
                        <ComplaintList title="SLA breached, still open" list={data.actions.breached} basePath={complaintsPath} empty="No open Complaint has breached its SLA." />
                        <ComplaintList title="Pending Verification" list={data.actions.pending_verification} basePath={complaintsPath} empty="No work waiting for verification." />
                        <FlagList list={data.actions.open_recurring_flags} linked={!readOnly} />
                    </div>
                </>
            )}
        </section>
    );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
    return (
        <article className="rounded-md border border-slate-200 bg-white p-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <div className="mt-3">{children}</div>
        </article>
    );
}

/** A Recharts chart with its text summary; the chart itself is hidden from screen readers, which read the summary. */
function Chart({ summary, height = 220, children }: { summary: string; height?: number; children: ReactElement }) {
    return (
        <figure>
            <div aria-hidden="true" style={{ height }}>
                <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
            </div>
            <figcaption className="mt-2 text-sm text-slate-600">{summary}</figcaption>
        </figure>
    );
}

function Kpis({ kpis }: { kpis: Dashboard['kpis'] }) {
    const cards: { label: string; value: number; tone?: string }[] = [
        { label: 'Open Complaints', value: kpis.open },
        { label: 'Awaiting review', value: kpis.awaiting_review, tone: kpis.awaiting_review ? 'border-l-amber-500' : undefined },
        { label: 'Breached and still open', value: kpis.breached_open, tone: kpis.breached_open ? 'border-l-red-600' : undefined },
        { label: 'Pending Verification', value: kpis.pending_verification, tone: kpis.pending_verification ? 'border-l-blue-600' : undefined },
        { label: 'Resolved, awaiting the Resident', value: kpis.resolved_awaiting_resident },
    ];

    return (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {cards.map((card) => (
                <li key={card.label} className={`rounded-md border border-l-4 border-slate-200 bg-white p-4 ${card.tone ?? 'border-l-slate-300'}`}>
                    <p className="text-sm text-slate-600">{card.label}</p>
                    <p className="mt-1 text-3xl font-semibold tabular-nums">{card.value}</p>
                </li>
            ))}
        </ul>
    );
}

function PerDayChart({ days }: { days: Dashboard['complaints_per_day'] }) {
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const busiest = days.reduce((best, day) => (day.count > best.count ? day : best), days[0]);
    const lastWeek = days.slice(-7).reduce((sum, day) => sum + day.count, 0);
    const summary = total === 0
        ? 'No Complaints were reported in the period.'
        : `${plural(total, 'Complaint')} reported in ${days.length} days, ${lastWeek} of them in the last 7. Busiest day: ${shortDay(busiest.date)} with ${busiest.count}.`;

    return (
        <Panel title="Complaints reported per day">
            <Chart summary={summary}>
                <LineChart data={days.map((day) => ({ ...day, label: shortDay(day.date) }))} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
                    <CartesianGrid stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} interval={6} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" name="Complaints" stroke={ACCENT} strokeWidth={2} dot={false} />
                </LineChart>
            </Chart>
        </Panel>
    );
}

function CountBars({ title, rows }: { title: string; rows: { name: string; count: number }[] }) {
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const summary = total === 0
        ? 'No Complaints in the period.'
        : rows.filter((row) => row.count > 0).map((row) => `${row.name}: ${row.count}`).join('; ') + '.';

    return (
        <Panel title={`Complaints ${title.toLowerCase()}`}>
            <Chart summary={summary} height={Math.max(120, rows.length * 32)}>
                <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
                    <CartesianGrid stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                    <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Complaints" fill={ACCENT} />
                </BarChart>
            </Chart>
        </Panel>
    );
}

function Compliances({ compliance }: { compliance: Dashboard['sla_compliance'] }) {
    return (
        <Panel title="SLA compliance">
            <dl className="grid gap-4 sm:grid-cols-2">
                <ComplianceFigure label="Response (review began in time)" figure={compliance.response} />
                <ComplianceFigure label="Resolution (work approved in time)" figure={compliance.resolution} />
            </dl>
            <p className="mt-3 text-sm text-slate-600">
                Counts Repair Cycles started in the period whose target was met or whose deadline has passed. Open cases not yet due are left out.
            </p>
        </Panel>
    );
}

function ComplianceFigure({ label, figure }: { label: string; figure: Compliance }) {
    return (
        <div>
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="mt-1">
                <span className="text-3xl font-semibold tabular-nums">{figure.rate === null ? '—' : `${figure.rate}%`}</span>
                <span className="mt-1 block text-sm">
                    {figure.eligible === 0 ? 'Nothing to measure yet' : `${figure.met} of ${figure.eligible} met`}
                    {figure.excluded_not_due > 0 && ` · ${figure.excluded_not_due} not yet due`}
                </span>
                {figure.rate !== null && (
                    <span className="mt-2 block h-2 overflow-hidden rounded bg-slate-100" aria-hidden="true">
                        <span className="block h-full bg-blue-700" style={{ width: `${figure.rate}%` }} />
                    </span>
                )}
            </dd>
        </div>
    );
}

function Workload({ rows }: { rows: Dashboard['workload'] }) {
    return (
        <Panel title="Technician workload">
            {rows.length === 0 ? <p className="text-slate-600">No Technicians yet.</p> : (
                <table className="w-full text-sm">
                    <caption className="sr-only">Active Tasks against each Technician's maximum</caption>
                    <thead className="text-left text-slate-600">
                        <tr><th scope="col" className="py-1 font-medium">Technician</th><th scope="col" className="py-1 font-medium">Active Tasks</th><th scope="col" className="w-1/3 py-1"><span className="sr-only">Load</span></th></tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => {
                            const full = row.active_tasks >= row.max_tasks;
                            return (
                                <tr key={row.technician_id} className="border-t border-slate-100">
                                    <th scope="row" className="py-1.5 text-left font-medium">
                                        {row.name}
                                        {row.availability !== 'available' && <span className="ml-2 font-normal text-slate-600">({availabilityLabel[row.availability]})</span>}
                                    </th>
                                    <td className="py-1.5 tabular-nums">
                                        {row.active_tasks} of {row.max_tasks}{full && <span className="ml-1 font-medium text-red-800">· at maximum</span>}
                                    </td>
                                    <td className="py-1.5" aria-hidden="true">
                                        <span className="block h-2 overflow-hidden rounded bg-slate-100">
                                            <span className={`block h-full ${full ? 'bg-red-600' : 'bg-blue-700'}`} style={{ width: `${Math.min(100, (100 * row.active_tasks) / Math.max(1, row.max_tasks))}%` }} />
                                        </span>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
        </Panel>
    );
}

function Cost({ rows }: { rows: Dashboard['cost_by_category'] }) {
    const money = (amount: number, currency: string) => new Intl.NumberFormat('en-MY', { style: 'currency', currency }).format(amount);
    const totals = rows.reduce<Record<string, number>>((sum, row) => ({ ...sum, [row.currency]: (sum[row.currency] ?? 0) + Number(row.total) }), {});

    return (
        <Panel title="Maintenance cost by Category">
            {rows.length === 0 ? <p className="text-slate-600">No expenses recorded in the period.</p> : (
                <table className="w-full text-sm">
                    <caption className="sr-only">Expenses from work completed in the period</caption>
                    <thead className="text-left text-slate-600">
                        <tr><th scope="col" className="py-1 font-medium">Category</th><th scope="col" className="py-1 text-right font-medium">Cost</th></tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={`${row.category_id}-${row.currency}`} className="border-t border-slate-100">
                                <th scope="row" className="py-1.5 text-left font-medium">{row.name}</th>
                                <td className="py-1.5 text-right tabular-nums">{money(Number(row.total), row.currency)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        {Object.entries(totals).map(([currency, total]) => (
                            <tr key={currency} className="border-t border-slate-300">
                                <th scope="row" className="py-1.5 text-left">Total</th>
                                <td className="py-1.5 text-right font-semibold tabular-nums">{money(total, currency)}</td>
                            </tr>
                        ))}
                    </tfoot>
                </table>
            )}
        </Panel>
    );
}

function ComplaintList({ title, list, basePath, empty }: { title: string; list: { total: number; items: ActionComplaint[] }; basePath: string; empty: string }) {
    return (
        <Panel title={`${title} (${list.total})`}>
            {list.items.length === 0 ? <p className="text-slate-600">{empty}</p> : (
                <>
                    <ul className="space-y-2 text-sm">
                        {list.items.map((complaint) => (
                            <li key={complaint.id}>
                                <Link to={`${basePath}/${complaint.id}`} className="font-medium text-blue-800 underline hover:text-blue-950 focus:outline-2 focus:outline-blue-600">
                                    {complaint.reference_no}
                                </Link>
                                {` · ${complaint.title}`}
                                <span className="block text-slate-600">
                                    {priorityLabel[complaint.priority]} · {complaintStatusLabel[complaint.status]} · {complaint.location.name} · {formatDateTime(complaint.created_at)}
                                </span>
                            </li>
                        ))}
                    </ul>
                    {list.total > list.items.length && (
                        <p className="mt-3 text-sm">
                            Showing {list.items.length} of {list.total}. <Link to={basePath} className="text-blue-800 underline">See all Complaints</Link>
                        </p>
                    )}
                </>
            )}
        </Panel>
    );
}

function FlagList({ list, linked }: { list: Dashboard['actions']['open_recurring_flags']; linked: boolean }) {
    return (
        <Panel title={`Recurring problems to decide (${list.total})`}>
            {list.items.length === 0 ? <p className="text-slate-600">No recurring problem waits for a decision.</p> : (
                <ul className="space-y-2 text-sm">
                    {list.items.map((flag) => (
                        <li key={flag.id}>
                            {linked ? (
                                <Link to={`/manager/recurring#flag-${flag.id}`} className="font-medium text-blue-800 underline hover:text-blue-950 focus:outline-2 focus:outline-blue-600">
                                    {flag.category} at {flag.location.name}
                                </Link>
                            ) : <span className="font-medium">{flag.category} at {flag.location.name}</span>}
                            <span className="block text-slate-600">
                                {plural(flag.complaint_count, 'Complaint')} · latest {formatDateTime(flag.last_reported_at)}
                                {!flag.active && ' · now below three in 90 days'}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {linked && list.total > 0 && (
                <p className="mt-3 text-sm">
                    <Link to="/manager/recurring" className="text-blue-800 underline hover:text-blue-950 focus:outline-2 focus:outline-blue-600">Decide on the Recurring problems page</Link>
                </p>
            )}
        </Panel>
    );
}
