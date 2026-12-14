import { useEffect, useState } from 'react';
import { ListFilter, Search } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '../../components/Alert';
import { inputClassName } from '../../components/TextField';
import { Pager, PageHeader, PriorityTag, StatusTag, Tabs, Tag, table } from '../../components/ui';
import {
    api, categoryName, complaintStatusLabel, formatDateTime, priorities, priorityLabel, toApiError,
    type Category, type Complaint, type ComplaintStatus, type LocationNode, type Paginated,
} from '../../lib/api';

type Quick = 'all' | 'reported' | 'in_progress' | 'pending_verification' | 'breached';

const quickTabs: { value: Quick; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'reported', label: 'Awaiting review' },
    { value: 'in_progress', label: 'In progress' },
    { value: 'pending_verification', label: 'Pending verification' },
    { value: 'breached', label: 'Breached' },
];

const sorts = [
    { value: '', label: 'Newest first' },
    { value: 'created_at', label: 'Oldest first' },
    { value: '-priority', label: 'Most urgent Priority first' },
    { value: 'priority', label: 'Least urgent Priority first' },
    { value: '-reference_no', label: 'Reference, newest first' },
];

interface Filters {
    q: string;
    status: string;
    priority: string;
    category: string;
    block: string;
    safety_risk: string;
    sla: string;
    sort: string;
}

const noFilters: Filters = { q: '', status: '', priority: '', category: '', block: '', safety_risk: '', sla: '', sort: '' };

/** Every Complaint, read-only, for the office (Manager or Administrator). Detail links go under `basePath`. */
export function OfficeComplaintsPage({ basePath }: { basePath: string }) {
    const [searchParams] = useSearchParams();
    const [filters, setFilters] = useState<Filters>(() => ({
        ...noFilters,
        status: searchParams.get('status') ?? '',
        sla: searchParams.get('sla') === 'breached' ? 'breached' : '',
    }));
    const [showFilters, setShowFilters] = useState(false);
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<Paginated<Complaint> | null>(null);
    const [categories, setCategories] = useState<Category[]>([]);
    const [blocks, setBlocks] = useState<LocationNode[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [optionsError, setOptionsError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: Category[] }>('/categories').then((r) => setCategories(r.data.data)).catch((e) => setOptionsError(toApiError(e).message));
        api.get<{ data: LocationNode[] }>('/locations').then((r) => setBlocks(r.data.data.filter((node) => node.type === 'block')))
            .catch((e) => setOptionsError(toApiError(e).message));
    }, []);

    useEffect(() => {
        // A slower answer to an earlier search must not replace a newer one.
        let current = true;
        const timer = setTimeout(() => {
            const params = Object.fromEntries(Object.entries({ ...filters, q: filters.q.trim(), page: String(page) }).filter(([, v]) => v !== ''));
            api.get<Paginated<Complaint>>('/complaints', { params })
                .then((response) => { if (current) { setResult(response.data); setError(null); } })
                .catch((caught) => { if (current) setError(toApiError(caught).message); });
        }, 250);
        return () => { current = false; clearTimeout(timer); };
    }, [filters, page]);

    function set<K extends keyof Filters>(key: K, value: Filters[K]) {
        setFilters((current) => ({ ...current, [key]: value }));
        setPage(1);
    }

    const quick: Quick = filters.sla === 'breached' ? 'breached'
        : (['reported', 'in_progress', 'pending_verification'] as string[]).includes(filters.status) ? filters.status as Quick
        : 'all';

    function chooseQuick(next: Quick) {
        setFilters((current) => ({ ...current, status: next === 'all' || next === 'breached' ? '' : next, sla: next === 'breached' ? 'breached' : '' }));
        setPage(1);
    }

    const select = (id: keyof Filters, label: string, options: { value: string; label: string }[]) => (
        <div className="space-y-1">
            <label htmlFor={`filter-${id}`} className="block text-sm font-medium">{label}</label>
            <select id={`filter-${id}`} value={filters[id]} onChange={(e) => set(id, e.target.value)} className={inputClassName}>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
        </div>
    );

    return (
        <section className="space-y-5">
            <PageHeader title="Complaints" subtitle={result ? `${result.meta.total} ${result.meta.total === 1 ? 'complaint' : 'complaints'} match` : 'Loading…'}>
                <Tabs label="Show" options={quickTabs} value={quick} onChange={chooseQuick} />
            </PageHeader>

            <div className="rounded-xl bg-ink-50 p-2">
                <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="filter-q" className="sr-only">Search reference or title</label>
                    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3">
                        <Search aria-hidden="true" className="size-5 shrink-0 text-ink-900" strokeWidth={1.75} />
                        <input
                            id="filter-q" type="search" value={filters.q} onChange={(e) => set('q', e.target.value)}
                            placeholder="Search by title or reference"
                            className="min-h-11 w-full bg-transparent text-[15px] placeholder:text-ink-500 focus:outline-none"
                        />
                    </div>
                    <button
                        type="button" aria-expanded={showFilters} aria-controls="complaint-filters" onClick={() => setShowFilters(!showFilters)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-[15px] hover:bg-ink-100 focus:outline-2 focus:outline-brand-600"
                    >
                        <ListFilter aria-hidden="true" className="size-[18px]" strokeWidth={1.75} /> Filters & sort
                    </button>
                </div>
                {showFilters && (
                    <div id="complaint-filters" className="grid gap-3 border-t border-ink-200 p-3 sm:grid-cols-2 lg:grid-cols-4">
                        {select('status', 'Status', [{ value: '', label: 'Any status' },
                            ...(Object.keys(complaintStatusLabel) as ComplaintStatus[]).map((s) => ({ value: s, label: complaintStatusLabel[s] }))])}
                        {select('priority', 'Priority', [{ value: '', label: 'Any Priority' }, ...priorities.map((p) => ({ value: p, label: priorityLabel[p] }))])}
                        {select('category', 'Category', [{ value: '', label: 'Any Category' }, { value: 'unclassified', label: 'Not yet classified' },
                            ...categories.map((c) => ({ value: String(c.id), label: c.name }))])}
                        {select('block', 'Block', [{ value: '', label: 'Any Block' }, ...blocks.map((b) => ({ value: String(b.id), label: b.name }))])}
                        {select('safety_risk', 'Safety risk', [{ value: '', label: 'Any' }, { value: '1', label: 'Safety risk only' }, { value: '0', label: 'No safety risk' }])}
                        {select('sla', 'SLA', [{ value: '', label: 'Any' }, { value: 'breached', label: 'Breached (open)' }])}
                        {select('sort', 'Sort', sorts)}
                    </div>
                )}
            </div>

            {optionsError && <Alert kind="error">{optionsError}</Alert>}
            {error && <Alert kind="error">{error}</Alert>}
            {result && <p className="sr-only" role="status">{result.meta.total} Complaints</p>}

            {result && result.data.length === 0 && <p className="rounded-xl bg-ink-50 p-6 text-ink-600">No complaints match.</p>}
            {result && result.data.length > 0 && (
                <div className={table.wrap}>
                    <table className={table.table}>
                        <caption className="sr-only">Complaints</caption>
                        <thead>
                            <tr>
                                <th scope="col" className={table.th}>Complaint</th>
                                <th scope="col" className={table.th}>Location</th>
                                <th scope="col" className={table.th}>Priority</th>
                                <th scope="col" className={table.th}>Status</th>
                                <th scope="col" className={table.th}>SLA</th>
                                <th scope="col" className={table.th}>Reported</th>
                            </tr>
                        </thead>
                        <tbody>
                            {result.data.map((complaint) => (
                                <tr key={complaint.id} className={`${table.row} hover:bg-white`}>
                                    <td className={table.td}>
                                        <Link to={`${basePath}/${complaint.id}`} className="font-medium text-ink-900 underline-offset-2 hover:underline focus:outline-2 focus:outline-brand-600">
                                            {complaint.title}
                                        </Link>
                                        <span className="mt-0.5 block text-xs text-ink-500">
                                            {complaint.reference_no} · {categoryName(complaint.category)}
                                            {complaint.safety_risk && <span className="ml-1 font-semibold text-red-800">· ⚠ Safety risk</span>}
                                        </span>
                                    </td>
                                    <td className={`${table.td} text-ink-600`}>{complaint.location.name}</td>
                                    <td className={table.td}><PriorityTag priority={complaint.priority} /></td>
                                    <td className={table.td}><StatusTag status={complaint.status} /></td>
                                    <td className={table.td}><Sla complaint={complaint} /></td>
                                    <td className={`${table.td} whitespace-nowrap text-sm text-ink-600`}>{formatDateTime(complaint.created_at)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {result && <Pager page={result.meta.current_page} lastPage={result.meta.last_page} onPage={setPage} />}
        </section>
    );
}

/** The SLA Indicator as a short word: breached in red text, due soon on yellow, otherwise when it is due. */
function Sla({ complaint }: { complaint: Complaint }) {
    const sla = complaint.sla_status;
    if (!sla) return <span className="text-ink-500">Done</span>;
    if (sla.state === 'breached') return <span className="font-semibold text-red-800">Breached</span>;
    if (sla.state === 'due_soon') return <Tag tone="sun">Due soon</Tag>;
    return <span className="text-ink-600">On track</span>;
}
