import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Panel, plural } from '../../components/Panels';
import { Alert } from '../../components/Alert';
import { api, toApiError } from '../../lib/api';

type Share = { count: number; percent: number | null };

export interface AiAgreement {
    filters: { from: string; to: string; timezone: string };
    classified: number;
    sample: number;
    agreement: { category: Share; priority: Share; both: Share };
    excluded: { total: number; no_suggestion: number; failed_or_unavailable: number; after_decision: number };
    coverage: Share;
    not_yet_classified: number;
    models: string[];
}

const percent = (share: Share) => (share.percent === null ? '—' : `${share.percent}%`);

/**
 * How often the AI Suggestion matched the Manager's first classification (design §10, issue #70).
 * The sample size and the exclusions are always shown, so the figure is never read on its own.
 */
export function AiAgreementPanel({ from, to }: { from: string; to: string }) {
    const [report, setReport] = useState<AiAgreement | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let current = true;
        setError(null);
        api.get<{ data: AiAgreement }>('/reports/ai-agreement', { params: { from, to } })
            .then((response) => current && setReport(response.data.data))
            .catch((caught) => current && setError(toApiError(caught).message));
        return () => {
            current = false;
        };
    }, [from, to]);

    return (
        <Panel
            title="AI agreement"
            aside={<span className="flex items-center gap-1.5 pt-2 text-xs text-ink-500"><Sparkles aria-hidden="true" className="size-4" /> Agreement with Manager decisions, not verified accuracy</span>}
        >
            {error && <Alert kind="error">{error}</Alert>}
            {!report && !error && <p className="text-ink-600">Loading…</p>}
            {report && (
                <div className="space-y-4">
                    <p className="text-sm text-ink-600">
                        Complaints first classified between {report.filters.from} and {report.filters.to} ({report.filters.timezone}), compared with the latest AI suggestion made before
                        that decision. Only the date range applies; the other filters do not.
                    </p>

                    {report.sample === 0 ? (
                        <p className="rounded-xl border border-dashed border-ink-300 p-5 text-ink-600">
                            No Complaint in this range had an AI suggestion before it was classified, so there is nothing to compare.
                        </p>
                    ) : (
                        <dl className="grid gap-4 sm:grid-cols-3">
                            {([['Category agreed', report.agreement.category], ['Priority agreed', report.agreement.priority], ['Both agreed', report.agreement.both]] as const).map(([label, share]) => (
                                <div key={label} className="rounded-xl border border-ink-200 bg-white p-4">
                                    <dt className="text-sm text-ink-600">{label}</dt>
                                    <dd className="mt-1 text-3xl font-light tabular-nums text-ink-900">{percent(share)}</dd>
                                    <dd className="text-sm text-ink-600">{share.count} of {report.sample}</dd>
                                </div>
                            ))}
                        </dl>
                    )}

                    <div className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
                        <dl className="space-y-2">
                            <div className="flex justify-between gap-3"><dt className="text-ink-600">Classified in the range</dt><dd className="tabular-nums">{report.classified}</dd></div>
                            <div className="flex justify-between gap-3"><dt className="text-ink-600">Compared (sample)</dt><dd className="tabular-nums">{report.sample}</dd></div>
                            <div className="flex justify-between gap-3"><dt className="text-ink-600">Suggestion coverage</dt><dd className="tabular-nums">{percent(report.coverage)}</dd></div>
                            <div className="flex justify-between gap-3"><dt className="text-ink-600">Reported, not yet classified</dt><dd className="tabular-nums">{report.not_yet_classified}</dd></div>
                        </dl>
                        <dl className="space-y-2">
                            <div className="flex justify-between gap-3 font-medium"><dt className="text-ink-600">Left out of the sample</dt><dd className="tabular-nums">{report.excluded.total}</dd></div>
                            <div className="flex justify-between gap-3 pl-4"><dt className="text-ink-600">No suggestion</dt><dd className="tabular-nums">{report.excluded.no_suggestion}</dd></div>
                            <div className="flex justify-between gap-3 pl-4"><dt className="text-ink-600">Failed or unavailable</dt><dd className="tabular-nums">{report.excluded.failed_or_unavailable}</dd></div>
                            <div className="flex justify-between gap-3 pl-4"><dt className="text-ink-600">Came after the decision</dt><dd className="tabular-nums">{report.excluded.after_decision}</dd></div>
                        </dl>
                    </div>

                    <p className="text-sm text-ink-600">
                        {report.models.length === 0 ? 'No AI model was compared.' : `${plural(report.models.length, 'model')}: ${report.models.join(', ')}.`}
                    </p>
                </div>
            )}
        </Panel>
    );
}
