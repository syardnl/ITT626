import { useEffect, useState } from 'react';
import { Alert } from '../../components/Alert';
import { api, toApiError } from '../../lib/api';

interface Penalties {
    volume: number;
    critical: number;
    recurring: number;
    resolution: number;
    breach: number;
}

interface Snapshot {
    snapshot_date: string;
    score: number | null;
    insufficient_data: boolean;
    formula_version: number;
    components: {
        complaints: number;
        critical_complaints: number;
        active_recurring_problems: number;
        completed_repairs: number;
        average_resolution_hours: number | null;
        breached_complaints: number;
        penalties: Penalties;
    };
}

interface HealthGroup {
    key: string;
    name: string;
    block: { id: number; code: string; name: string } | null;
    latest: Snapshot | null;
    trend: { snapshot_date: string; score: number | null }[];
}

/** Bands for reading a score at a glance; a project choice, not part of formula v1. */
function band(score: number): { label: string; className: string; stroke: string } {
    if (score >= 80) return { label: 'Good', className: 'bg-green-100 text-green-900', stroke: '#15803d' };
    if (score >= 60) return { label: 'Fair', className: 'bg-amber-100 text-amber-900', stroke: '#b45309' };
    return { label: 'Poor', className: 'bg-red-100 text-red-900', stroke: '#b91c1c' };
}

const formatDay = (date: string) =>
    new Intl.DateTimeFormat('en-MY', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

const points = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** Health Scores (design §6.5): a card per Block and for the Shared Areas, with penalties and trend. */
export function HealthScoresPage() {
    const [groups, setGroups] = useState<HealthGroup[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: HealthGroup[] }>('/health')
            .then((response) => setGroups(response.data.data))
            .catch((caught) => setError(toApiError(caught).message));
    }, []);

    return (
        <section className="mx-auto max-w-5xl space-y-6">
            <div>
                <h1 className="text-2xl font-semibold md:text-3xl">Health scores</h1>
                <p className="mt-1 text-slate-600">
                    A score out of 100 for each Block and for the Shared Areas, from the Complaints reported in the last 90 days.
                    Recalculated every night after the recurring problem check.
                </p>
            </div>
            {error && <Alert kind="error">{error}</Alert>}
            {!groups && !error && <p className="text-slate-600">Loading…</p>}
            {groups && (
                <ul className="grid gap-4 md:grid-cols-2">
                    {groups.map((group) => <li key={group.key}><ScoreCard group={group} /></li>)}
                </ul>
            )}
            <p className="text-sm text-slate-600">
                Formula v1: 100 minus five penalties of up to 20 points each. Volume is 1 point per Complaint; Critical is
                5 per Critical Complaint; Recurring is 5 per active recurring problem; Resolution is 20 × average repair
                hours ÷ 72; Breaches is 20 × the share of Complaints with an SLA breach. The score is not adjusted for
                Block size, so a large Block scores lower than a small one with the same failure rate.
            </p>
        </section>
    );
}

function ScoreCard({ group }: { group: HealthGroup }) {
    const title = group.block ? `Block ${group.name}` : group.name;
    const latest = group.latest;

    return (
        <article className="h-full rounded-md border border-slate-200 bg-white p-4" aria-labelledby={`health-${group.key}`}>
            <h2 id={`health-${group.key}`} className="text-lg font-semibold">{title}</h2>
            {!latest && <p className="mt-2 text-slate-600">Not scored yet. The first score appears after the nightly calculation.</p>}
            {latest && latest.score === null && (
                <p className="mt-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">Insufficient data</span>
                    <span className="ml-2 text-sm text-slate-600">No Complaints in the last 90 days · {formatDay(latest.snapshot_date)}</span>
                </p>
            )}
            {latest && latest.score !== null && <Score snapshot={latest} score={latest.score} />}
            {group.trend.length > 0 && <Trend title={title} trend={group.trend} />}
        </article>
    );
}

function Score({ snapshot, score }: { snapshot: Snapshot; score: number }) {
    const look = band(score);
    const c = snapshot.components;
    const rows: { label: string; detail: string; penalty: number }[] = [
        { label: 'Volume', detail: `${c.complaints} Complaints`, penalty: c.penalties.volume },
        { label: 'Critical', detail: `${c.critical_complaints} Critical`, penalty: c.penalties.critical },
        { label: 'Recurring', detail: `${c.active_recurring_problems} active recurring problems`, penalty: c.penalties.recurring },
        {
            label: 'Resolution',
            detail: c.average_resolution_hours === null
                ? 'no completed repairs'
                : `${points(c.average_resolution_hours)} h average over ${c.completed_repairs} repairs`,
            penalty: c.penalties.resolution,
        },
        { label: 'Breaches', detail: `${c.breached_complaints} of ${c.complaints} breached`, penalty: c.penalties.breach },
    ];

    return (
        <>
            <p className="mt-2 flex flex-wrap items-baseline gap-2">
                <span className="text-4xl font-semibold">{points(score)}</span>
                <span className="text-slate-600">/ 100</span>
                <span className={`rounded px-2 py-0.5 text-sm font-medium ${look.className}`}>{look.label}</span>
                <span className="text-sm text-slate-600">{formatDay(snapshot.snapshot_date)} · formula v{snapshot.formula_version}</span>
            </p>
            <table className="mt-3 w-full text-sm">
                <caption className="sr-only">Penalties taken from 100</caption>
                <thead className="text-left text-slate-600">
                    <tr><th scope="col" className="py-1 font-medium">Penalty</th><th scope="col" className="py-1 font-medium">Based on</th><th scope="col" className="py-1 text-right font-medium">Points (max 20)</th></tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.label} className="border-t border-slate-100">
                            <th scope="row" className="py-1 text-left font-medium">{row.label}</th>
                            <td className="py-1 text-slate-700">{row.detail}</td>
                            <td className="py-1 text-right tabular-nums">−{points(row.penalty)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </>
    );
}

const WIDTH = 320;
const HEIGHT = 100;

/** The daily scores as a line (a gap where data was insufficient), with the same story in text. */
function Trend({ title, trend }: { title: string; trend: HealthGroup['trend'] }) {
    const scored = trend.filter((day): day is { snapshot_date: string; score: number } => day.score !== null);
    const x = (index: number) => (trend.length === 1 ? WIDTH / 2 : (index / (trend.length - 1)) * WIDTH);
    const y = (score: number) => HEIGHT - (score / 100) * HEIGHT;

    // Consecutive scored days form one segment; an insufficient-data day breaks the line.
    const segments: string[] = [];
    let current: string[] = [];
    trend.forEach((day, index) => {
        if (day.score === null) {
            if (current.length) segments.push(current.join(' '));
            current = [];
        } else {
            current.push(`${x(index).toFixed(1)},${y(day.score).toFixed(1)}`);
        }
    });
    if (current.length) segments.push(current.join(' '));

    const summary = summarize(scored, trend.length);
    const last = scored.at(-1);

    return (
        <figure className="mt-4">
            <figcaption className="text-sm font-medium">Trend, last {trend.length} {trend.length === 1 ? 'day' : 'days'}</figcaption>
            {scored.length > 0 && (
                <svg viewBox={`-4 -4 ${WIDTH + 8} ${HEIGHT + 8}`} className="mt-1 h-28 w-full" role="img" aria-label={`${title} trend. ${summary}`}>
                    {[0, 50, 100].map((score) => (
                        <line key={score} x1={0} x2={WIDTH} y1={y(score)} y2={y(score)} stroke="#e2e8f0" strokeWidth={1} />
                    ))}
                    {segments.map((segment) => (
                        segment.includes(' ')
                            ? <polyline key={segment} points={segment} fill="none" stroke={band(last!.score).stroke} strokeWidth={2} />
                            : <circle key={segment} cx={segment.split(',')[0]} cy={segment.split(',')[1]} r={3} fill={band(last!.score).stroke} />
                    ))}
                </svg>
            )}
            <p className="mt-1 text-sm text-slate-600">{summary}</p>
        </figure>
    );
}

function summarize(scored: { snapshot_date: string; score: number }[], days: number): string {
    if (scored.length === 0) return `Insufficient data on all ${days} days.`;
    const first = scored[0];
    const last = scored[scored.length - 1];
    if (scored.length === 1) return `${points(last.score)} on ${formatDay(last.snapshot_date)}; more days are needed for a trend.`;

    const change = last.score - first.score;
    const direction = Math.abs(change) < 0.5 ? 'about the same' : change > 0 ? `up ${points(change)} points` : `down ${points(-change)} points`;
    const low = Math.min(...scored.map((day) => day.score));
    const high = Math.max(...scored.map((day) => day.score));

    return `${points(first.score)} on ${formatDay(first.snapshot_date)}, ${points(last.score)} on ${formatDay(last.snapshot_date)}: ${direction}. Range ${points(low)}–${points(high)}.`;
}
