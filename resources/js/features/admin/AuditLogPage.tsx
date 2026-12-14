import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Alert } from '../../components/Alert';
import { inputClassName, TextField } from '../../components/TextField';
import { Pager, PageHeader, Person, Tag, table, type Tone } from '../../components/ui';
import { api, formatDateTime, toApiError, type ApiError, type Paginated } from '../../lib/api';

interface AuditEntry {
    id: number;
    action: string;
    actor: { id: number; name: string; email: string } | null;
    target_type: string | null;
    target_id: number | null;
    changes: Record<string, unknown> | null;
    metadata: Record<string, unknown> | null;
    ip_address: string | null;
    created_at: string;
}

const actions: Record<string, string> = {
    'auth.signed_in': 'Signed in',
    'auth.sign_in_failed': 'Failed sign-in',
    'auth.password_set': 'Password set',
    'account.invite_sent': 'Set-password link sent',
    created: 'Created',
    updated: 'Updated',
    deactivated: 'Deactivated',
    reactivated: 'Reactivated',
    'complaint.reviewed': 'Review begun',
    'complaint.classified': 'Classified',
    'complaint.assigned': 'Technician assigned',
    'complaint.reassigned': 'Reassigned',
    'complaint.work_started': 'Work started',
    'complaint.work_completed': 'Work completed',
    'complaint.work_approved': 'Work approved',
    'complaint.work_returned': 'Work returned (Manager Rejection)',
    'complaint.closed': 'Closed',
    'complaint.resident_returned': 'Returned by the Resident (Resident Return)',
    'recurring.acknowledged': 'Recurring Problem acknowledged',
    'recurring.dismissed': 'Recurring Problem dismissed',
    'report.export_requested': 'Report export requested',
    'report.ai_summary_requested': 'AI summary requested',
};

/** Tag colour by what happened: green for new things, blue for changes, grey for switching off, red for failures. */
function actionTone(action: string): Tone {
    if (action === 'auth.sign_in_failed' || action.endsWith('returned')) return 'coral';
    if (action === 'created' || action === 'auth.password_set' || action === 'complaint.work_approved' || action === 'reactivated') return 'lime';
    if (action === 'deactivated' || action === 'recurring.dismissed' || action === 'complaint.closed') return 'muted';
    if (action.startsWith('auth.') || action.startsWith('account.')) return 'bluePale';
    return 'blueSoft';
}

const filterNames = ['actor', 'action', 'target_type', 'from', 'to'] as const;

function describe(value: unknown): string {
    if (value && typeof value === 'object' && 'from' in value && 'to' in value) {
        const { from, to } = value as { from: unknown; to: unknown };
        return from === null ? String(to) : `${String(from)} → ${String(to)}`;
    }
    return String(value);
}

function Details({ entry }: { entry: AuditEntry }) {
    const fields = { ...(entry.metadata ?? {}), ...(entry.changes ?? {}) };
    const names = Object.keys(fields);
    if (names.length === 0) return <span className="text-ink-500">—</span>;

    return (
        <dl className="space-y-0.5">
            {names.map((name) => (
                <div key={name} className="flex gap-1">
                    <dt className="font-medium">{name}:</dt>
                    <dd className="break-all">{describe(fields[name])}</dd>
                </div>
            ))}
        </dl>
    );
}

export function AuditLogPage() {
    const [params, setParams] = useSearchParams();
    const [result, setResult] = useState<Paginated<AuditEntry> | null>(null);
    const [error, setError] = useState<ApiError | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        setError(null);
        api.get<Paginated<AuditEntry>>('/admin/audit-logs', { params: Object.fromEntries(params) })
            .then((res) => setResult(res.data))
            .catch((e) => setError(toApiError(e)))
            .finally(() => setLoading(false));
    }, [params]);

    function onSearch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const next = new URLSearchParams();
        for (const name of filterNames) {
            const value = String(form.get(name) ?? '').trim();
            if (value) next.set(name, value);
        }
        setParams(next);
    }

    function goToPage(page: number) {
        const next = new URLSearchParams(params);
        next.set('page', String(page));
        setParams(next);
    }

    const fieldError = (name: string) => error?.errors[name]?.[0];
    const filterField = (name: (typeof filterNames)[number], label: string, extra: { type?: string; placeholder?: string } = {}) => (
        <TextField id={`filter-${name}`} name={name} label={label} defaultValue={params.get(name) ?? ''} error={fieldError(name)} {...extra} />
    );

    return (
        <section className="space-y-5">
            <PageHeader title="Audit log" subtitle={result ? `${result.meta.total} recorded changes · newest first` : 'Newest first'} />

            <form onSubmit={onSearch} key={params.toString()} className="grid items-end gap-3 rounded-xl bg-ink-50 p-4 sm:grid-cols-2 lg:grid-cols-6" aria-label="Filter audit log">
                <div className="lg:col-span-2">{filterField('actor', 'Actor (name or email)')}</div>
                <div className="space-y-1">
                    <label htmlFor="filter-action" className="block text-sm font-medium">Action</label>
                    <select id="filter-action" name="action" defaultValue={params.get('action') ?? ''} className={inputClassName}>
                        <option value="">Any</option>
                        {Object.entries(actions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </div>
                {filterField('target_type', 'Target type', { placeholder: 'e.g. user' })}
                {filterField('from', 'From', { type: 'date' })}
                {filterField('to', 'To', { type: 'date' })}
                <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
                    <button type="submit" className="min-h-11 inline-flex items-center justify-center gap-2 rounded-[14px] bg-ink-900 px-5 font-medium text-white hover:bg-ink-700 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600">
                        Search
                    </button>
                    <button type="button" onClick={() => setParams(new URLSearchParams())} className="min-h-11 inline-flex items-center justify-center gap-2 rounded-[14px] bg-white px-5 font-medium text-ink-900 ring-1 ring-ink-200 hover:bg-ink-50 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600">
                        Clear
                    </button>
                </div>
            </form>

            {error && Object.keys(error.errors).length === 0 && <Alert kind="error">{error.message}</Alert>}

            {loading && <p role="status" className="text-ink-600">Loading entries…</p>}

            {!loading && result && result.data.length === 0 && (
                <p className="rounded-xl border border-dashed border-ink-300 p-8 text-center text-ink-600">No entries match these filters.</p>
            )}

            {!loading && result && result.data.length > 0 && (
                <>
                    <div className={table.wrap}>
                        <table className={`${table.table} text-sm`}>
                            <caption className="sr-only">Audit entries, newest first</caption>
                            <thead>
                                <tr>
                                    <th scope="col" className={table.th}>Time</th>
                                    <th scope="col" className={table.th}>Action</th>
                                    <th scope="col" className={table.th}>Actor</th>
                                    <th scope="col" className={table.th}>Target</th>
                                    <th scope="col" className={table.th}>Details</th>
                                    <th scope="col" className={table.th}>IP address</th>
                                </tr>
                            </thead>
                            <tbody>
                                {result.data.map((entry) => (
                                    <tr key={entry.id} className={`${table.row} align-top`}>
                                        <td className={`${table.td} whitespace-nowrap text-ink-600`}>{formatDateTime(entry.created_at)}</td>
                                        <td className={table.td}><Tag tone={actionTone(entry.action)}>{actions[entry.action] ?? entry.action}</Tag></td>
                                        <td className={table.td}>
                                            {entry.actor ? <Person name={entry.actor.name} detail={entry.actor.email} /> : <span className="text-ink-500">Unknown / system</span>}
                                        </td>
                                        <td className={`${table.td} whitespace-nowrap`}>{entry.target_type ? `${entry.target_type} #${entry.target_id}` : '—'}</td>
                                        <td className={table.td}><Details entry={entry} /></td>
                                        <td className={`${table.td} whitespace-nowrap font-mono text-xs text-ink-600`}>{entry.ip_address ?? '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <Pager page={result.meta.current_page} lastPage={result.meta.last_page} onPage={goToPage} />
                </>
            )}
        </section>
    );
}
