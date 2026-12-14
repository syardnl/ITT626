import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Sparkles } from 'lucide-react';
import { Alert } from '../../components/Alert';
import { Panel } from '../../components/Panels';
import { button } from '../../components/ui';
import { api, ensureCsrfCookie, formatDateTime, toApiError } from '../../lib/api';
import type { ReportFilters } from './ReportsPage';

export interface AiSummary {
    id: number;
    status: 'pending' | 'succeeded' | 'failed' | 'unavailable';
    filters: { from: string; to: string };
    text: string | null;
    model: string | null;
    requested_by: { id: number; name: string };
    requested_at: string;
    generated_at: string | null;
    error: string | null;
}

const label = <span className="flex items-center gap-1.5 pt-2 text-xs text-ink-500"><Sparkles aria-hidden="true" className="size-4" /> AI-generated, review before sharing</span>;

/** Only the filters that are set, as the API expects them. */
const params = (filters?: Partial<ReportFilters>) => Object.fromEntries(Object.entries(filters ?? {}).filter(([, value]) => value !== ''));

/** The latest summary for some filters (none = last month), checked again every few seconds while it is being written. */
function useLatestSummary(filters?: Partial<ReportFilters>) {
    const [summary, setSummary] = useState<AiSummary | null | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);
    const key = JSON.stringify(params(filters));

    const load = useCallback(() => api.get<{ data: AiSummary | null }>('/reports/ai-summary', { params: JSON.parse(key) })
        .then((response) => setSummary(response.data.data))
        .catch((caught) => setError(toApiError(caught).message)), [key]);

    useEffect(() => {
        setSummary(undefined);
        setError(null);
        load();
    }, [load]);

    const pending = summary?.status === 'pending';
    useEffect(() => {
        if (!pending) return undefined;
        const timer = setInterval(load, 3000);
        return () => clearInterval(timer);
    }, [pending, load]);

    return { summary, setSummary, error, setError };
}

function SummaryBody({ summary }: { summary: AiSummary }) {
    if (summary.status === 'pending') return <p className="text-ink-600">Writing the summary… It usually takes a few seconds.</p>;
    if (summary.status === 'unavailable') return <p className="text-ink-600">Summary unavailable. AI is switched off.</p>;
    if (summary.status === 'failed') return <p className="text-ink-600">The summary failed{summary.error ? `: ${summary.error}` : '.'}</p>;

    return (
        <div className="space-y-3">
            {summary.text?.split(/\n\s*\n/).map((paragraph, index) => <p key={index} className="leading-relaxed text-ink-800">{paragraph}</p>)}
            <p className="text-xs text-ink-500">
                {summary.model} · {summary.generated_at && formatDateTime(summary.generated_at)} · asked for by {summary.requested_by.name}. Built only from the report's totals.
            </p>
        </div>
    );
}

/** The Reports page card: the latest summary for the report in view, with Generate or Regenerate (issue #71). */
export function AiSummaryCard({ filters }: { filters: ReportFilters }) {
    const { summary, setSummary, error, setError } = useLatestSummary(filters);
    const [asking, setAsking] = useState(false);

    async function generate() {
        setAsking(true);
        setError(null);
        try {
            await ensureCsrfCookie();
            const response = await api.post<{ data: AiSummary }>('/reports/ai-summary', params(filters));
            setSummary(response.data.data);
        } catch (caught) {
            setError(toApiError(caught).message);
        } finally {
            setAsking(false);
        }
    }

    return (
        <Panel title="AI summary" aside={label}>
            <div className="space-y-4">
                {error && <Alert kind="error">{error}</Alert>}
                {summary === undefined && !error && <p className="text-ink-600">Loading…</p>}
                {summary === null && <p className="text-ink-600">No summary of this report yet. The AI is given only the totals below, never Complaint text or names.</p>}
                {summary && <SummaryBody summary={summary} />}
                <button type="button" className={summary ? button.secondary : button.primary} disabled={asking || summary?.status === 'pending'} onClick={generate}>
                    {asking ? 'Asking…' : summary ? 'Regenerate AI summary' : 'Generate AI summary'}
                </button>
            </div>
        </Panel>
    );
}

/** The Manager dashboard card: last month's latest summary, or a link to the Reports page to write one. */
export function LastMonthSummary() {
    const { summary, error } = useLatestSummary();

    return (
        <Panel title="Last month in brief" aside={label}>
            {error && <Alert kind="error">{error}</Alert>}
            {summary === undefined && !error && <p className="text-ink-600">Loading…</p>}
            {summary === null && (
                <p className="text-ink-600">
                    No AI summary of last month yet. <Link to="/manager/reports" className="font-medium text-brand-700 underline">Open Reports to generate one</Link>.
                </p>
            )}
            {summary && <SummaryBody summary={summary} />}
        </Panel>
    );
}
