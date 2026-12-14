import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '../../components/Alert';
import { ComplaintCard, shortDate } from '../../components/ComplaintCard';
import { Card, PriorityTag, StatCard, StatusTag, Tag, button } from '../../components/ui';
import { greeting } from '../../layouts/RoleShell';
import {
    api, categoryName, complaintStatusLabel, propertyTimeZone, setFollowing, toApiError,
    type Complaint, type ComplaintStatus, type ComplaintSummary, type LocationNode, type Paginated,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

interface MyCounts {
    open: number;
    resolved: number;
}

interface BlockComplaint extends ComplaintSummary {
    place: string;
}

const LATEST = 5;
const AWAITING = 10;

/** The Block holding this Unit, from the Location tree. */
function blockOf(tree: LocationNode[], unitId: number): LocationNode | null {
    const contains = (node: LocationNode): boolean => node.id === unitId || node.children.some(contains);
    return tree.find((node) => node.type === 'block' && contains(node)) ?? null;
}

/** The Block's Common Areas at Block or Floor level, each with a readable place name. */
function commonAreasIn(block: LocationNode): { id: number; place: string }[] {
    return [
        ...block.children.filter((node) => node.type === 'common_area').map((area) => ({ id: area.id, place: area.name })),
        ...block.children.filter((node) => node.type === 'floor').flatMap((floor) => floor.children
            .filter((node) => node.type === 'common_area').map((area) => ({ id: area.id, place: area.name }))),
    ];
}

/**
 * Open Complaints raised at Common Areas in the Resident's Block, newest first. There is no
 * /dashboard endpoint yet (Phase 4), so this asks each Common Area's list of open Complaints.
 */
async function openComplaintsInBlock(unitId: number): Promise<BlockOverview> {
    const tree = (await api.get<{ data: LocationNode[] }>('/locations')).data.data;
    const block = blockOf(tree, unitId);
    if (!block) return { block: null, complaints: [], notShown: 0, failed: 0 };

    // One slow or failing Common Area must not hide the others.
    const results = await Promise.allSettled(commonAreasIn(block).map(async (area) => {
        const response = await api.get<Paginated<ComplaintSummary>>(`/locations/${area.id}/open-complaints`);
        return {
            complaints: response.data.data.map((complaint) => ({ ...complaint, place: area.place })),
            // Each list stops at its first page; count what lies beyond it.
            notShown: response.data.meta.total - response.data.data.length,
        };
    }));
    const loaded = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));

    return {
        block,
        complaints: loaded.flatMap((list) => list.complaints).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        notShown: loaded.reduce((sum, list) => sum + list.notShown, 0),
        failed: results.length - loaded.length,
    };
}

interface BlockOverview {
    /** Null when the Resident's Unit is not in the active Location tree. */
    block: LocationNode | null;
    complaints: BlockComplaint[];
    notShown: number;
    /** Common Areas whose list could not be loaded. */
    failed: number;
}

/** Open is everything not Resolved or Closed; Resolved counts Closed too, as the problem is fixed either way. */
async function myCounts(total: number): Promise<MyCounts> {
    const count = async (status: ComplaintStatus) =>
        (await api.get<Paginated<Complaint>>('/complaints', { params: { scope: 'mine', status, per_page: 1 } })).data.meta.total;
    const [resolved, closed] = await Promise.all([count('resolved'), count('closed')]);
    return { open: total - resolved - closed, resolved: resolved + closed };
}

export function ResidentLandingPage() {
    const { account } = useAuth();
    const unitId = account?.unit?.id;

    const [latest, setLatest] = useState<Complaint[] | null>(null);
    const [awaiting, setAwaiting] = useState<{ complaints: Complaint[]; total: number }>({ complaints: [], total: 0 });
    const [awaitingError, setAwaitingError] = useState<string | null>(null);
    const [counts, setCounts] = useState<MyCounts | null>(null);
    const [mineError, setMineError] = useState<string | null>(null);

    const [overview, setOverview] = useState<BlockOverview | null>(null);
    const [blockError, setBlockError] = useState<string | null>(null);
    const [followError, setFollowError] = useState<string | null>(null);

    useEffect(() => {
        let current = true;
        api.get<Paginated<Complaint>>('/complaints', { params: { scope: 'mine', per_page: LATEST } })
            .then(async (response) => {
                if (!current) return;
                setLatest(response.data.data);
                const found = await myCounts(response.data.meta.total);
                if (current) setCounts(found);
            })
            .catch((caught) => current && setMineError(toApiError(caught).message));
        // Resolved Complaints waiting for the reporter to confirm the repair or return it.
        api.get<Paginated<Complaint>>('/complaints', { params: { scope: 'mine', status: 'resolved', per_page: AWAITING } })
            .then((response) => current && setAwaiting({ complaints: response.data.data, total: response.data.meta.total }))
            .catch((caught) => current && setAwaitingError(toApiError(caught).message));
        return () => { current = false; };
    }, []);

    useEffect(() => {
        if (!unitId) return;
        let current = true;
        openComplaintsInBlock(unitId)
            .then((found) => current && setOverview(found))
            .catch((caught) => current && setBlockError(toApiError(caught).message));
        return () => { current = false; };
    }, [unitId]);

    const block = overview?.block ?? null;
    const blockComplaints = overview?.complaints;
    // Resolved ones waiting for an answer first, then the latest of the rest.
    const cards = [...awaiting.complaints, ...(latest ?? []).filter((c) => !awaiting.complaints.some((a) => a.id === c.id))].slice(0, 4);

    async function toggleFollow(complaint: BlockComplaint) {
        setFollowError(null);
        try {
            await setFollowing(complaint.id, !complaint.following);
            setOverview((current) => current && {
                ...current,
                complaints: current.complaints.map((c) => (c.id === complaint.id ? { ...c, following: !c.following } : c)),
            });
        } catch (caught) {
            setFollowError(toApiError(caught).message);
        }
    }

    return (
        <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                <section className="bg-wash flex min-h-[300px] flex-col justify-between gap-8 rounded-xl p-7 md:p-8">
                    <div>
                        <h1 className="text-4xl font-light tracking-tight md:text-[44px] md:leading-tight">{greeting()}, {account?.name.split(' ')[0]}</h1>
                        {account?.unit && (
                            <p className="mt-2 text-[15px] text-ink-700">Unit {account.unit.code}{block && ` · ${block.name}`}</p>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                        <Link to="/resident/complaints/new" className={`${button.primary} min-h-12`}>
                            <Plus aria-hidden="true" className="size-[18px]" /> Report a problem
                        </Link>
                        <Link to="/resident/complaints?scope=following" className={`${button.secondary} min-h-12 ring-0`}>Complaints I follow</Link>
                    </div>
                </section>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
                    <StatCard title="Open complaints" value={counts?.open ?? '–'} tag={counts && <Tag tone="lime">{counts.resolved} resolved</Tag>} />
                    <StatCard
                        title="Waiting for you" value={awaiting.total}
                        tag={awaiting.total > 0 && <Link to="/resident/complaints?status=resolved" className="rounded-md bg-sun px-2.5 py-1 text-[13px] font-medium text-ink-900 hover:underline focus:outline-2 focus:outline-brand-600">Confirm repair</Link>}
                    />
                </div>
            </div>

            {mineError && <Alert kind="error">{mineError}</Alert>}
            {awaitingError && <Alert kind="error">{awaitingError}</Alert>}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
                <section aria-labelledby="latest-heading" className="space-y-4">
                    <div className="flex items-center justify-between gap-3 pt-2">
                        <h2 id="latest-heading" className="text-[28px] font-light">My complaints</h2>
                        <Link to="/resident/complaints" className="inline-flex min-h-11 items-center text-sm font-medium text-ink-900 hover:underline focus:outline-2 focus:outline-brand-600">See all →</Link>
                    </div>
                    {!latest && !mineError && <p className="text-sm text-ink-600">Loading…</p>}
                    {latest?.length === 0 && <p className="rounded-xl bg-ink-50 p-6 text-ink-600">You have not reported any problems yet.</p>}
                    <div className="grid gap-4 md:grid-cols-2">
                        {cards.map((complaint) => {
                            const waiting = complaint.status === 'resolved';
                            return (
                                <ComplaintCard
                                    key={complaint.id}
                                    to={`/resident/complaints/${complaint.id}`}
                                    highlight={waiting}
                                    tags={<><StatusTag status={complaint.status} /><PriorityTag priority={complaint.priority} /></>}
                                    title={complaint.title}
                                    description={waiting ? 'Repair finished. Please check and confirm it is fixed.' : `${complaint.location.name} · ${categoryName(complaint.category)}`}
                                    date={shortDate(complaint.created_at, propertyTimeZone)}
                                    extras={<span className="text-ink-500">{complaint.reference_no}</span>}
                                />
                            );
                        })}
                    </div>
                    {awaiting.total > awaiting.complaints.length && (
                        <Link to="/resident/complaints?status=resolved" className={button.link}>See all {awaiting.total} waiting for your answer</Link>
                    )}
                </section>

                {unitId && overview?.block !== null && (
                    <Card as="section" className="space-y-4 p-6">
                        <div>
                            <h2 id="block-heading" className="text-[22px] font-light">Already reported near you</h2>
                            <p className="mt-2 text-sm leading-relaxed text-ink-600">
                                Open problems at {block?.name ?? 'your Block'}'s lifts, corridors and other common areas. Follow one instead of reporting it again.
                            </p>
                        </div>
                        {blockError && <Alert kind="error">{blockError}</Alert>}
                        {followError && <Alert kind="error">{followError}</Alert>}
                        {overview && overview.failed > 0 && (
                            <Alert kind="error">Some Common Areas could not be checked, so this list may be incomplete. Reload the page to try again.</Alert>
                        )}
                        {!blockComplaints && !blockError && <p className="text-sm text-ink-600">Loading…</p>}
                        {blockComplaints?.length === 0 && overview?.failed === 0 && <p className="text-ink-600">No open problems in your Block right now.</p>}
                        {blockComplaints && blockComplaints.length > 0 && (
                            <ul className="space-y-2.5">
                                {blockComplaints.map((complaint) => (
                                    <li key={complaint.id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-3.5">
                                        <div className="min-w-0">
                                            <p className="text-[15px] font-medium">{complaint.title}</p>
                                            <p className="mt-0.5 text-xs text-ink-500">{complaint.place} · {complaintStatusLabel[complaint.status]}</p>
                                        </div>
                                        {complaint.mine ? <Tag tone="muted">Yours</Tag> : (
                                            <button
                                                type="button" onClick={() => void toggleFollow(complaint)} aria-pressed={complaint.following}
                                                aria-label={`${complaint.following ? 'Unfollow' : 'Follow'} ${complaint.title}`}
                                                className={`min-h-11 shrink-0 rounded-xl px-3.5 text-sm font-medium focus:outline-2 focus:outline-brand-600 ${
                                                    complaint.following ? 'bg-ink-900 text-white' : 'border border-ink-900 hover:bg-ink-50'
                                                }`}
                                            >
                                                {complaint.following ? 'Following' : 'Follow'}
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {overview && overview.notShown > 0 && (
                            <p className="text-sm text-ink-600">
                                {overview.notShown} more open {overview.notShown === 1 ? 'Complaint is' : 'Complaints are'} not listed here.
                            </p>
                        )}
                    </Card>
                )}
            </div>
        </div>
    );
}
