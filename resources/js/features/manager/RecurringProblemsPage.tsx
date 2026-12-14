import { useCallback, useEffect, useState } from 'react';
import { Repeat2 } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Alert } from '../../components/Alert';
import { PageHeader } from '../../components/ui';
import { api, complaintStatusLabel, ensureCsrfCookie, formatDateTime, toApiError, type ComplaintStatus } from '../../lib/api';

interface RecurringFlag {
    id: number;
    status: 'open' | 'acknowledged' | 'dismissed';
    active: boolean;
    location: { id: number; code: string; name: string };
    category: { id: number; name: string };
    complaint_count: number;
    complaints: { id: number; reference_no: string; title: string; status: ComplaintStatus; created_at: string }[];
    first_reported_at: string;
    last_reported_at: string;
    decided_by: { id: number; name: string } | null;
    decided_at: string | null;
    reason: string | null;
    superseded_at: string | null;
    raised_at: string;
}

const statusLook: Record<RecurringFlag['status'], { label: string; className: string }> = {
    open: { label: 'Needs a decision', className: 'bg-sun text-ink-900' },
    acknowledged: { label: 'Acknowledged', className: 'bg-brand-200 text-ink-900' },
    dismissed: { label: 'Dismissed', className: 'bg-ink-200 text-ink-800' },
};

/** Recurring Problems (design §6.4): flags waiting for a decision, acknowledged ones, then the history. */
export function RecurringProblemsPage() {
    const [flags, setFlags] = useState<{ data: RecurringFlag[]; history: RecurringFlag[] } | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(() => {
        api.get<{ data: RecurringFlag[]; history: RecurringFlag[] }>('/recurring-flags')
            .then((response) => setFlags(response.data))
            .catch((caught) => setError(toApiError(caught).message));
    }, []);
    useEffect(load, [load]);

    // A link from the dashboard names one flag (#flag-12): scroll to it once the list has loaded.
    const { hash } = useLocation();
    useEffect(() => {
        if (flags && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
    }, [flags, hash]);

    return (
        <section className="space-y-5">
            <PageHeader title="Recurring problems" subtitle="Same category at the same location, 3 or more times in 90 days. Checked every night." />
            {error && <Alert kind="error">{error}</Alert>}
            {!flags && !error && <p className="text-ink-600">Loading…</p>}
            {flags && flags.data.length === 0 && <p className="text-ink-600">No recurring problems right now.</p>}
            {flags && flags.data.length > 0 && (
                <div className="grid gap-4 md:grid-cols-3">
                    {[...flags.data].sort((a, b) => b.complaint_count - a.complaint_count).slice(0, 3).map((flag, index) => (
                        <a
                            key={flag.id} href={`#flag-${flag.id}`}
                            className={`flex min-h-40 flex-col justify-between gap-6 rounded-xl p-6 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 ${heroTone[index]}`}
                        >
                            <span className="flex items-center justify-between text-sm opacity-80">
                                {flag.category.name}
                                <Repeat2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
                            </span>
                            <span className="flex items-end justify-between gap-3">
                                <span className="text-xl leading-snug">{flag.location.name}</span>
                                <span className="text-5xl font-extralight leading-none tabular-nums">{flag.complaint_count}×</span>
                            </span>
                        </a>
                    ))}
                </div>
            )}
            {flags && flags.data.length > 0 && (
                <ul className="grid gap-4 xl:grid-cols-2">
                    {flags.data.map((flag) => <li key={flag.id} id={`flag-${flag.id}`} className="scroll-mt-4"><FlagCard flag={flag} onDecided={load} /></li>)}
                </ul>
            )}
            {flags && flags.history.length > 0 && (
                <details className="rounded-xl bg-ink-50 p-5">
                    <summary className="cursor-pointer font-medium">History ({flags.history.length})</summary>
                    <ul className="mt-4 space-y-4">
                        {flags.history.map((flag) => <li key={flag.id}><FlagCard flag={flag} /></li>)}
                    </ul>
                </details>
            )}
        </section>
    );
}

const heroTone = ['bg-ink-900 text-white', 'bg-brand-200 text-ink-900', 'bg-lime text-ink-900'];

/** One block per Complaint, up to ten: dark-blue blocks for the count, read out as text. */
function Occurrences({ count }: { count: number }) {
    return (
        <p className="mt-3 flex items-center gap-1.5" aria-label={`${count} occurrences`}>
            {Array.from({ length: Math.min(10, Math.max(count, 6)) }, (_, index) => (
                <span key={index} aria-hidden="true" className={`h-3 w-6 rounded ${index < count ? 'bg-brand-500' : 'bg-ink-200'}`} />
            ))}
            <span aria-hidden="true" className="ml-1 text-sm tabular-nums">{count}</span>
        </p>
    );
}

function FlagCard({ flag, onDecided }: { flag: RecurringFlag; onDecided?: () => void }) {
    const look = statusLook[flag.status];

    return (
        <article className="rounded-xl bg-ink-50 p-5">
            <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[22px] font-light text-ink-900">{flag.category.name} at {flag.location.name} ({flag.location.code})</h2>
                <span className={`rounded-md px-2.5 py-1 text-[13px] font-medium ${look.className}`}>{look.label}</span>
                {!flag.active && <span className="rounded-md bg-ink-200 px-2.5 py-1 text-[13px]">Now below three in 90 days</span>}
                {flag.superseded_at && <span className="rounded-md bg-ink-200 px-2.5 py-1 text-[13px]">Replaced {formatDateTime(flag.superseded_at)}</span>}
            </div>
            <Occurrences count={flag.complaint_count} />
            <p className="mt-2 text-sm text-ink-600">
                {flag.complaint_count} Complaints · first {formatDateTime(flag.first_reported_at)} · latest {formatDateTime(flag.last_reported_at)}
            </p>
            <ul className="mt-3 space-y-1 text-sm">
                {flag.complaints.map((complaint) => (
                    <li key={complaint.id}>
                        <Link to={`/manager/complaints/${complaint.id}`} className="font-medium text-ink-900 underline-offset-2 hover:underline focus:outline-2 focus:outline-brand-600">
                            {complaint.reference_no}
                        </Link>
                        {` · ${complaint.title} · ${complaintStatusLabel[complaint.status]} · ${formatDateTime(complaint.created_at)}`}
                    </li>
                ))}
            </ul>
            {flag.decided_by && (
                <p className="mt-3 text-sm">
                    <span className="font-medium">{flag.status === 'acknowledged' ? 'Acknowledged' : 'Dismissed'} by {flag.decided_by.name}</span>
                    {flag.decided_at && ` on ${formatDateTime(flag.decided_at)}`}: {flag.reason}
                </p>
            )}
            {flag.status === 'open' && !flag.superseded_at && onDecided && <DecisionForm flag={flag} onDecided={onDecided} />}
        </article>
    );
}

function DecisionForm({ flag, onDecided }: { flag: RecurringFlag; onDecided: () => void }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const id = `reason-${flag.id}`;

    async function decide(decision: 'acknowledge' | 'dismiss') {
        setBusy(true);
        setError(null);
        try {
            await ensureCsrfCookie();
            await api.post(`/recurring-flags/${flag.id}/${decision}`, { reason });
            onDecided();
        } catch (caught) {
            const apiError = toApiError(caught);
            setError(apiError.errors?.reason?.[0] ?? apiError.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="mt-4 space-y-2 border-t border-ink-200 pt-4">
            <label htmlFor={id} className="block text-sm font-medium">Reason for your decision</label>
            <textarea
                id={id} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={1000}
                className="w-full rounded-xl border border-ink-200 bg-white p-3 focus:border-ink-900 focus:outline-2 focus:outline-brand-600"
            />
            {error && <Alert kind="error">{error}</Alert>}
            <div className="flex flex-wrap gap-2">
                <button
                    type="button" disabled={busy} onClick={() => void decide('acknowledge')}
                    className="min-h-11 inline-flex items-center justify-center gap-2 rounded-[14px] bg-ink-900 px-5 font-medium text-white hover:bg-ink-700 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 disabled:opacity-60"
                >
                    Acknowledge: it is a real problem
                </button>
                <button
                    type="button" disabled={busy} onClick={() => void decide('dismiss')}
                    className="min-h-11 inline-flex items-center justify-center gap-2 rounded-[14px] bg-white px-5 font-medium text-ink-900 ring-1 ring-ink-200 hover:bg-ink-50 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 disabled:opacity-60"
                >
                    Dismiss
                </button>
            </div>
        </div>
    );
}
