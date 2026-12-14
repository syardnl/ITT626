import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert } from '../../components/Alert';
import { ComplaintCard, shortDate } from '../../components/ComplaintCard';
import { Card, CountHeading, PageHeader, PriorityTag, StatCard, Tag } from '../../components/ui';
import {
    api, availabilityLabel, complaintStatusLabel, formatDateTime, priorityLabel, propertyTimeZone, toApiError,
    type Availability, type Complaint, type ComplaintStatus, type Paginated, type Priority,
} from '../../lib/api';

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

const BLUE = '#0e979e'; // brand-500 (logo teal)
const LINE = '#dde5ec'; // ink-200

const shortDay = (date: string) =>
    new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

type Column = { total: number; items: (ActionComplaint & { category?: { name: string } | null; sla_status?: Complaint['sla_status'] })[] };

/**
 * The office dashboard (design §9, pen.dev "Manager · Dashboard"): the Manager's home page. The
 * Administrator sees the same figures read-only, without links into Manager-only pages.
 */
export function DashboardPage({ readOnly = false }: { readOnly?: boolean }) {
    const [data, setData] = useState<Dashboard | null>(null);
    const [assigned, setAssigned] = useState<Column | null>(null);
    const [inProgress, setInProgress] = useState<Column | null>(null);
    const [error, setError] = useState<string | null>(null);
    const complaintsPath = readOnly ? '/admin/complaints' : '/manager/complaints';

    useEffect(() => {
        api.get<{ data: Dashboard }>('/dashboard')
            .then((response) => setData(response.data.data))
            .catch((caught) => setError(toApiError(caught).message));
        const column = (status: ComplaintStatus, set: (column: Column) => void) =>
            api.get<Paginated<Complaint>>('/complaints', { params: { status, sort: '-priority' } })
                .then((response) => set({ total: response.data.meta.total, items: response.data.data }))
                .catch((caught) => setError(toApiError(caught).message));
        column('assigned', setAssigned);
        column('in_progress', setInProgress);
    }, []);

    return (
        <section className="space-y-6">
            {readOnly && <PageHeader title="Dashboard" subtitle="The office's figures, read-only." />}
            {error && <Alert kind="error">{error}</Alert>}
            {!data && !error && <p className="text-ink-600">Loading…</p>}
            {data && (
                <>
                    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[1.15fr_1.15fr_0.85fr]">
                        <PerDayChart days={data.complaints_per_day} />
                        <CategoryBars rows={data.complaints_by_category} days={data.period.days} />
                        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2 xl:col-span-1 xl:grid-cols-1">
                            <StatCard
                                title="Open complaints" value={data.kpis.open}
                                tag={<Tag tone="lime">{data.kpis.awaiting_review} to review</Tag>}
                            />
                            <StatCard
                                title="Resolved on time"
                                value={data.sla_compliance.resolution.rate === null ? '—' : `${data.sla_compliance.resolution.rate}%`}
                                tag={<Tag tone="blueSoft">Response {data.sla_compliance.response.rate === null ? '—' : `${data.sla_compliance.response.rate}%`}</Tag>}
                            />
                        </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                        <KanbanColumn title="Reported" column={data.actions.awaiting_review} basePath={complaintsPath} status="reported" empty="Nothing waiting for review." />
                        <KanbanColumn title="Assigned" column={assigned} basePath={complaintsPath} status="assigned" empty="Nothing assigned and not yet started." />
                        <KanbanColumn title="In progress" column={inProgress} basePath={complaintsPath} status="in_progress" empty="No work in progress." />
                        <KanbanColumn title="Pending verification" column={data.actions.pending_verification} basePath={complaintsPath} status="pending_verification" empty="No work waiting for verification." />
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                        <ComplaintList title="SLA breached, still open" list={data.actions.breached} basePath={complaintsPath} empty="No open Complaint has breached its SLA." />
                        <Compliances compliance={data.sla_compliance} />
                        <Workload rows={data.workload} />
                        <CountBars title="By Block" rows={data.complaints_by_block} />
                        <Cost rows={data.cost_by_category} />
                        <FlagList list={data.actions.open_recurring_flags} linked={!readOnly} />
                    </div>
                    <p className="text-sm text-ink-600">
                        Charts cover the last {data.period.days} days, {shortDay(data.period.from)} to {shortDay(data.period.to)}.
                    </p>
                </>
            )}
        </section>
    );
}

function KanbanColumn({ title, column, basePath, status, empty }: { title: string; column: Column | null; basePath: string; status: ComplaintStatus; empty: string }) {
    const shown = column?.items.slice(0, 3) ?? [];

    return (
        <section aria-label={title} className="flex flex-col gap-4">
            <CountHeading count={column?.total ?? 0}>{title}</CountHeading>
            {!column && <p className="text-sm text-ink-600">Loading…</p>}
            {column && shown.length === 0 && <p className="rounded-xl border border-dashed border-ink-300 p-5 text-sm text-ink-600">{empty}</p>}
            {shown.map((complaint) => (
                <ComplaintCard
                    key={complaint.id}
                    to={`${basePath}/${complaint.id}`}
                    highlight={complaint.priority === 'critical'}
                    tags={<>
                        <PriorityTag priority={complaint.priority} />
                        {complaint.sla_status?.state === 'breached' && <Tag tone="coral">SLA breached</Tag>}
                    </>}
                    title={complaint.title}
                    description={[complaint.location.name, complaint.category?.name].filter(Boolean).join(' · ')}
                    date={shortDate(complaint.created_at, propertyTimeZone)}
                    extras={<span className="text-ink-500">{complaint.reference_no}</span>}
                />
            ))}
            {column && column.total > shown.length && (
                <Link to={`${basePath}?status=${status}`} className="inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-medium text-ink-900 hover:bg-ink-50 focus:outline-2 focus:outline-brand-600">
                    See all {column.total} →
                </Link>
            )}
        </section>
    );
}

function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
    return (
        <Card as="article" className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-2xl font-light text-ink-900">{title}</h2>
                {aside}
            </div>
            <div className="mt-4">{children}</div>
        </Card>
    );
}

/** A Recharts chart with its text summary; the chart itself is hidden from screen readers, which read the summary. */
function Chart({ summary, height = 220, children }: { summary: string; height?: number; children: ReactElement }) {
    return (
        <figure>
            <div aria-hidden="true" style={{ height }}>
                <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
            </div>
            <figcaption className="mt-2 text-sm text-ink-600">{summary}</figcaption>
        </figure>
    );
}

function PerDayChart({ days }: { days: Dashboard['complaints_per_day'] }) {
    const recent = days.slice(-14);
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const busiest = days.reduce((best, day) => (day.count > best.count ? day : best), days[0]);
    const lastWeek = days.slice(-7).reduce((sum, day) => sum + day.count, 0);
    const summary = total === 0
        ? 'No Complaints were reported in the period.'
        : `${plural(total, 'Complaint')} reported in ${days.length} days, ${lastWeek} of them in the last 7. Busiest day: ${shortDay(busiest.date)} with ${busiest.count}.`;

    return (
        <Panel title="New complaints" aside={<span className="pt-2 text-xs text-ink-500">Last 14 days</span>}>
            <Chart summary={summary}>
                <BarChart data={recent.map((day) => ({ ...day, label: shortDay(day.date) }))} margin={{ top: 8, right: 0, bottom: 0, left: -28 }}>
                    <CartesianGrid stroke={LINE} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#56677a' }} interval={1} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#56677a' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#ecf1f5' }} />
                    <Bar dataKey="count" name="Complaints" fill={BLUE} radius={[8, 8, 8, 8]} maxBarSize={30} />
                </BarChart>
            </Chart>
        </Panel>
    );
}

/** What is being reported: one bar per Category, longest first, alternating blue and lime. */
function CategoryBars({ rows, days }: { rows: Dashboard['complaints_by_category']; days: number }) {
    const shown = [...rows].filter((row) => row.count > 0).sort((a, b) => b.count - a.count).slice(0, 7);
    const most = Math.max(1, ...shown.map((row) => row.count));

    return (
        <Panel title="What's reported" aside={<span className="pt-2 text-xs text-ink-500">Last {days} days</span>}>
            {shown.length === 0 ? <p className="text-ink-600">No Complaints in the period.</p> : (
                <ul className="space-y-2.5">
                    {shown.map((row, index) => (
                        <li key={`${row.category_id}`} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
                            <span className="truncate text-ink-700">{row.name}</span>
                            <span aria-hidden="true" className="h-5 rounded-lg bg-ink-100">
                                <span className={`block h-full rounded-lg ${index % 2 ? 'bg-lime' : 'bg-brand-500'}`} style={{ width: `${(100 * row.count) / most}%` }} />
                            </span>
                            <span className="tabular-nums text-ink-900">{row.count}</span>
                        </li>
                    ))}
                </ul>
            )}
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
                    <CartesianGrid stroke={LINE} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                    <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Complaints" fill={BLUE} radius={[0, 6, 6, 0]} />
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
            <p className="mt-3 text-sm text-ink-600">
                Counts Repair Cycles started in the period whose target was met or whose deadline has passed. Open cases not yet due are left out.
            </p>
        </Panel>
    );
}

function ComplianceFigure({ label, figure }: { label: string; figure: Compliance }) {
    return (
        <div>
            <dt className="text-sm text-ink-600">{label}</dt>
            <dd className="mt-1">
                <span className="text-[40px] font-light leading-none tabular-nums">{figure.rate === null ? '—' : `${figure.rate}%`}</span>
                <span className="mt-1 block text-sm">
                    {figure.eligible === 0 ? 'Nothing to measure yet' : `${figure.met} of ${figure.eligible} met`}
                    {figure.excluded_not_due > 0 && ` · ${figure.excluded_not_due} not yet due`}
                </span>
                {figure.rate !== null && (
                    <span className="mt-3 block h-2 overflow-hidden rounded-full bg-ink-200" aria-hidden="true">
                        <span className="block h-full rounded-full bg-lime" style={{ width: `${figure.rate}%` }} />
                    </span>
                )}
            </dd>
        </div>
    );
}

function Workload({ rows }: { rows: Dashboard['workload'] }) {
    return (
        <Panel title="Technician workload">
            {rows.length === 0 ? <p className="text-ink-600">No Technicians yet.</p> : (
                <table className="w-full text-sm">
                    <caption className="sr-only">Active Tasks against each Technician's maximum</caption>
                    <thead className="text-left text-ink-600">
                        <tr><th scope="col" className="py-1 font-medium">Technician</th><th scope="col" className="py-1 font-medium">Active Tasks</th><th scope="col" className="w-1/3 py-1"><span className="sr-only">Load</span></th></tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => {
                            const full = row.active_tasks >= row.max_tasks;
                            return (
                                <tr key={row.technician_id} className="border-t border-ink-200">
                                    <th scope="row" className="py-1.5 text-left font-medium">
                                        {row.name}
                                        {row.availability !== 'available' && <span className="ml-2 font-normal text-ink-600">({availabilityLabel[row.availability]})</span>}
                                    </th>
                                    <td className="py-1.5 tabular-nums">
                                        {row.active_tasks} of {row.max_tasks}{full && <span className="ml-1 font-medium text-ink-900">· at maximum</span>}
                                    </td>
                                    <td className="py-1.5" aria-hidden="true">
                                        <span className="block h-2 overflow-hidden rounded-full bg-ink-200">
                                            <span className={`block h-full rounded-full ${full ? 'bg-ink-900' : 'bg-brand-500'}`} style={{ width: `${Math.min(100, (100 * row.active_tasks) / Math.max(1, row.max_tasks))}%` }} />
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
            {rows.length === 0 ? <p className="text-ink-600">No expenses recorded in the period.</p> : (
                <table className="w-full text-sm">
                    <caption className="sr-only">Expenses from work completed in the period</caption>
                    <thead className="text-left text-ink-600">
                        <tr><th scope="col" className="py-1 font-medium">Category</th><th scope="col" className="py-1 text-right font-medium">Cost</th></tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={`${row.category_id}-${row.currency}`} className="border-t border-ink-200">
                                <th scope="row" className="py-1.5 text-left font-medium">{row.name}</th>
                                <td className="py-1.5 text-right tabular-nums">{money(Number(row.total), row.currency)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        {Object.entries(totals).map(([currency, total]) => (
                            <tr key={currency} className="border-t border-ink-300">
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
            {list.items.length === 0 ? <p className="text-ink-600">{empty}</p> : (
                <>
                    <ul className="space-y-2 text-sm">
                        {list.items.map((complaint) => (
                            <li key={complaint.id}>
                                <Link to={`${basePath}/${complaint.id}`} className="font-medium text-ink-900 underline-offset-2 hover:underline focus:outline-2 focus:outline-brand-600">
                                    {complaint.reference_no}
                                </Link>
                                {` · ${complaint.title}`}
                                <span className="block text-ink-600">
                                    {priorityLabel[complaint.priority]} · {complaintStatusLabel[complaint.status]} · {complaint.location.name} · {formatDateTime(complaint.created_at)}
                                </span>
                            </li>
                        ))}
                    </ul>
                    {list.total > list.items.length && (
                        <p className="mt-3 text-sm">
                            Showing {list.items.length} of {list.total}. <Link to={basePath} className="font-medium text-brand-700 hover:underline">See all Complaints</Link>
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
            {list.items.length === 0 ? <p className="text-ink-600">No recurring problem waits for a decision.</p> : (
                <ul className="space-y-2 text-sm">
                    {list.items.map((flag) => (
                        <li key={flag.id}>
                            {linked ? (
                                <Link to={`/manager/recurring#flag-${flag.id}`} className="font-medium text-ink-900 underline-offset-2 hover:underline focus:outline-2 focus:outline-brand-600">
                                    {flag.category} at {flag.location.name}
                                </Link>
                            ) : <span className="font-medium">{flag.category} at {flag.location.name}</span>}
                            <span className="block text-ink-600">
                                {plural(flag.complaint_count, 'Complaint')} · latest {formatDateTime(flag.last_reported_at)}
                                {!flag.active && ' · now below three in 90 days'}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {linked && list.total > 0 && (
                <p className="mt-3 text-sm">
                    <Link to="/manager/recurring" className="font-medium text-brand-700 hover:underline focus:outline-2 focus:outline-brand-600">Decide on the Recurring problems page</Link>
                </p>
            )}
        </Panel>
    );
}
