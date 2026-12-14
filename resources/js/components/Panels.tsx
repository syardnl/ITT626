import type { ReactElement, ReactNode } from 'react';
import { ResponsiveContainer } from 'recharts';
import { Card } from './ui';

/** Shared by the dashboard and the Reports page: a titled card, an accessible chart and SLA compliance figures. */

export interface Compliance {
    met: number;
    eligible: number;
    excluded_not_due: number;
    rate: number | null;
}

export const CHART_BLUE = '#0e979e'; // brand-500 (logo teal)
export const CHART_LINE = '#dde5ec'; // ink-200

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function Panel({ title, aside, children, className = '' }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <Card as="article" className={`p-6 ${className}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-2xl font-light text-ink-900">{title}</h2>
                {aside}
            </div>
            <div className="mt-4">{children}</div>
        </Card>
    );
}

/** A Recharts chart with its text summary; the chart itself is hidden from screen readers, which read the summary. */
export function Chart({ summary, height = 220, children }: { summary: string; height?: number; children: ReactElement }) {
    return (
        <figure>
            <div aria-hidden="true" style={{ height }}>
                <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
            </div>
            <figcaption className="mt-2 text-sm text-ink-600">{summary}</figcaption>
        </figure>
    );
}

export function ComplianceFigure({ label, figure }: { label: string; figure: Compliance }) {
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

export const money = (amount: number, currency = 'MYR') => new Intl.NumberFormat('en-MY', { style: 'currency', currency }).format(amount);
