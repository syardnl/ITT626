import { useEffect, useState, type FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert } from '../../components/Alert';
import { CHART_BLUE, CHART_LINE, Chart, ComplianceFigure, Panel, money, plural, type Compliance } from '../../components/Panels';
import { inputClassName } from '../../components/TextField';
import { AiAgreementPanel } from './AiAgreementPanel';
import { AiSummaryCard } from './AiSummaryCard';
import { ReportExports } from './ReportExports';
import { PageHeader, StatCard, StatusTag, Tag, button } from '../../components/ui';
import {
    api, formatDateTime, toApiError,
    type Category, type ComplaintStatus, type LocationNode, type Paginated, type Technician,
} from '../../lib/api';

export interface ReportFilters {
    from: string;
    to: string;
    location_id: string;
    category_id: string;
    technician_id: string;
}

interface Duration { count: number; average_hours: number | null; median_hours: number | null }

export interface Report {
    filters: {
        from: string; to: string; timezone: string;
        location: { id: number; code: string; name: string } | null;
        category: string | null;
        technician: string | null;
    };
    generated_at: string;
    summary: { total: number; open: number; closed: number; by_status: { status: ComplaintStatus; label: string; count: number }[] };
    by_category: { category_id: number | null; name: string; count: number }[];
    by_block: { block_id: number | null; name: string; count: number }[];
    durations: { response: Duration; resolution: Duration };
    sla_compliance: { response: Compliance; resolution: Compliance };
    workload: {
        complaints_assigned: number;
        technicians: { technician_id: number; name: string; assigned: number; completed: number; returned: number }[];
    };
    costs: { currency: string; total: string; by_category: { category_id: number | null; name: string; total: string }[] };
    recurring_flags: {
        total: number;
        by_status: Record<string, number>;
        items: { id: number; location: { code: string; name: string }; category: string; status: string; complaint_count: number; raised_at: string }[];
    };
    health: { block_id: number | null; name: string; score_at_end: number | null; score_at_start: number | null; change: number | null; snapshot_date: string | null }[];
}

const longDate = (date: string) =>
    new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

/** The last full calendar month, as the server defaults to. */
function lastMonth(): { from: string; to: string } {
    const now = new Date();
    const first = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1));
    const last = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 0));
    const iso = (date: Date) => date.toISOString().slice(0, 10);
    return { from: iso(first), to: iso(last) };
}

/** Blocks, their Floors and Common Areas, and the Shared Areas, indented under their parent; Units are left out. */
function locationOptions(nodes: LocationNode[], depth = 0): { value: string; label: string }[] {
    return nodes.filter((node) => node.type !== 'unit').flatMap((node) => [
        { value: String(node.id), label: `${'  '.repeat(depth * 2)}${node.name}${node.type === 'block' ? ' (whole Block)' : ''}` },
        ...locationOptions(node.children ?? [], depth + 1),
    ]);
}

export function describeScope(filters: Report['filters']): string {
    const parts = [`${longDate(filters.from)} to ${longDate(filters.to)}`];
    if (filters.location) parts.push(filters.location.name);
    if (filters.category) parts.push(filters.category);
    if (filters.technician) parts.push(`Technician: ${filters.technician}`);
    return parts.join(' · ');
}

/** The operations report (design §11, issue #67): filters, then every section of the preview. */
export function ReportsPage() {
    const [draft, setDraft] = useState<ReportFilters>({ ...lastMonth(), location_id: '', category_id: '', technician_id: '' });
    const [applied, setApplied] = useState<ReportFilters>(draft);
    const [report, setReport] = useState<Report | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
    const [locations, setLocations] = useState<{ value: string; label: string }[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [technicians, setTechnicians] = useState<Technician[]>([]);

    useEffect(() => {
        api.get<{ data: LocationNode[] }>('/locations').then((r) => setLocations(locationOptions(r.data.data))).catch(() => undefined);
        api.get<{ data: Category[] }>('/categories').then((r) => setCategories(r.data.data)).catch(() => undefined);
        api.get<Paginated<Technician>>('/technicians', { params: { per_page: 100 } }).then((r) => setTechnicians(r.data.data)).catch(() => undefined);
    }, []);

    useEffect(() => {
        let current = true;
        setLoading(true);
        const params = Object.fromEntries(Object.entries(applied).filter(([, value]) => value !== ''));
        api.get<{ data: Report }>('/reports', { params })
            .then((response) => { if (current) { setReport(response.data.data); setError(null); setFieldErrors({}); } })
            .catch((caught) => {
                if (!current) return;
                const apiError = toApiError(caught);
                const invalid = apiError.status === 422 && Object.keys(apiError.errors).length > 0;
                setError(invalid ? 'Check the highlighted fields. The report below still shows the previous scope.' : apiError.message);
                setFieldErrors(apiError.errors);
            })
            .finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [applied]);

    function submit(event: FormEvent) {
        event.preventDefault();
        setApplied({ ...draft });
    }

    const field = (id: keyof ReportFilters, label: string, control: React.ReactNode) => (
        <div className="space-y-1">
            <label htmlFor={`report-${id}`} className="block text-sm font-medium">{label}</label>
            {control}
            {fieldErrors[id]?.map((message) => <p key={message} id={`report-${id}-error`} className="text-sm text-red-700">{message}</p>)}
        </div>
    );
    const select = (id: keyof ReportFilters, label: string, anyLabel: string, options: { value: string; label: string }[]) => field(id, label, (
        <select
            id={`report-${id}`} value={draft[id]} onChange={(e) => setDraft({ ...draft, [id]: e.target.value })}
            aria-invalid={fieldErrors[id] ? true : undefined} className={inputClassName}
        >
            <option value="">{anyLabel}</option>
            {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
    ));
    const date = (id: 'from' | 'to', label: string) => field(id, label, (
        <input
            id={`report-${id}`} type="date" required value={draft[id]} onChange={(e) => setDraft({ ...draft, [id]: e.target.value })}
            aria-invalid={fieldErrors[id] ? true : undefined} aria-describedby={fieldErrors[id] ? `report-${id}-error` : undefined}
            className={inputClassName}
        />
    ));

    return (
        <section className="space-y-6">
            <PageHeader title="Reports" subtitle={report ? describeScope(report.filters) : 'Operations report'} />

            <form onSubmit={submit} className="rounded-xl bg-ink-50 p-4" aria-label="Report filters">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    {date('from', 'From')}
                    {date('to', 'To')}
                    {select('location_id', 'Location', 'Whole estate', locations)}
                    {select('category_id', 'Category', 'Any Category', categories.map((c) => ({ value: String(c.id), label: c.name })))}
                    {select('technician_id', 'Technician', 'Any Technician', technicians.map((t) => ({ value: String(t.id), label: t.user.name })))}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button type="submit" className={button.primary} disabled={loading}>{loading ? 'Loading…' : 'Show report'}</button>
                    <p className="text-sm text-ink-600">Covers Complaints reported between the two dates, at most 12 months.</p>
                </div>
            </form>

            {error && <Alert kind="error">{error}</Alert>}
            {!report && loading && <p className="text-ink-600">Loading…</p>}
            {report && <ReportExports filters={applied} />}
            {report && <AiSummaryCard filters={applied} />}
            {report && <ReportSections report={report} />}
            {report && <AiAgreementPanel from={report.filters.from} to={report.filters.to} />}
        </section>
    );
}

export function ReportSections({ report }: { report: Report }) {
    const { summary } = report;

    return (
        <div className="space-y-4" aria-live="polite">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard title="Complaints reported" value={summary.total} />
                <StatCard title="Still open" value={summary.open} tag={<Tag tone="sun">{summary.closed} closed</Tag>} />
                <StatCard
                    title="Resolved on time"
                    value={report.sla_compliance.resolution.rate === null ? '—' : `${report.sla_compliance.resolution.rate}%`}
                    tag={<Tag tone="blueSoft">Response {report.sla_compliance.response.rate === null ? '—' : `${report.sla_compliance.response.rate}%`}</Tag>}
                />
                <StatCard title="Maintenance cost" value={<span className="text-[34px]">{money(Number(report.costs.total), report.costs.currency)}</span>} />
            </div>

            {summary.total === 0 && (
                <p className="rounded-xl border border-dashed border-ink-300 p-5 text-ink-600">No Complaints were reported in this scope. Try a wider date range or fewer filters.</p>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
                <StatusPanel rows={summary.by_status} total={summary.total} />
                <CountChart title="Complaints by Category" rows={report.by_category} />
                <CountChart title="Complaints by Block" rows={report.by_block} />
                <Durations durations={report.durations} />
                <Panel title="SLA compliance">
                    <dl className="grid gap-4 sm:grid-cols-2">
                        <ComplianceFigure label="Response (review began in time)" figure={report.sla_compliance.response} />
                        <ComplianceFigure label="Resolution (work approved in time)" figure={report.sla_compliance.resolution} />
                    </dl>
                    <p className="mt-3 text-sm text-ink-600">
                        Counts the Repair Cycles of these Complaints whose target was met or whose deadline has passed. Open cases not yet due are left out.
                    </p>
                </Panel>
                <Workload workload={report.workload} />
                <Costs costs={report.costs} />
                <Flags flags={report.recurring_flags} />
                <Health rows={report.health} />
            </div>

            <p className="text-sm text-ink-600">
                Generated {formatDateTime(report.generated_at)}. Dates and times in {report.filters.timezone}.
            </p>
        </div>
    );
}

function StatusPanel({ rows, total }: { rows: Report['summary']['by_status']; total: number }) {
    const shown = rows.filter((row) => row.count > 0);

    return (
        <Panel title="By status">
            {shown.length === 0 ? <p className="text-ink-600">No Complaints.</p> : (
                <ul className="space-y-2.5">
                    {shown.map((row) => (
                        <li key={row.status} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-sm">
                            <span><StatusTag status={row.status} /></span>
                            <span aria-hidden="true" className="h-5 rounded-lg bg-ink-100">
                                <span className="block h-full rounded-lg bg-brand-500" style={{ width: `${(100 * row.count) / Math.max(1, total)}%` }} />
                            </span>
                            <span className="tabular-nums text-ink-900">{row.count}</span>
                        </li>
                    ))}
                </ul>
            )}
        </Panel>
    );
}

function CountChart({ title, rows }: { title: string; rows: { name: string; count: number }[] }) {
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const summary = total === 0
        ? 'No Complaints in this scope.'
        : rows.filter((row) => row.count > 0).map((row) => `${row.name}: ${row.count}`).join('; ') + '.';

    return (
        <Panel title={title}>
            <Chart summary={summary} height={Math.max(120, rows.length * 32)}>
                <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
                    <CartesianGrid stroke={CHART_LINE} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                    <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Complaints" fill={CHART_BLUE} radius={[0, 6, 6, 0]} />
                </BarChart>
            </Chart>
        </Panel>
    );
}

function Durations({ durations }: { durations: Report['durations'] }) {
    const hours = (value: number | null) => (value === null ? '—'
        : value >= 48 ? `${(value / 24).toFixed(1)} days`
        : value >= 1 ? `${value} h`
        : `${Math.round(value * 60)} min`);
    const row = (label: string, figure: Duration, milestone: string) => (
        <div>
            <dt className="text-sm text-ink-600">{label}</dt>
            <dd className="mt-1">
                <span className="text-[34px] font-light leading-none tabular-nums">{hours(figure.average_hours)}</span>
                <span className="mt-1 block text-sm">
                    {figure.count === 0 ? `None ${milestone} yet` : `average · median ${hours(figure.median_hours)} · ${plural(figure.count, 'Complaint')}`}
                </span>
            </dd>
        </div>
    );

    return (
        <Panel title="How fast">
            <dl className="grid gap-4 sm:grid-cols-2">
                {row('Reported to review began', durations.response, 'reviewed')}
                {row('Reported to Resolved', durations.resolution, 'resolved')}
            </dl>
        </Panel>
    );
}

function Workload({ workload }: { workload: Report['workload'] }) {
    return (
        <Panel title="Technician workload" aside={<span className="pt-2 text-xs text-ink-500">{plural(workload.complaints_assigned, 'Complaint')} assigned</span>}>
            {workload.technicians.length === 0 ? <p className="text-ink-600">No Complaint in this scope was assigned.</p> : (
                <table className="w-full text-sm">
                    <caption className="sr-only">Complaints each Technician was assigned, completed and had returned</caption>
                    <thead className="text-left text-ink-600">
                        <tr>
                            <th scope="col" className="py-1 font-medium">Technician</th>
                            <th scope="col" className="py-1 text-right font-medium">Assigned</th>
                            <th scope="col" className="py-1 text-right font-medium">Completed</th>
                            <th scope="col" className="py-1 text-right font-medium">Returned</th>
                        </tr>
                    </thead>
                    <tbody>
                        {workload.technicians.map((row) => (
                            <tr key={row.technician_id} className="border-t border-ink-200">
                                <th scope="row" className="py-1.5 text-left font-medium">{row.name}</th>
                                <td className="py-1.5 text-right tabular-nums">{row.assigned}</td>
                                <td className="py-1.5 text-right tabular-nums">{row.completed}</td>
                                <td className="py-1.5 text-right tabular-nums">{row.returned}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <p className="mt-3 text-sm text-ink-600">Completed counts approved work. Returned counts repairs a Manager sent back.</p>
        </Panel>
    );
}

function Costs({ costs }: { costs: Report['costs'] }) {
    return (
        <Panel title="Maintenance cost by Category">
            {costs.by_category.length === 0 ? <p className="text-ink-600">No approved expenses in this scope.</p> : (
                <table className="w-full text-sm">
                    <caption className="sr-only">Expenses on approved repairs</caption>
                    <thead className="text-left text-ink-600">
                        <tr><th scope="col" className="py-1 font-medium">Category</th><th scope="col" className="py-1 text-right font-medium">Cost</th></tr>
                    </thead>
                    <tbody>
                        {costs.by_category.map((row) => (
                            <tr key={`${row.category_id}`} className="border-t border-ink-200">
                                <th scope="row" className="py-1.5 text-left font-medium">{row.name}</th>
                                <td className="py-1.5 text-right tabular-nums">{money(Number(row.total), costs.currency)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr className="border-t border-ink-300">
                            <th scope="row" className="py-1.5 text-left">Total</th>
                            <td className="py-1.5 text-right font-semibold tabular-nums">{money(Number(costs.total), costs.currency)}</td>
                        </tr>
                    </tfoot>
                </table>
            )}
        </Panel>
    );
}

const flagStatusLabel: Record<string, string> = { open: 'Open', acknowledged: 'Acknowledged', dismissed: 'Dismissed' };

function Flags({ flags }: { flags: Report['recurring_flags'] }) {
    return (
        <Panel title={`Recurring problems raised (${flags.total})`}>
            {flags.items.length === 0 ? <p className="text-ink-600">No Recurring Problem was flagged in this scope.</p> : (
                <ul className="space-y-2 text-sm">
                    {flags.items.map((flag) => (
                        <li key={flag.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-200 pt-2 first:border-0 first:pt-0">
                            <span>
                                <span className="font-medium">{flag.category} at {flag.location.name}</span>
                                <span className="block text-ink-600">{plural(flag.complaint_count, 'Complaint')} · raised {formatDateTime(flag.raised_at)}</span>
                            </span>
                            <Tag tone={flag.status === 'open' ? 'sun' : flag.status === 'acknowledged' ? 'lime' : 'muted'}>{flagStatusLabel[flag.status] ?? flag.status}</Tag>
                        </li>
                    ))}
                </ul>
            )}
        </Panel>
    );
}

function Health({ rows }: { rows: Report['health'] }) {
    const change = (value: number | null) => (value === null ? '—' : value > 0 ? `up ${value}` : value < 0 ? `down ${Math.abs(value)}` : 'no change');

    return (
        <Panel title="Health Scores">
            {rows.every((row) => row.score_at_end === null) ? <p className="text-ink-600">No Health Score was recorded by the end of this range.</p> : (
                <table className="w-full text-sm">
                    <caption className="sr-only">Health Score at the end of the range and its change since the start</caption>
                    <thead className="text-left text-ink-600">
                        <tr>
                            <th scope="col" className="py-1 font-medium">Group</th>
                            <th scope="col" className="py-1 text-right font-medium">Score</th>
                            <th scope="col" className="py-1 text-right font-medium">Change over the range</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={`${row.block_id}`} className="border-t border-ink-200">
                                <th scope="row" className="py-1.5 text-left font-medium">{row.name}</th>
                                <td className="py-1.5 text-right tabular-nums">{row.score_at_end ?? 'No data'}</td>
                                <td className="py-1.5 text-right tabular-nums">{change(row.change)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <p className="mt-3 text-sm text-ink-600">Out of 100. The score is the last nightly snapshot on or before the end date.</p>
        </Panel>
    );
}
