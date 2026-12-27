import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Alert } from '../../components/Alert';
import { SubmitButton } from '../../components/SubmitButton';
import { inputClassName, TextField } from '../../components/TextField';
import { Pager, PageHeader, Person, Tabs, Tag, button, table } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import {
    api, ensureCsrfCookie, residentTypeLabel, roleLabel, toApiError,
    type AdminLocation, type AdminUser, type ApiError, type Paginated, type ResidentType, type Role,
} from '../../lib/api';

const roles = Object.keys(roleLabel) as Role[];
const residentTypes = Object.keys(residentTypeLabel) as ResidentType[];
const filterNames = ['q', 'role', 'block', 'active'] as const;

/** Active Units and all Blocks, for the Unit picker and the Block filter. */
function useLocations() {
    const [units, setUnits] = useState<AdminLocation[]>([]);
    const [blocks, setBlocks] = useState<AdminLocation[]>([]);

    useEffect(() => {
        const list = (params: Record<string, unknown>) => api.get<Paginated<AdminLocation>>('/admin/locations', { params: { ...params, per_page: 200 } });
        void list({ type: 'unit', active: 1 }).then((res) => setUnits(res.data.data));
        void list({ type: 'block' }).then((res) => setBlocks(res.data.data));
    }, []);

    return { units, blocks };
}

function StatusBadges({ user }: { user: AdminUser }) {
    return (
        <span className="flex flex-wrap gap-1">
            {!user.active ? <Tag tone="muted">Disabled</Tag> : !user.password_set ? <Tag tone="sun">Invited</Tag> : <Tag tone="lime">Active</Tag>}
        </span>
    );
}

export function AccountsPage() {
    const [params, setParams] = useSearchParams();
    const [result, setResult] = useState<Paginated<AdminUser> | null>(null);
    const [error, setError] = useState<ApiError | null>(null);
    const [loading, setLoading] = useState(true);
    const [selected, setSelected] = useState<AdminUser | 'new' | null>(null);
    // Survives the form re-mounting when a newly created account becomes the selected one.
    const [flash, setFlash] = useState<string | null>(null);
    const { units, blocks } = useLocations();

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await api.get<Paginated<AdminUser>>('/admin/users', { params: Object.fromEntries(params) });
            setResult(res.data);
        } catch (e) {
            setError(toApiError(e));
        } finally {
            setLoading(false);
        }
    }, [params]);

    useEffect(() => { void load(); }, [load]);

    function onSearch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const next = new URLSearchParams();
        for (const name of filterNames) {
            const value = String(form.get(name) ?? '').trim();
            if (value) next.set(name, value);
        }
        setParams(next);
    }

    function goToPage(page: number) {
        const next = new URLSearchParams(params);
        next.set('page', String(page));
        setParams(next);
    }

    function choose(next: AdminUser | 'new' | null) {
        setFlash(null);
        setSelected(next);
    }

    async function onSaved(user: AdminUser, message: string) {
        setFlash(message);
        setSelected(user);
        await load();
    }

    const select = (name: string, label: string, options: [string, string][]) => (
        <div className="space-y-1">
            <label htmlFor={`filter-${name}`} className="block text-sm font-medium">{label}</label>
            <select id={`filter-${name}`} name={name} defaultValue={params.get(name) ?? ''} className={inputClassName}>
                <option value="">Any</option>
                {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
        </div>
    );

    const role = (params.get('role') ?? '') as Role | '';

    function chooseRole(next: Role | '') {
        const updated = new URLSearchParams(params);
        updated.delete('page');
        if (next) updated.set('role', next); else updated.delete('role');
        setParams(updated);
    }

    return (
        <section className="space-y-5">
            <PageHeader title="Accounts" subtitle={result ? `${result.meta.total} ${result.meta.total === 1 ? 'account' : 'accounts'}` : 'Loading…'}>
                <Tabs<Role | ''>
                    label="Role" value={role} onChange={chooseRole}
                    options={[{ value: '', label: 'All' }, ...roles.map((r) => ({ value: r, label: `${roleLabel[r]}s` }))]}
                />
                <button type="button" onClick={() => choose('new')} className={button.primary}>
                    <UserPlus aria-hidden="true" className="size-[18px]" /> Add account
                </button>
            </PageHeader>

            <form key={params.toString()} onSubmit={onSearch} role="search" aria-label="Filter accounts" className="grid items-end gap-3 rounded-xl bg-ink-50 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]">
                <TextField id="filter-q" name="q" label="Name or email" defaultValue={params.get('q') ?? ''} error={error?.errors.q?.[0]} />
                {role && <input type="hidden" name="role" value={role} />}
                {select('block', 'Block (Residents)', blocks.map((b) => [String(b.id), b.name]))}
                {select('active', 'Status', [['1', 'Active'], ['0', 'Inactive']])}
                <div className="flex gap-2">
                    <button type="submit" className={`${button.primary} min-h-12`}>Search</button>
                    <button type="button" onClick={() => setParams(new URLSearchParams())} className={`${button.secondary} min-h-12`}>Clear</button>
                </div>
            </form>

            {error && Object.keys(error.errors).length === 0 && <Alert kind="error">{error.message}</Alert>}

            <div className={`grid items-start gap-4 ${selected ? 'xl:grid-cols-[minmax(0,1fr)_420px]' : ''}`}>
                <div className="min-w-0 space-y-3">
                    {loading && <p role="status" className="text-ink-600">Loading accounts…</p>}
                    {!loading && result && result.data.length === 0 && (
                        <p className="rounded-xl border border-dashed border-ink-300 p-8 text-center text-ink-600">No accounts match these filters.</p>
                    )}
                    {!loading && result && result.data.length > 0 && (
                        <>
                            <div className={table.wrap}>
                                <table className={table.table}>
                                    <caption className="sr-only">Accounts</caption>
                                    <thead>
                                        <tr>
                                            <th scope="col" className={table.th}>Name</th>
                                            <th scope="col" className={table.th}>Role</th>
                                            <th scope="col" className={table.th}>Unit</th>
                                            <th scope="col" className={table.th}>Status</th>
                                            <th scope="col" className={table.th}><span className="sr-only">Edit</span></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {result.data.map((user) => {
                                            const isSelected = selected !== 'new' && selected?.id === user.id;
                                            return (
                                                <tr key={user.id} className={`${table.row} ${isSelected ? 'bg-brand-100' : 'hover:bg-white'}`}>
                                                    <td className={table.td}><Person name={user.name} detail={user.email} src={user.avatar_url} /></td>
                                                    <td className={table.td}>{roleLabel[user.role]}</td>
                                                    <td className={`${table.td} text-ink-600`}>
                                                        {user.unit ? `${user.unit.code}${user.resident_type ? ` · ${residentTypeLabel[user.resident_type]}` : ''}` : '—'}
                                                    </td>
                                                    <td className={table.td}><StatusBadges user={user} /></td>
                                                    <td className={`${table.td} text-right`}>
                                                        <button
                                                            type="button" onClick={() => choose(user)} aria-current={isSelected ? 'true' : undefined}
                                                            className="min-h-11 rounded-xl px-3 text-sm font-medium hover:bg-ink-100 focus:outline-2 focus:outline-brand-600"
                                                        >
                                                            Edit<span className="sr-only"> {user.name}</span>
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <Pager page={result.meta.current_page} lastPage={result.meta.last_page} onPage={goToPage} />
                        </>
                    )}
                </div>

                {selected && (
                    <aside className="xl:sticky xl:top-6">
                        {selected === 'new' && <AccountForm key="new" units={units} onSaved={onSaved} onClose={() => choose(null)} />}
                        {selected !== 'new' && <AccountForm key={selected.id} user={selected} units={units} initialNotice={flash} onSaved={onSaved} onClose={() => choose(null)} />}
                    </aside>
                )}
            </div>
        </section>
    );
}

/** Create a new account (no `user`) or edit, deactivate and resend the link for an existing one. */
function AccountForm({ user, units, initialNotice = null, onSaved, onClose }: {
    user?: AdminUser;
    units: AdminLocation[];
    initialNotice?: string | null;
    onSaved: (user: AdminUser, message: string) => Promise<void>;
    onClose: () => void;
}) {
    const { account } = useAuth();
    const [name, setName] = useState(user?.name ?? '');
    const [email, setEmail] = useState(user?.email ?? '');
    const [role, setRole] = useState<Role>(user?.role ?? 'resident');
    const [unitId, setUnitId] = useState(user?.unit ? String(user.unit.id) : '');
    const [residentType, setResidentType] = useState<ResidentType | ''>(user?.resident_type ?? '');
    const [error, setError] = useState<ApiError | null>(null);
    const [notice, setNotice] = useState<string | null>(initialNotice);
    const [busy, setBusy] = useState(false);

    const isSelf = user !== undefined && user.id === account?.id;
    const heading = user ? user.name : 'New account';
    // The current Unit stays selectable even if it is no longer active.
    const unitOptions = user?.unit && !units.some((u) => u.id === user.unit!.id) ? [{ ...user.unit, active: false }, ...units] : units;

    async function run(action: () => Promise<{ user?: AdminUser; message: string }>) {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            await ensureCsrfCookie();
            const { user: saved, message } = await action();
            setNotice(message);
            if (saved) await onSaved(saved, message);
        } catch (e) {
            setError(toApiError(e));
        } finally {
            setBusy(false);
        }
    }

    function onSubmit(event: FormEvent) {
        event.preventDefault();
        const body: Record<string, unknown> = { name, email, role };
        if (role === 'resident') {
            body.unit_id = unitId ? Number(unitId) : null;
            body.resident_type = residentType || null;
        }
        void run(async () => {
            if (user) {
                const res = await api.patch<{ data: AdminUser }>(`/admin/users/${user.id}`, body);
                return { user: res.data.data, message: 'Changes saved.' };
            }
            const res = await api.post<{ data: AdminUser }>('/admin/users', body);
            return { user: res.data.data, message: `Account created. A set-password link has been emailed to ${res.data.data.email}.` };
        });
    }

    function toggleActive() {
        if (!user) return;
        const verb = user.active ? 'Deactivate' : 'Reactivate';
        const consequence = user.active ? ' They will be signed out everywhere and cannot sign in.' : '';
        if (!window.confirm(`${verb} ${user.name}?${consequence}`)) return;
        void run(async () => {
            const res = await api.patch<{ data: AdminUser }>(`/admin/users/${user.id}`, { active: !user.active });
            return { user: res.data.data, message: `${user.name} ${user.active ? 'deactivated' : 'reactivated'}.` };
        });
    }

    function resendInvite() {
        if (!user) return;
        void run(async () => {
            const res = await api.post<{ message: string }>(`/admin/users/${user.id}/resend-invite`);
            return { message: res.data.message };
        });
    }

    const fieldError = (field: string) => error?.errors[field]?.[0];
    const selectField = (id: string, field: string, label: string, value: string, onChange: (value: string) => void, options: [string, string][], placeholder?: string) => (
        <div className="space-y-1">
            <label htmlFor={id} className="block text-sm font-medium">{label}</label>
            <select
                id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClassName}
                aria-invalid={fieldError(field) ? true : undefined} aria-describedby={fieldError(field) ? `${id}-error` : undefined}
            >
                {placeholder && <option value="">{placeholder}</option>}
                {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
            </select>
            {fieldError(field) && <p id={`${id}-error`} role="alert" className="text-sm text-red-700">{fieldError(field)}</p>}
        </div>
    );

    return (
        <form onSubmit={onSubmit} aria-labelledby="account-form-heading" className="space-y-4 rounded-xl bg-ink-50 p-5">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h2 id="account-form-heading" className="text-[22px] font-light text-ink-900">{heading}</h2>
                    {user && <StatusBadges user={user} />}
                </div>
                <button type="button" onClick={onClose} className="min-h-11 rounded-xl px-3 text-sm text-ink-600 hover:bg-ink-100 focus:outline-2 focus:outline-brand-600">Close</button>
            </div>
            {notice && <Alert kind="success">{notice}</Alert>}
            {error && Object.keys(error.errors).length === 0 && <Alert kind="error">{error.message}</Alert>}

            <TextField id="account-name" label="Name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} error={fieldError('name')} />
            <TextField id="account-email" label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError('email')} />
            {selectField('account-role', 'role', 'Role', role, (v) => setRole(v as Role), roles.map((r) => [r, roleLabel[r]]))}
            {isSelf && <p className="text-sm text-ink-600">You cannot change your own role or deactivate your own account.</p>}

            {role === 'resident' ? (
                <>
                    {selectField('account-unit', 'unit_id', 'Unit', unitId, setUnitId,
                        unitOptions.map((u) => [String(u.id), `${u.code} · ${u.name}${u.active ? '' : ' (inactive)'}`]), 'Choose a Unit')}
                    {selectField('account-resident-type', 'resident_type', 'Resident Type', residentType, (v) => setResidentType(v as ResidentType),
                        residentTypes.map((t) => [t, residentTypeLabel[t]]), 'Choose a type')}
                </>
            ) : (
                <p className="text-sm text-ink-600">Staff accounts are not linked to a Unit.{user?.unit ? ' Saving will unlink the current Unit.' : ''}</p>
            )}

            <SubmitButton busy={busy} label={user ? 'Save changes' : 'Create account'} busyLabel="Saving…" />

            {user && (
                <div className="grid gap-2 sm:grid-cols-2">
                    {!user.password_set && user.active && (
                        <button type="button" onClick={resendInvite} disabled={busy} className="min-h-11 rounded-lg border border-ink-300 font-medium hover:bg-ink-100 focus:outline-2 focus:outline-brand-600 disabled:opacity-60">
                            Resend set-password link
                        </button>
                    )}
                    {!isSelf && (
                        <button
                            type="button" onClick={toggleActive} disabled={busy}
                            className={`min-h-11 rounded-lg border font-medium focus:outline-2 focus:outline-brand-600 disabled:opacity-60 ${user.active ? 'border-red-300 text-red-800 hover:bg-red-50' : 'border-green-300 text-green-800 hover:bg-green-50'}`}
                        >
                            {user.active ? 'Deactivate' : 'Reactivate'}
                        </button>
                    )}
                </div>
            )}
        </form>
    );
}
