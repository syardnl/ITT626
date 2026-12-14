import { useEffect, useState, type FormEvent } from 'react';
import { Info } from 'lucide-react';
import { Alert } from '../../components/Alert';
import { PageHeader } from '../../components/ui';
import { SubmitButton } from '../../components/SubmitButton';
import { TextField } from '../../components/TextField';
import {
    api, ensureCsrfCookie, formatDateTime, formatMinutes, priorityLabel, toApiError,
    type ApiError, type SlaRule,
} from '../../lib/api';

/** The four SLA Targets, one per Priority; each saved change raises the rule version. */
export function SlaTargetsPage() {
    const [rules, setRules] = useState<SlaRule[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: SlaRule[] }>('/admin/sla-rules')
            .then((res) => setRules(res.data.data))
            .catch((e) => setLoadError(toApiError(e).message));
    }, []);

    function onSaved(saved: SlaRule) {
        setRules((list) => list?.map((r) => (r.id === saved.id ? saved : r)) ?? null);
    }

    return (
        <section className="space-y-6">
            <PageHeader title="SLA targets" subtitle="Maximum time allowed at each priority, counted in calendar minutes: nights, weekends and holidays included." />
            {loadError && <Alert kind="error">{loadError}</Alert>}
            {!rules && !loadError && <p role="status" className="text-ink-600">Loading SLA Targets…</p>}
            {rules && (
                <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="SLA Targets">
                    {rules.map((rule) => <li key={rule.id}><SlaRuleCard rule={rule} onSaved={onSaved} /></li>)}
                </ul>
            )}
            <p className="flex items-center gap-3 rounded-xl bg-sun px-5 py-4 text-sm">
                <Info aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
                Changes apply to new complaints only. Complaints already open keep the targets they started with.
            </p>
        </section>
    );
}

const swatch = { critical: 'bg-ink-900', high: 'bg-sun', medium: 'bg-brand-500', low: 'bg-lime' } as const;

function SlaRuleCard({ rule, onSaved }: { rule: SlaRule; onSaved: (rule: SlaRule) => void }) {
    const [response, setResponse] = useState(String(rule.response_minutes));
    const [resolution, setResolution] = useState(String(rule.resolution_minutes));
    const [error, setError] = useState<ApiError | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const id = `sla-${rule.priority}`;

    async function onSubmit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            await ensureCsrfCookie();
            const res = await api.patch<{ data: SlaRule }>(`/admin/sla-rules/${rule.id}`, {
                response_minutes: Number(response),
                resolution_minutes: Number(resolution),
            });
            const saved = res.data.data;
            onSaved(saved);
            setNotice(saved.version === rule.version ? 'Nothing changed.' : `Saved as rule version ${saved.version}.`);
        } catch (e) {
            setError(toApiError(e));
        } finally {
            setBusy(false);
        }
    }

    /** Read the typed minutes back in hours and days, so 1440 is plainly "1 day". */
    const hint = (value: string) => {
        const minutes = Number(value);
        return Number.isInteger(minutes) && minutes > 0 ? `Whole minutes · ${formatMinutes(minutes)}` : 'Whole minutes, at least 1.';
    };

    return (
        <form onSubmit={onSubmit} aria-labelledby={`${id}-heading`} className="flex h-full flex-col gap-4 rounded-xl bg-ink-50 p-6">
            <div className="flex items-start justify-between gap-2">
                <h2 id={`${id}-heading`} className="text-3xl font-light text-ink-900">{priorityLabel[rule.priority]}</h2>
                <span aria-hidden="true" className={`size-7 rounded-lg ${swatch[rule.priority]}`} />
            </div>
            <p className="text-sm text-ink-600">
                Respond within <span className="font-semibold text-ink-900">{formatMinutes(rule.response_minutes)}</span>,
                resolve within <span className="font-semibold text-ink-900">{formatMinutes(rule.resolution_minutes)}</span>.
            </p>
            {notice && <Alert kind="success">{notice}</Alert>}
            {error && Object.keys(error.errors).length === 0 && <Alert kind="error">{error.message}</Alert>}
            <TextField
                id={`${id}-response`} label="Response target (minutes)" type="number" inputMode="numeric" min={1} step={1} required
                value={response} onChange={(e) => setResponse(e.target.value)} error={error?.errors.response_minutes?.[0]} hint={hint(response)}
            />
            <TextField
                id={`${id}-resolution`} label="Resolution target (minutes)" type="number" inputMode="numeric" min={1} step={1} required
                value={resolution} onChange={(e) => setResolution(e.target.value)} error={error?.errors.resolution_minutes?.[0]} hint={hint(resolution)}
            />
            <div className="mt-auto space-y-3">
                <SubmitButton busy={busy} label="Save targets" busyLabel="Saving…" />
                <p className="text-xs text-ink-500">Version {rule.version}{rule.updated_at && ` · changed ${formatDateTime(rule.updated_at)}`}</p>
            </div>
        </form>
    );
}
