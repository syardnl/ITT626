import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Card, PriorityTag, button } from '../../components/ui';
import { api, formatDateTime, toApiError, type ComplaintDetail } from '../../lib/api';

/**
 * The Manager's advisory AI Category and Priority (design §10, issue #69), kept visibly apart from
 * the rule-based Priority Score: it changes nothing until the Manager classifies the Complaint.
 */
export function AiSuggestionCard({ complaint, onChanged }: { complaint: ComplaintDetail; onChanged: (complaint: ComplaintDetail) => void }) {
    const suggestion = complaint.ai_suggestion;
    const [checking, setChecking] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (suggestion === undefined) return null;

    async function checkAgain() {
        setChecking(true);
        setError(null);
        try {
            const response = await api.get<{ data: ComplaintDetail }>(`/complaints/${complaint.id}`);
            onChanged(response.data.data);
        } catch (caught) {
            setError(toApiError(caught).message);
        } finally {
            setChecking(false);
        }
    }

    return (
        <Card as="section" className="p-6">
            <h2 className="flex items-center gap-2 text-[22px] font-light">
                <Sparkles aria-hidden="true" className="size-5 text-brand-600" strokeWidth={1.75} />
                AI suggestion <span className="text-sm text-ink-500">(advisory)</span>
            </h2>

            {(!suggestion || suggestion.status === 'unavailable') && (
                <p className="mt-3 text-sm text-ink-600">Suggestion unavailable. AI is switched off; classify as usual.</p>
            )}
            {suggestion?.status === 'pending' && (
                <div className="mt-3 space-y-3">
                    <p className="text-sm text-ink-600">Suggestion pending. It usually takes a few seconds.</p>
                    <button type="button" className={button.secondary} disabled={checking} onClick={checkAgain}>
                        {checking ? 'Checking…' : 'Check again'}
                    </button>
                </div>
            )}
            {suggestion?.status === 'failed' && (
                <p className="mt-3 text-sm text-ink-600">Suggestion failed{suggestion.error ? `: ${suggestion.error}` : '.'} Classify as usual.</p>
            )}
            {suggestion?.status === 'succeeded' && suggestion.category && suggestion.priority && (
                <div className="mt-3 space-y-3">
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                            <dt className="text-ink-600">Category</dt>
                            <dd className="mt-1 font-medium text-ink-900">{suggestion.category.name}</dd>
                        </div>
                        <div>
                            <dt className="text-ink-600">Priority</dt>
                            <dd className="mt-1"><PriorityTag priority={suggestion.priority} /></dd>
                        </div>
                    </dl>
                    {suggestion.explanation && <p className="text-sm leading-relaxed text-ink-700">{suggestion.explanation}</p>}
                    <p className="text-xs text-ink-500">
                        {suggestion.model}{suggestion.generated_at && ` · ${formatDateTime(suggestion.generated_at)}`}. You decide the Category and Priority; this changes nothing.
                    </p>
                </div>
            )}
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        </Card>
    );
}
