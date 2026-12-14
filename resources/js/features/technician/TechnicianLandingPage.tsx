import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '../../components/Alert';
import { ComplaintCard, shortDate } from '../../components/ComplaintCard';
import { SlaBadge } from '../../components/SlaBadge';
import { CountHeading, PageHeader, PriorityTag, StatCard, StatusTag, Tag, button } from '../../components/ui';
import { api, formatDateTime, propertyTimeZone, toApiError, type Technician, type TechnicianTask, type TechnicianTaskGroups } from '../../lib/api';
import { useAuth } from '../../lib/auth';

const columns: { key: 'new' | 'in_progress' | 'returned'; title: string; empty: string; action: string; primary?: boolean }[] = [
    { key: 'new', title: 'Assigned', empty: 'No new tasks.', action: 'Start work' },
    { key: 'in_progress', title: 'In progress', empty: 'Nothing in progress.', action: 'Complete work', primary: true },
    { key: 'returned', title: 'Returned', empty: 'Nothing has been sent back to you.', action: 'Fix again' },
];

/** A Technician's home page (pen.dev "Technician · Home"): today's figures, the active tasks in three columns, most
 * urgent first, then completed work and work reassigned to others (read-only). */
export function TechnicianLandingPage() {
    const { account } = useAuth();
    const [tasks, setTasks] = useState<TechnicianTaskGroups | null>(null);
    const [profile, setProfile] = useState<Technician | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: TechnicianTaskGroups }>('/technician/tasks')
            .then((response) => setTasks(response.data.data))
            .catch((caught) => setError(toApiError(caught).message));
        api.get<{ data: Technician }>('/technician/profile')
            .then((response) => setProfile(response.data.data))
            .catch(() => setProfile(null));
    }, []);

    const active = tasks ? tasks.new.length + tasks.in_progress.length + tasks.returned.length : 0;
    const today = new Intl.DateTimeFormat('en-MY', { weekday: 'long', day: 'numeric', month: 'short', timeZone: propertyTimeZone }).format(new Date());

    return (
        <section className="space-y-6">
            <PageHeader
                title={tasks ? `${active} active ${active === 1 ? 'task' : 'tasks'}, ${account?.name.split(' ')[0]}` : `Welcome, ${account?.name}`}
                subtitle={`Today, ${today}`}
            />
            {error && <Alert kind="error">{error}</Alert>}
            {!tasks && !error && <p className="text-ink-600">Loading your tasks…</p>}
            {tasks && (
                <>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <StatCard
                            title="Active tasks" value={profile ? `${active} / ${profile.max_tasks}` : active}
                            tag={profile && (active < profile.max_tasks
                                ? <Tag tone="lime">{profile.max_tasks - active} {profile.max_tasks - active === 1 ? 'slot' : 'slots'} left</Tag>
                                : <Tag tone="sun">Full</Tag>)}
                        />
                        <StatCard title="Completed" value={tasks.completed.length} tag={<Tag tone="blueSoft">Work sent</Tag>} />
                        <StatCard title="Returned" value={tasks.returned.length} tag={tasks.returned.length > 0 && <Tag tone="coral">Needs redo</Tag>} />
                        <StatCard title="Reassigned" value={tasks.history.length} tag={<Tag tone="muted">Read-only</Tag>} />
                    </div>

                    <div className="grid gap-4 lg:grid-cols-3">
                        {columns.map((column) => (
                            <section key={column.key} aria-label={column.title} className="flex flex-col gap-4">
                                <CountHeading count={tasks[column.key].length}>{column.title}</CountHeading>
                                {tasks[column.key].length === 0 && <p className="rounded-xl border border-dashed border-ink-300 p-5 text-sm text-ink-600">{column.empty}</p>}
                                {tasks[column.key].map((task) => (
                                    <div key={task.id} className="flex flex-col gap-3">
                                        <TaskCard task={task} />
                                        <Link to={`/technician/complaints/${task.id}`} className={`${column.primary ? button.primary : `${button.secondary} ring-0`} min-h-12`}>
                                            {column.action} <ArrowRight aria-hidden="true" className="size-4" />
                                            <span className="sr-only">: {task.title}</span>
                                        </Link>
                                    </div>
                                ))}
                            </section>
                        ))}
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                        <TaskTable title="Completed work" tasks={tasks.completed} empty="No completed work yet." />
                        <TaskTable title="Reassigned to others" tasks={tasks.history} empty="Nothing has been reassigned away from you." />
                    </div>
                </>
            )}
        </section>
    );
}

function TaskCard({ task }: { task: TechnicianTask }) {
    return (
        <ComplaintCard
            to={`/technician/complaints/${task.id}`}
            highlight={task.priority === 'critical'}
            tags={<><PriorityTag priority={task.priority} />{task.sla_status?.state === 'breached' && <Tag tone="coral">SLA breached</Tag>}</>}
            title={task.title}
            description={`${task.location.name} (${task.location.code})`}
            date={`Assigned ${shortDate(task.assigned_at, propertyTimeZone)}`}
            extras={<span className="text-ink-500">{task.reference_no}</span>}
        />
    );
}

function TaskTable({ title, tasks, empty }: { title: string; tasks: TechnicianTask[]; empty: string }) {
    return (
        <section className="rounded-xl bg-ink-50 p-6">
            <h2 className="text-[22px] font-light">{title} <span className="text-base text-ink-500">({tasks.length})</span></h2>
            {tasks.length === 0 ? <p className="mt-3 text-sm text-ink-600">{empty}</p> : (
                <ul className="mt-3 divide-y divide-ink-200">
                    {tasks.map((task) => (
                        <li key={task.id} className="py-3">
                            <Link to={`/technician/complaints/${task.id}`} className="font-medium underline-offset-2 hover:underline focus:outline-2 focus:outline-brand-600">{task.title}</Link>
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-600">
                                <StatusTag status={task.status} /> {task.reference_no} · assigned {formatDateTime(task.assigned_at)}
                            </p>
                            {task.sla_status && <p className="mt-2"><SlaBadge status={task.sla_status} /></p>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
