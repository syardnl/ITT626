import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Alert } from '../../components/Alert';
import { Panel } from '../../components/Panels';
import { Tag, button } from '../../components/ui';
import { api, ensureCsrfCookie, formatDateTime, toApiError } from '../../lib/api';
import type { ReportFilters } from './ReportsPage';

type ExportStatus = 'queued' | 'running' | 'ready' | 'failed';

interface ReportExport {
    id: number;
    format: 'pdf' | 'xlsx';
    filters: { from: string; to: string };
    status: ExportStatus;
    error: string | null;
    file_name: string;
    created_at: string;
    generated_at: string | null;
}

const statusTag: Record<ExportStatus, { label: string; tone: 'muted' | 'blueSoft' | 'lime' | 'coral' }> = {
    queued: { label: 'Queued', tone: 'muted' },
    running: { label: 'Generating', tone: 'blueSoft' },
    ready: { label: 'Ready', tone: 'lime' },
    failed: { label: 'Failed', tone: 'coral' },
};

/**
 * Export buttons for the report in view and the Manager's recent exports (issue #68). Files are
 * made in the background; the list checks again every few seconds while any is still waiting.
 */
export function ReportExports({ filters }: { filters: ReportFilters }) {
    const [exports, setExports] = useState<ReportExport[] | null>(null);
    const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(() => api.get<{ data: ReportExport[] }>('/reports/exports')
        .then((response) => setExports(response.data.data))
        .catch((caught) => setError(toApiError(caught).message)), []);

    useEffect(() => { load(); }, [load]);

    const waiting = exports?.some((item) => item.status === 'queued' || item.status === 'running') ?? false;
    useEffect(() => {
        if (!waiting) return undefined;
        const timer = setInterval(load, 3000);
        return () => clearInterval(timer);
    }, [waiting, load]);

    async function request(format: 'pdf' | 'xlsx') {
        setBusy(format);
        setError(null);
        try {
            await ensureCsrfCookie();
            const body = Object.fromEntries(Object.entries({ ...filters, format }).filter(([, value]) => value !== ''));
            const response = await api.post<{ data: ReportExport }>('/reports/exports', body);
            setExports((current) => [response.data.data, ...(current ?? []).filter((item) => item.id !== response.data.data.id)]);
        } catch (caught) {
            setError(toApiError(caught).message);
        } finally {
            setBusy(null);
        }
    }

    return (
        <Panel title="Export" aside={<span className="pt-2 text-xs text-ink-500">Same scope as the report in view</span>}>
            <div className="flex flex-wrap gap-3">
                <button type="button" className={button.primary} disabled={busy !== null} onClick={() => request('pdf')}>
                    <FileText aria-hidden="true" className="size-5" strokeWidth={1.75} />{busy === 'pdf' ? 'Requesting…' : 'Export PDF'}
                </button>
                <button type="button" className={button.secondary} disabled={busy !== null} onClick={() => request('xlsx')}>
                    <FileSpreadsheet aria-hidden="true" className="size-5" strokeWidth={1.75} />{busy === 'xlsx' ? 'Requesting…' : 'Export Excel'}
                </button>
            </div>
            {error && <div className="mt-3"><Alert kind="error">{error}</Alert></div>}

            <h3 className="mt-6 text-lg text-ink-900">My exports</h3>
            {!exports && !error && <p className="mt-2 text-sm text-ink-600">Loading…</p>}
            {exports && exports.length === 0 && <p className="mt-2 text-sm text-ink-600">You have not exported a report yet.</p>}
            {exports && exports.length > 0 && (
                <ul className="mt-2 divide-y divide-ink-200 text-sm" aria-live="polite">
                    {exports.map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                            <span className="min-w-0">
                                <span className="block truncate font-medium text-ink-900">{item.file_name}</span>
                                <span className="block text-ink-600">
                                    Requested {formatDateTime(item.created_at)}
                                    {item.status === 'failed' && item.error && ` · ${item.error}`}
                                </span>
                            </span>
                            <span className="flex items-center gap-3">
                                <Tag tone={statusTag[item.status].tone}>{statusTag[item.status].label}</Tag>
                                {item.status === 'ready' && (
                                    <a href={`/api/v1/reports/exports/${item.id}/download`} className={button.outline} download>
                                        <Download aria-hidden="true" className="size-4" strokeWidth={1.75} />
                                        Download<span className="sr-only"> {item.file_name}</span>
                                    </a>
                                )}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </Panel>
    );
}
