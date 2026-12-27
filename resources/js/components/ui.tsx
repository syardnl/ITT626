import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { LucideIcon } from 'lucide-react';
import { complaintStatusLabel, priorityLabel, type ComplaintStatus, type Priority } from '../lib/api';

/*
 * The HomeFix building blocks (issue #64), matching the components in the pen.dev design:
 * Card, Tag, PageHeader, Tabs, Person, StatCard and the button looks. Colour is never the only
 * signal: every Tag carries its words.
 */

export function Card({ className = '', children, as: As = 'div' }: { className?: string; children: ReactNode; as?: 'div' | 'section' | 'article' | 'li' }) {
    return <As className={`rounded-xl bg-ink-50 ${className}`}>{children}</As>;
}

export type Tone = 'lime' | 'sun' | 'coral' | 'blue' | 'blueSoft' | 'bluePale' | 'ink' | 'muted' | 'white';

const toneClass: Record<Tone, string> = {
    lime: 'bg-lime text-ink-900',
    sun: 'bg-sun text-ink-900',
    coral: 'bg-coral text-ink-900',
    blue: 'bg-brand-600 text-white',
    blueSoft: 'bg-brand-200 text-ink-900',
    bluePale: 'bg-brand-100 text-ink-900',
    ink: 'bg-ink-900 text-white',
    muted: 'bg-ink-200 text-ink-700',
    white: 'bg-white text-ink-900 ring-1 ring-ink-200',
};

export function Tag({ tone = 'lime', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
    return (
        <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] font-medium leading-none ${toneClass[tone]} ${className}`}>
            {children}
        </span>
    );
}

export const priorityTone: Record<Priority, Tone> = { critical: 'ink', high: 'sun', medium: 'blue', low: 'lime' };

export const statusTone: Record<ComplaintStatus, Tone> = {
    reported: 'lime',
    under_review: 'bluePale',
    assigned: 'blueSoft',
    in_progress: 'blue',
    pending_verification: 'sun',
    resolved: 'lime',
    returned: 'coral',
    closed: 'muted',
};

export function PriorityTag({ priority }: { priority: Priority }) {
    return <Tag tone={priorityTone[priority]}>{priorityLabel[priority]}</Tag>;
}

export function StatusTag({ status }: { status: ComplaintStatus }) {
    return <Tag tone={statusTone[status]}>{complaintStatusLabel[status]}</Tag>;
}

/** Big light title, a quiet line under it, and controls (tabs, buttons) on the right. */
export function PageHeader({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
    return (
        <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
                <h1 className="text-3xl font-light tracking-tight text-ink-900 md:text-[38px] md:leading-tight">{title}</h1>
                {subtitle && <p className="mt-1 text-[15px] text-ink-600">{subtitle}</p>}
            </div>
            {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
        </div>
    );
}

export interface TabOption<T extends string> {
    value: T;
    label: string;
    count?: number;
}

/** The segmented filter in the page header: the chosen tab dark, the rest plain. */
export function Tabs<T extends string>({ label, options, value, onChange }: { label: string; options: TabOption<T>[]; value: T; onChange: (value: T) => void }) {
    return (
        <div role="group" aria-label={label} className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-ink-50 p-1">
            {options.map((option) => {
                const chosen = option.value === value;
                return (
                    <button
                        key={option.value} type="button" aria-pressed={chosen} onClick={() => onChange(option.value)}
                        className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-[15px] focus:outline-2 focus:outline-offset-1 focus:outline-brand-600 ${
                            chosen ? 'bg-ink-900 text-white' : 'text-ink-900 hover:bg-ink-100'
                        }`}
                    >
                        {option.label}
                        {option.count !== undefined && <span className={`text-xs tabular-nums ${chosen ? 'text-ink-300' : 'text-ink-500'}`}>{option.count}</span>}
                    </button>
                );
            })}
        </div>
    );
}

export function initialsOf(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join('');
}

const avatarTones = ['bg-brand-200 text-brand-900', 'bg-lime/60 text-ink-900', 'bg-sun/50 text-ink-900', 'bg-brand-100 text-brand-900'];

/** A rounded square with initials; the tone follows the name so a person keeps one colour. */
export function Avatar({ name, src, size = 'md', className = '' }: { name: string; src?: string | null; size?: 'md' | 'lg' | 'xl'; className?: string }) {
    const tone = avatarTones[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % avatarTones.length];
    const box = size === 'xl' ? 'size-24 rounded-3xl text-3xl' : size === 'lg' ? 'size-12 rounded-xl text-base' : 'size-10 rounded-[10px] text-sm';

    if (src) {
        return <img src={src} alt="" aria-hidden="true" className={`shrink-0 object-cover ${box} ${className}`} />;
    }

    return (
        <span aria-hidden="true" className={`flex shrink-0 items-center justify-center font-semibold ${box} ${size === 'xl' ? 'bg-ink-900 text-white' : tone} ${className}`}>
            {initialsOf(name)}
        </span>
    );
}

export function Person({ name, detail, src }: { name: string; detail?: ReactNode; src?: string | null }) {
    return (
        <span className="flex min-w-0 items-center gap-2.5">
            <Avatar name={name} src={src} />
            <span className="min-w-0">
                <span className="block truncate text-[15px] text-ink-900">{name}</span>
                {detail && <span className="block truncate text-xs text-ink-500">{detail}</span>}
            </span>
        </span>
    );

}

/** Title, a big light number and a tag in the corner. */
export function StatCard({ title, value, tag, className = '' }: { title: string; value: ReactNode; tag?: ReactNode; className?: string }) {
    return (
        <Card className={`flex flex-col gap-4 p-5 ${className}`}>
            <p className="text-xl text-ink-900">{title}</p>
            <div className="mt-auto flex items-end justify-between gap-2">
                <span className="text-[44px] font-light leading-none tracking-tight tabular-nums text-ink-900">{value}</span>
                {tag}
            </div>
        </Card>
    );
}

/** A column heading with its count in a dark circle, as above the kanban columns. */
export function CountHeading({ children, count, level = 2 }: { children: ReactNode; count: number; level?: 2 | 3 }) {
    const H = level === 2 ? 'h2' : 'h3';
    return (
        <H className="flex items-center gap-3 text-2xl font-light text-ink-900">
            {children}
            <span className="flex size-8 items-center justify-center rounded-full bg-ink-900 text-xs font-semibold text-white">{count}</span>
        </H>
    );
}

export const button = {
    primary: 'inline-flex min-h-11 items-center justify-center gap-2.5 rounded-[14px] bg-ink-900 px-5 font-medium text-white hover:bg-ink-700 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 disabled:opacity-60',
    secondary: 'inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-white px-5 font-medium text-ink-900 ring-1 ring-ink-200 hover:bg-ink-50 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 disabled:opacity-60',
    outline: 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-ink-900 px-4 text-sm font-medium text-ink-900 hover:bg-white focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 disabled:opacity-60',
    lime: 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-lime px-5 font-medium text-ink-900 hover:brightness-95 focus:outline-2 focus:outline-offset-2 focus:outline-white disabled:opacity-60',
    danger: 'inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-red-700 px-5 font-medium text-white hover:bg-red-800 focus:outline-2 focus:outline-offset-2 focus:outline-red-600 disabled:opacity-60',
    link: 'font-medium text-brand-700 underline-offset-2 hover:underline focus:outline-2 focus:outline-brand-600',
};

/** A small icon + number pair, as in the card footers. */
export function IconStat({ icon: Icon, children, label }: { icon: LucideIcon; children: ReactNode; label?: string }) {
    return (
        <span className="inline-flex items-center gap-1.5 text-sm text-ink-600" title={label}>
            <Icon aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
            {label && <span className="sr-only">{label}:</span>}
            {children}
        </span>
    );
}

/** The dark card at the foot of the sidebar, and its kin on pages. */
export function DarkCallout({ title, body, action }: { title: ReactNode; body: ReactNode; action?: { label: string; to: string } }) {
    return (
        <div className="flex flex-col gap-3 rounded-xl bg-ink-900 p-5 text-white">
            <p className="text-[22px] leading-tight">{title}</p>
            <p className="text-sm leading-relaxed text-ink-300">{body}</p>
            {action && (
                <Link to={action.to} className="mt-1 inline-flex min-h-11 items-center justify-center rounded-xl bg-white font-medium text-ink-900 hover:bg-ink-100 focus:outline-2 focus:outline-offset-2 focus:outline-white">
                    {action.label}
                </Link>
            )}
        </div>
    );
}

/** A table in a card, with quiet column headings and row lines, as on Complaints, Accounts and Audit log. */
export const table = {
    wrap: 'overflow-x-auto rounded-xl bg-ink-50 p-2',
    table: 'w-full min-w-[640px] text-left text-[15px]',
    th: 'px-4 pb-3 pt-4 text-sm font-normal text-ink-500',
    row: 'border-t border-ink-200',
    td: 'px-4 py-3.5 align-middle',
};

/** Previous / Next for a paginated list. */
export function Pager({ page, lastPage, onPage }: { page: number; lastPage: number; onPage: (page: number) => void }) {
    if (lastPage <= 1) return null;
    return (
        <nav aria-label="Pages" className="mt-4 flex items-center gap-3">
            <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className={button.secondary}>Previous</button>
            <span className="text-sm text-ink-600">Page {page} of {lastPage}</span>
            <button type="button" disabled={page >= lastPage} onClick={() => onPage(page + 1)} className={button.secondary}>Next</button>
        </nav>
    );
}
