import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import { Alert } from '../../components/Alert';
import { ComplaintCard, shortDate } from '../../components/ComplaintCard';
import { Pager, PageHeader, PriorityTag, StatusTag, Tabs, button } from '../../components/ui';
import {
    api, categoryName, propertyTimeZone, toApiError,
    type Complaint, type ComplaintSummary, type Paginated,
} from '../../lib/api';

type Scope = 'mine' | 'following';

const tabs: { scope: Scope; label: string }[] = [
    { scope: 'mine', label: 'Reported by me' },
    { scope: 'following', label: 'Following' },
];

/** A Resident's own Complaints, or (`?scope=following`) the ones they follow until each is Closed. */
export function MyComplaintsPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const scope: Scope = searchParams.get('scope') === 'following' ? 'following' : 'mine';
    // From the home page's "waiting for your answer" card: only own Resolved Complaints.
    const awaitingOnly = scope === 'mine' && searchParams.get('status') === 'resolved';
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<Paginated<Complaint | ComplaintSummary> | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let current = true;
        setResult(null);
        setError(null);
        api.get<Paginated<Complaint | ComplaintSummary>>('/complaints', { params: { scope, page, status: awaitingOnly ? 'resolved' : undefined } })
            .then((response) => current && setResult(response.data))
            .catch((caught) => current && setError(toApiError(caught).message));
        return () => { current = false; };
    }, [scope, page, awaitingOnly]);

    function choose(next: Scope) {
        setPage(1);
        setSearchParams(next === 'mine' ? {} : { scope: next });
    }

    return (
        <section className="space-y-5">
            <PageHeader title="My complaints" subtitle="Everything you reported or follow">
                <Tabs label="Which Complaints" options={tabs.map((tab) => ({ value: tab.scope, label: tab.label }))} value={scope} onChange={choose} />
                <Link to="/resident/complaints/new" className={button.primary}>
                    <Plus aria-hidden="true" className="size-[18px]" /> Report a problem
                </Link>
            </PageHeader>

            {awaitingOnly && (
                <p className="text-sm">
                    Showing Resolved Complaints waiting for your answer.{' '}
                    <button type="button" onClick={() => choose('mine')} className={`${button.link} min-h-11`}>Show all</button>
                </p>
            )}
            {error && <Alert kind="error">{error}</Alert>}
            {!result && !error && <p className="text-ink-600">Loading…</p>}
            {result && result.data.length === 0 && (
                <p className="rounded-xl bg-ink-50 p-6 text-ink-600">
                    {awaitingOnly ? 'Nothing is waiting for your answer.'
                        : scope === 'mine'
                        ? 'You have not reported any problems yet.'
                        : 'You are not following any Complaints. When you report a problem at a Common Area, you can follow one already raised there.'}
                </p>
            )}

            {result && result.data.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {result.data.map((complaint) => (
                        <ComplaintCard
                            key={complaint.id}
                            to={`/resident/complaints/${complaint.id}`}
                            highlight={complaint.status === 'resolved' && scope === 'mine'}
                            tags={<>
                                <StatusTag status={complaint.status} />
                                {'priority' in complaint && <PriorityTag priority={complaint.priority} />}
                            </>}
                            title={complaint.title}
                            description={complaint.status === 'resolved' && scope === 'mine'
                                ? 'Repair finished. Please check and confirm it is fixed.'
                                : `${scope === 'following' ? 'Following · ' : ''}${'location' in complaint ? `${complaint.location.name} · ` : ''}${categoryName(complaint.category)}`}
                            date={shortDate(complaint.created_at, propertyTimeZone)}
                            extras={<span className="text-ink-500">{complaint.reference_no}</span>}
                        />
                    ))}
                </div>
            )}

            {result && <Pager page={result.meta.current_page} lastPage={result.meta.last_page} onPage={setPage} />}
        </section>
    );
}
