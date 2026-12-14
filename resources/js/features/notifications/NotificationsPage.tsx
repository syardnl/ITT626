import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, Bell, CheckCheck, CircleCheck, ClipboardCheck, Eye, Inbox, RotateCcw, UserCheck, Wrench, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Alert } from '../../components/Alert';
import { PageHeader, button } from '../../components/ui';
import { formatDateTime, toApiError } from '../../lib/api';
import { fetchNotifications, markAllRead, markRead, type AppNotification, type NotificationPage } from '../../lib/notifications';

/** The signed-in account's notifications, newest first; opening one marks it read. */
export function NotificationsPage() {
    const navigate = useNavigate();
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<NotificationPage | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(() => {
        fetchNotifications(page).then(setResult).catch((caught) => setError(toApiError(caught).message));
    }, [page]);
    useEffect(load, [load]);

    async function open(notification: AppNotification) {
        try {
            if (!notification.read_at) await markRead(notification.id);
        } catch {
            // Opening the Complaint matters more than the read mark; it stays unread.
        }
        navigate(notification.link);
    }

    async function readAll() {
        setBusy(true);
        setError(null);
        try {
            await markAllRead();
            load();
        } catch (caught) {
            setError(toApiError(caught).message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="space-y-5">
            <PageHeader title="Notifications" subtitle={result ? `${result.meta.unread_count} unread` : undefined}>
                {result && result.meta.unread_count > 0 && (
                    <button type="button" onClick={readAll} disabled={busy} className={`${button.primary} min-h-12`}>
                        <CheckCheck aria-hidden="true" className="size-[18px]" /> {busy ? 'Marking…' : 'Mark all as read'}
                    </button>
                )}
            </PageHeader>
            {error && <Alert kind="error">{error}</Alert>}
            {!result && !error && <p className="text-ink-600">Loading…</p>}
            {result && result.data.length === 0 && <p className="rounded-xl bg-ink-50 p-6 text-ink-600">You have no notifications yet.</p>}
            {result && result.data.length > 0 && (
                <ul className="space-y-1 rounded-xl bg-ink-50 p-2">
                    {result.data.map((notification) => {
                        const { icon: Icon, tone } = look(notification.event);
                        const unread = !notification.read_at;
                        return (
                            <li key={notification.id}>
                                <button
                                    type="button" onClick={() => void open(notification)}
                                    className={`flex w-full items-center gap-4 rounded-xl p-4 text-left focus:outline-2 focus:outline-brand-600 ${unread ? 'bg-white hover:bg-white/70' : 'hover:bg-white/60'}`}
                                >
                                    <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                                        <Icon className="size-5" strokeWidth={1.75} />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className={`block text-[15px] ${unread ? 'font-semibold' : ''}`}>
                                            {unread && <span className="sr-only">New: </span>}
                                            {notification.message}
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-right text-[13px] text-ink-500">{formatDateTime(notification.created_at)}</span>
                                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${unread ? 'bg-brand-500' : 'bg-transparent'}`} />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
            {result && result.meta.last_page > 1 && (
                <nav aria-label="Pages" className="flex items-center gap-3">
                    <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={button.secondary}>Newer</button>
                    <span className="text-sm text-ink-600">Page {result.meta.current_page} of {result.meta.last_page}</span>
                    <button type="button" disabled={page >= result.meta.last_page} onClick={() => setPage(page + 1)} className={button.secondary}>Older</button>
                </nav>
            )}
        </section>
    );
}

/** An icon and tile colour per kind of event, as in the pen.dev list; the message itself always says what happened. */
function look(event: string): { icon: LucideIcon; tone: string } {
    switch (event) {
        case 'sla_breached': return { icon: AlarmClock, tone: 'bg-ink-900 text-white' };
        case 'work_pending_verification': return { icon: ClipboardCheck, tone: 'bg-sun text-ink-900' };
        case 'complaint_submitted': return { icon: Inbox, tone: 'bg-lime text-ink-900' };
        case 'resident_returned':
        case 'work_returned': return { icon: RotateCcw, tone: 'bg-coral text-ink-900' };
        case 'assigned_to_you':
        case 'your_complaint_assigned': return { icon: UserCheck, tone: 'bg-brand-200 text-ink-900' };
        case 'work_started': return { icon: Wrench, tone: 'bg-brand-200 text-ink-900' };
        case 'your_complaint_resolved': return { icon: CircleCheck, tone: 'bg-lime text-ink-900' };
        case 'followed_complaint_changed': return { icon: Eye, tone: 'bg-brand-100 text-ink-900' };
        default: return { icon: Bell, tone: 'bg-brand-100 text-ink-900' };
    }
}
