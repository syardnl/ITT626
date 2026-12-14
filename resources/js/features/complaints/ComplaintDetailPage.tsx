import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Alert } from '../../components/Alert';
import { SlaBadge } from '../../components/SlaBadge';
import { Card, PriorityTag, StatusTag, Tag, button } from '../../components/ui';
import {
    affectedUnitsLabel, api, categoryName, formatDateTime, isFullComplaint, priorityLabel, setFollowing, toApiError, urgencyLabel,
    type ComplaintDetail, type ComplaintStatus, type ComplaintSummary,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { AiSuggestionCard } from './AiSuggestionCard';
import { ComplaintTimeline } from './ComplaintTimeline';
import { ConfirmResolutionPanel, RatingGiven } from './ConfirmResolutionPanel';
import { AssignmentPanel } from './AssignmentPanel';
import { MaintenanceRecords } from './MaintenanceRecords';
import { ReviewPanel } from './ReviewPanel';
import { SlaDeadlines } from './SlaDeadlines';
import { TechnicianWorkPanel } from './TechnicianWorkPanel';
import { VerifyWorkPanel } from './VerifyWorkPanel';

export function ComplaintDetailPage() {
    const { id } = useParams();
    const justReported = (useLocation().state as { justReported?: string } | null)?.justReported;
    const [complaint, setComplaint] = useState<ComplaintDetail | ComplaintSummary | null>(null);
    const [error, setError] = useState<string | null>(null);
    // A Resident who sees the full Complaint is its reporter; Followers get the summary instead.
    const { account } = useAuth();

    useEffect(() => {
        api.get<{ data: ComplaintDetail | ComplaintSummary }>(`/complaints/${id}`)
            .then((response) => setComplaint(response.data.data))
            .catch((caught) => {
                const apiError = toApiError(caught);
                setError(apiError.status === 404 ? 'This Complaint does not exist or you cannot view it.' : apiError.message);
            });
    }, [id]);

    if (error) return <Alert kind="error">{error}</Alert>;
    if (!complaint) return <p>Loading…</p>;
    if (!isFullComplaint(complaint)) return <FollowedComplaint complaint={complaint} />;

    const office = account?.role === 'manager' || account?.role === 'administrator';
    const reportPhotos = complaint.evidence.filter((photo) => photo.type === 'report_photo');
    const back = { resident: '/resident/complaints', manager: '/manager/complaints', administrator: '/admin/complaints', technician: '/technician' }[account?.role ?? 'resident'];
    const facts: [string, string][] = [
        ['Location', `${complaint.location.name} (${complaint.location.code})`],
        ['Category', categoryName(complaint.category)],
        ['Urgency', urgencyLabel[complaint.urgency]],
        ['Affected', affectedUnitsLabel[complaint.affected_units]],
        ['Essential service down', complaint.essential_service_down ? 'Yes' : 'No'],
        ['Reported', formatDateTime(complaint.created_at)],
    ];

    return (
        <article className="space-y-4">
            {justReported && <Alert kind="success">Thank you. Your Complaint {justReported} has been sent to the management office.</Alert>}

            <div className={`grid items-start gap-4 ${account?.role === 'technician' ? 'xl:grid-cols-2' : 'lg:grid-cols-[minmax(0,1fr)_360px]'}`}>
                <div className="min-w-0 space-y-4">
                    <Card as="section" className="space-y-5 p-6 md:p-7">
                        <Link to={back} className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-600 hover:text-ink-900 focus:outline-2 focus:outline-brand-600">
                            <ArrowLeft aria-hidden="true" className="size-4" /> {account?.role === 'technician' ? 'My tasks' : 'Complaints'} <span aria-hidden="true">/</span> {complaint.reference_no}
                        </Link>
                        <header className="flex flex-wrap items-start justify-between gap-3">
                            <h1 className="min-w-0 text-3xl font-light tracking-tight md:text-[38px] md:leading-tight">{complaint.title}</h1>
                            <div className="flex flex-wrap items-center gap-1.5 pt-2">
                                <PriorityTag priority={complaint.priority} />
                                <StatusTag status={complaint.status} />
                                {complaint.safety_risk && <Tag tone="coral">⚠ Safety risk</Tag>}
                            </div>
                        </header>
                        {complaint.sla_status && <SlaBadge status={complaint.sla_status} />}
                        <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-700">{complaint.description}</p>
                        <Progress status={complaint.status} />
                        <dl className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                            {facts.map(([label, value]) => (
                                <div key={label} className="rounded-xl bg-white p-3.5">
                                    <dt className="text-xs text-ink-500">{label}</dt>
                                    <dd className="mt-0.5 text-[15px] font-medium">{value}</dd>
                                </div>
                            ))}
                            {complaint.reporter && (
                                <div className="rounded-xl bg-white p-3.5 sm:col-span-2 xl:col-span-3">
                                    <dt className="text-xs text-ink-500">Reported by</dt>
                                    <dd className="mt-0.5 text-[15px] font-medium">
                                        {complaint.reporter.name}{complaint.reporter.email && ` · ${complaint.reporter.email}`}
                                        {complaint.reporter.unit && ` · Unit ${complaint.reporter.unit.code}`}
                                    </dd>
                                </div>
                            )}
                        </dl>
                        {reportPhotos.length > 0 && (
                            <section aria-label="Photos">
                                <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                    {reportPhotos.map((photo, index) => (
                                        <li key={photo.id}>
                                            <a href={photo.url} target="_blank" rel="noreferrer" className="block focus:outline-2 focus:outline-offset-2 focus:outline-brand-600">
                                                <img
                                                    src={photo.url} alt={`Photo ${index + 1} of ${reportPhotos.length}`} loading="lazy"
                                                    width={photo.width} height={photo.height} className="aspect-[4/3] w-full rounded-xl object-cover"
                                                />
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </Card>

                    <MaintenanceRecords complaint={complaint} />

                    <Card as="section" className="p-6 md:p-7">
                        <ComplaintTimeline
                            complaintId={complaint.id}
                            timeline={complaint.timeline}
                            commenting={complaint.status === 'closed' ? null
                                : account?.role === 'manager' || complaint.assigned_to_you ? 'manager_or_assignee'
                                : account?.role === 'resident' ? 'reporter' : null}
                            onCommented={(entry) => setComplaint({ ...complaint, timeline: [...complaint.timeline, entry] })}
                        />
                    </Card>
                </div>

                <aside className="min-w-0 space-y-4" aria-label="Actions and deadlines">
                    {account?.role === 'manager' && (
                        <>
                            <ReviewPanel complaint={complaint} onChanged={setComplaint} />
                            {/* Keyed by Complaint, so a typed reason never carries over to another one. */}
                            <VerifyWorkPanel key={complaint.id} complaint={complaint} onChanged={setComplaint} />
                            <AssignmentPanel complaint={complaint} onChanged={setComplaint} />
                        </>
                    )}
                    {account?.role === 'technician' && <TechnicianWorkPanel complaint={complaint} onChanged={setComplaint} />}
                    {account?.role === 'resident' && <ConfirmResolutionPanel key={complaint.id} complaint={complaint} onChanged={setComplaint} />}
                    {complaint.rating && <RatingGiven rating={complaint.rating} byYou={account?.role === 'resident'} />}
                    <SlaDeadlines complaint={complaint} />
                    {office && (
                        <Card as="section" className="p-6">
                            <div className="flex items-end justify-between gap-3">
                                <h2 className="text-[22px] font-light">Priority score</h2>
                                <span className="text-5xl font-extralight leading-none tabular-nums">{complaint.priority_score}</span>
                            </div>
                            <p className="mt-3 text-sm leading-relaxed text-ink-600">
                                {priorityLabel[complaint.priority]} · {urgencyLabel[complaint.urgency]} urgency · {affectedUnitsLabel[complaint.affected_units].toLowerCase()}
                                {complaint.essential_service_down && ' · essential service out'}
                            </p>
                        </Card>
                    )}
                    {account?.role === 'manager' && <AiSuggestionCard complaint={complaint} onChanged={setComplaint} />}
                </aside>
            </div>
        </article>
    );
}

const steps = ['Reported', 'Reviewed', 'Assigned', 'In progress', 'Resolved', 'Closed'];
const stepOf: Record<ComplaintStatus, number> = {
    reported: 0, under_review: 1, assigned: 2, returned: 2, in_progress: 3, pending_verification: 3, resolved: 4, closed: 5,
};

/** Where the Complaint is along its way: done steps dark, the current one blue, the rest grey. Read out as text. */
function Progress({ status }: { status: ComplaintStatus }) {
    const at = stepOf[status];
    return (
        <ol className="grid grid-cols-3 gap-x-1.5 gap-y-3 sm:grid-cols-6" aria-label={`Progress: step ${at + 1} of ${steps.length}, ${steps[at]}`}>
            {steps.map((step, index) => (
                <li key={step} aria-current={index === at ? 'step' : undefined} className="space-y-2">
                    <span aria-hidden="true" className={`block h-1.5 rounded-full ${index < at ? 'bg-ink-900' : index === at ? 'bg-brand-500' : 'bg-ink-200'}`} />
                    <span className={`block text-xs ${index === at ? 'font-semibold text-ink-900' : index < at ? 'text-ink-900' : 'text-ink-500'}`}>{step}</span>
                </li>
            ))}
        </ol>
    );
}

/** What a Follower sees: the summary only, never the reporter, description or photos. */
function FollowedComplaint({ complaint }: { complaint: ComplaintSummary }) {
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function unfollow() {
        setBusy(true);
        setError(null);
        try {
            await setFollowing(complaint.id, false);
            navigate('/resident/complaints?scope=following');
        } catch (caught) {
            setError(toApiError(caught).message);
            setBusy(false);
        }
    }

    return (
        <Card as="article" className="mx-auto max-w-3xl space-y-5 p-6 md:p-7">
            <header className="space-y-2">
                <p className="text-sm text-ink-600">{complaint.reference_no} · You are following this Complaint</p>
                <h1 className="text-3xl font-light tracking-tight md:text-[38px] md:leading-tight">{complaint.title}</h1>
                <StatusTag status={complaint.status} />
            </header>

            {error && <Alert kind="error">{error}</Alert>}

            <Progress status={complaint.status} />

            <dl className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl bg-white p-3.5"><dt className="text-xs text-ink-500">Category</dt><dd className="mt-0.5 font-medium">{categoryName(complaint.category)}</dd></div>
                <div className="rounded-xl bg-white p-3.5"><dt className="text-xs text-ink-500">Reported</dt><dd className="mt-0.5 font-medium">{formatDateTime(complaint.created_at)}</dd></div>
            </dl>

            <p className="text-sm text-ink-600">Another Resident reported this, so only its progress is shown here.</p>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={unfollow} disabled={busy} className={button.outline}>
                    {busy ? 'Unfollowing…' : 'Unfollow'}
                </button>
                <Link to="/resident/complaints?scope=following" className={`${button.link} inline-flex min-h-11 items-center px-2`}>Back to Following</Link>
            </div>
        </Card>
    );
}
