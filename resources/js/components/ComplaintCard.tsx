import type { ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import { Link } from 'react-router';

/**
 * The pen.dev ComplaintCard: a tag on top, the title, a line about it, an optional person, then the date
 * and any extras along a ruled footer. The whole card is one link; `highlight` paints it blue for the
 * item that most needs attention.
 */
export function ComplaintCard({ to, tags, title, description, person, date, extras, highlight = false }: {
    to: string;
    tags: ReactNode;
    title: string;
    description?: ReactNode;
    person?: ReactNode;
    date: string;
    extras?: ReactNode;
    highlight?: boolean;
}) {
    return (
        <Link
            to={to}
            className={`group flex flex-col gap-3.5 rounded-xl p-5 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 ${
                highlight ? 'bg-brand-200 hover:bg-brand-300/70' : 'bg-ink-50 hover:bg-white'
            }`}
        >
            <span className="flex flex-wrap items-center gap-1.5">{tags}</span>
            <span className="text-lg font-semibold leading-snug text-ink-900 group-hover:underline">{title}</span>
            {description && <span className={`text-sm leading-relaxed ${highlight ? 'text-ink-700' : 'text-ink-600'}`}>{description}</span>}
            {person}
            <span className={`mt-auto flex items-center justify-between gap-3 border-t pt-3.5 text-sm ${highlight ? 'border-ink-900/10 text-ink-700' : 'border-ink-200 text-ink-600'}`}>
                <span className="inline-flex items-center gap-1.5">
                    <CalendarDays aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
                    {date}
                </span>
                {extras && <span className="flex items-center gap-3.5">{extras}</span>}
            </span>
        </Link>
    );
}

/** "29 Nov" in the Property's timezone. */
export function shortDate(utc: string, timeZone: string): string {
    return new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', timeZone }).format(new Date(utc));
}
