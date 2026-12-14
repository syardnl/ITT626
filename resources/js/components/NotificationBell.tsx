import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { fetchNotifications, notificationsChanged } from '../lib/notifications';

const REFRESH_MS = 60_000;

/**
 * The header bell: the unread count, fetched on every page change and every minute while
 * signed in (it unmounts on sign-out, which stops the timer). Links to the notifications page.
 */
export function NotificationBell({ to }: { to: string }) {
    const { pathname } = useLocation();
    const [unread, setUnread] = useState(0);

    useEffect(() => {
        let cancelled = false;
        const refresh = () => fetchNotifications()
            .then((page) => { if (!cancelled) setUnread(page.meta.unread_count); })
            .catch(() => { /* keep the last count; the next refresh tries again */ });

        refresh();
        const timer = window.setInterval(refresh, REFRESH_MS);
        window.addEventListener(notificationsChanged, refresh);

        return () => {
            cancelled = true;
            window.clearInterval(timer);
            window.removeEventListener(notificationsChanged, refresh);
        };
    }, [pathname]);

    const label = unread === 0 ? 'Notifications, none unread' : `Notifications, ${unread} unread`;

    return (
        <Link
            to={to} aria-label={label} title={label}
            className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-ink-900 hover:bg-ink-100 focus:outline-2 focus:outline-brand-600"
        >
            <Bell aria-hidden="true" className="size-[22px]" strokeWidth={1.75} />
            {unread > 0 && (
                <span aria-hidden="true" className="absolute right-1 top-1 min-w-4.5 rounded-full border-2 border-ink-50 bg-brand-600 px-1 text-center text-[10px] font-semibold leading-3.5 text-white">
                    {unread > 99 ? '99+' : unread}
                </span>
            )}
        </Link>
    );
}
