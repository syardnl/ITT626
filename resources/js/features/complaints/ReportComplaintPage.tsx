import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Building2, CircleCheck, House, Lightbulb, Send } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Alert } from '../../components/Alert';
import { inputClassName, TextField } from '../../components/TextField';
import { button } from '../../components/ui';
import {
    affectedUnitsLabel, api, ensureCsrfCookie, newSubmissionKey, toApiError, urgencyHint, urgencyLabel,
    type AffectedUnits, type ApiError, type Category, type ComplaintDetail, type LocationNode, type Urgency,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { OpenComplaintsHere } from './OpenComplaintsHere';
import { PhotoPicker } from './PhotoPicker';

interface CommonAreaChoice {
    id: number;
    label: string;
}

/** Every Common Area in the tree, labelled with the path to it ("Block A › Lift 1"). */
function commonAreas(nodes: LocationNode[], path: string[] = []): CommonAreaChoice[] {
    return nodes.flatMap((node) => [
        ...(node.type === 'common_area' ? [{ id: node.id, label: [...path, node.name].join(' › ') }] : []),
        ...commonAreas(node.children, [...path, node.name]),
    ]);
}

export function ReportComplaintPage() {
    const { account } = useAuth();
    const navigate = useNavigate();

    const [place, setPlace] = useState<'my_unit' | 'common_area'>(account?.unit ? 'my_unit' : 'common_area');
    const [areaSearch, setAreaSearch] = useState('');
    const [areas, setAreas] = useState<CommonAreaChoice[]>([]);
    const [locationId, setLocationId] = useState('');
    const [categories, setCategories] = useState<Category[]>([]);

    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [urgency, setUrgency] = useState<Urgency>('low');
    const [safetyRisk, setSafetyRisk] = useState(false);
    const [affectedUnits, setAffectedUnits] = useState<AffectedUnits>('one');
    const [serviceDown, setServiceDown] = useState(false);
    const [photos, setPhotos] = useState<File[]>([]);
    // One key for this form: every retry of it (after a timeout or a validation error) reuses it,
    // so a submission that reached the server but lost its answer is not filed twice.
    const [submissionKey] = useState(newSubmissionKey);

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<ApiError | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    // On a phone the summary is a long scroll above the Submit button: move focus (and the view) to it.
    const summaryRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (error) summaryRef.current?.focus();
    }, [error]);

    useEffect(() => {
        api.get<{ data: Category[] }>('/categories')
            .then((response) => setCategories(response.data.data))
            .catch((caught) => setLoadError(toApiError(caught).message));
    }, []);

    useEffect(() => {
        if (place !== 'common_area') return;
        const timer = setTimeout(() => {
            api.get<{ data: LocationNode[] }>('/locations', { params: areaSearch.trim() ? { q: areaSearch.trim() } : {} })
                .then((response) => {
                    const found = commonAreas(response.data.data);
                    setAreas(found);
                    // Never keep a choice the search no longer shows.
                    setLocationId((chosen) => (found.some((area) => String(area.id) === chosen) ? chosen : ''));
                })
                .catch((caught) => setLoadError(toApiError(caught).message));
        }, 250);
        return () => clearTimeout(timer);
    }, [place, areaSearch]);

    const fieldError = (field: string) => error?.errors[field]?.[0];
    /** The first error about the photos, whether for the set (`photos`) or one of them (`photos.2`). */
    const photoError = () => Object.entries(error?.errors ?? {}).find(([field]) => field === 'photos' || field.startsWith('photos.'))?.[1][0];

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await ensureCsrfCookie();
            // Multipart, because of the photos: booleans travel as 1/0 and an empty field as "" (read as null).
            const form = new FormData();
            if (place === 'my_unit') form.append('my_unit', '1');
            else form.append('location_id', locationId);
            form.append('title', title);
            form.append('description', description);
            form.append('category_id', categoryId);
            form.append('urgency', urgency);
            form.append('safety_risk', safetyRisk ? '1' : '0');
            form.append('affected_units', affectedUnits);
            form.append('essential_service_down', serviceDown ? '1' : '0');
            photos.forEach((photo) => form.append('photos[]', photo));

            const response = await api.post<{ data: ComplaintDetail }>('/complaints', form, {
                headers: { 'Idempotency-Key': submissionKey },
            });
            navigate(`/resident/complaints/${response.data.data.id}`, { state: { justReported: response.data.data.reference_no } });
        } catch (caught) {
            setError(toApiError(caught));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="rounded-xl bg-ink-50 p-6 md:p-8">
            <h1 className="text-3xl font-light tracking-tight md:text-[38px] md:leading-tight">Report a problem</h1>
            <p className="mt-1 text-[15px] text-ink-600">Tell us what's wrong and where. The management office reviews new reports within the response target.</p>

            <form onSubmit={submit} noValidate className="mt-6 space-y-6">
                {loadError && <Alert kind="error">{loadError}</Alert>}
                {error && (
                    <div ref={summaryRef} tabIndex={-1} className="scroll-mt-4 focus:outline-none">
                        <Alert kind="error">{Object.keys(error.errors).length ? 'Please check the answers marked below.' : error.message}</Alert>
                    </div>
                )}
                <p className="text-sm text-ink-600">Fields marked with an asterisk (*) are required.</p>

                <fieldset className="space-y-2" aria-describedby={fieldError('my_unit') ? 'my-unit-error' : undefined}>
                    <legend className="text-sm font-medium">Where is the problem? <Required /></legend>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                        {account?.unit && (
                            <label className="group flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-white p-3.5 ring-1 ring-ink-200 has-checked:bg-ink-900 has-checked:text-white has-checked:ring-ink-900 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600">
                                <input type="radio" className="sr-only" name="place" checked={place === 'my_unit'} onChange={() => setPlace('my_unit')} />
                                <House aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} /> My unit · {account.unit.code}
                            </label>
                        )}
                        <label className="group flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-white p-3.5 ring-1 ring-ink-200 has-checked:bg-ink-900 has-checked:text-white has-checked:ring-ink-900 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600">
                            <input type="radio" className="sr-only" name="place" checked={place === 'common_area'} onChange={() => setPlace('common_area')} />
                            <Building2 aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} /> A common area (lift, corridor, pool…)
                        </label>
                    </div>
                    {fieldError('my_unit') && <p id="my-unit-error" className="text-sm text-red-700">{fieldError('my_unit')}</p>}
                </fieldset>

                {place === 'common_area' && (
                    <div className="space-y-3">
                        <TextField
                            id="area-search" label="Search Common Areas" type="search" value={areaSearch}
                            onChange={(e) => setAreaSearch(e.target.value)} hint="For example: lift, pool, B-02"
                        />
                        <div className="space-y-1">
                            <label htmlFor="location" className="block text-sm font-medium">Common Area <Required /></label>
                            <select
                                id="location" value={locationId} onChange={(e) => setLocationId(e.target.value)}
                                aria-invalid={fieldError('location_id') ? true : undefined}
                                aria-describedby={fieldError('location_id') ? 'location-error' : undefined}
                                className={inputClassName}
                            >
                                <option value="">Choose a Common Area</option>
                                {areas.map((area) => <option key={area.id} value={area.id}>{area.label}</option>)}
                            </select>
                            {fieldError('location_id') && <p id="location-error" className="text-sm text-red-700">{fieldError('location_id')}</p>}
                        </div>
                        {locationId && <OpenComplaintsHere locationId={Number(locationId)} />}
                    </div>
                )}

                <TextField
                    id="title" label={<>Short title <Required /></>} value={title} onChange={(e) => setTitle(e.target.value)}
                    maxLength={150} hint="5–150 characters, e.g. “Lift B1 not operating”" error={fieldError('title')}
                />

                <div className="space-y-1">
                    <label htmlFor="description" className="block text-sm font-medium">What is wrong? <Required /></label>
                    <textarea
                        id="description" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={3000}
                        aria-invalid={fieldError('description') ? true : undefined}
                        aria-describedby={fieldError('description') ? 'description-error description-hint' : 'description-hint'}
                        className={`${inputClassName} py-2`}
                    />
                    {fieldError('description') && <p id="description-error" className="text-sm text-red-700">{fieldError('description')}</p>}
                    <p id="description-hint" className="text-sm text-ink-600">10–3000 characters. When did it start? What have you noticed?</p>
                </div>

                <div className="space-y-1">
                    <label htmlFor="category" className="block text-sm font-medium">Category (optional)</label>
                    <select
                        id="category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClassName}
                        aria-invalid={fieldError('category_id') ? true : undefined}
                        aria-describedby={fieldError('category_id') ? 'category-error' : undefined}
                    >
                        <option value="">Not sure — let the office decide</option>
                        {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                    {fieldError('category_id') && <p id="category-error" className="text-sm text-red-700">{fieldError('category_id')}</p>}
                </div>

                <fieldset className="space-y-2" aria-describedby={fieldError('urgency') ? 'urgency-error' : undefined}>
                    <legend className="text-sm font-medium">How urgent is it? <Required /></legend>
                    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                        {(Object.keys(urgencyLabel) as Urgency[]).map((value) => (
                            <label key={value} className="group flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-white p-3.5 ring-1 ring-ink-200 has-checked:bg-ink-900 has-checked:text-white has-checked:ring-ink-900 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600">
                                <input type="radio" name="urgency" className="sr-only" checked={urgency === value} onChange={() => setUrgency(value)} />
                                <span><span className="font-medium">{urgencyLabel[value]}</span><span className="mt-0.5 block text-xs text-ink-600 group-has-checked:text-ink-300">{urgencyHint[value]}</span></span>
                            </label>
                        ))}
                    </div>
                    {fieldError('urgency') && <p id="urgency-error" className="text-sm text-red-700">{fieldError('urgency')}</p>}
                </fieldset>

                <fieldset className="space-y-2" aria-describedby={fieldError('affected_units') ? 'affected-error' : undefined}>
                    <legend className="text-sm font-medium">How many Units are affected? <Required /></legend>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                        {(Object.keys(affectedUnitsLabel) as AffectedUnits[]).map((value) => (
                            <label key={value} className="group flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-white p-3.5 ring-1 ring-ink-200 has-checked:bg-ink-900 has-checked:text-white has-checked:ring-ink-900 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600 text-sm">
                                <input type="radio" className="sr-only" name="affected" checked={affectedUnits === value} onChange={() => setAffectedUnits(value)} />
                                {affectedUnitsLabel[value]}
                            </label>
                        ))}
                    </div>
                    {fieldError('affected_units') && <p id="affected-error" className="text-sm text-red-700">{fieldError('affected_units')}</p>}
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Impact</legend>
                    <label className="flex min-h-11 items-center gap-3">
                        <input type="checkbox" className="size-5 shrink-0" checked={safetyRisk} aria-describedby={fieldError('safety_risk') ? 'safety-risk-error' : undefined} onChange={(e) => setSafetyRisk(e.target.checked)} />
                        Someone could get hurt (safety risk)
                    </label>
                    <label className="flex min-h-11 items-center gap-3">
                        <input type="checkbox" className="size-5 shrink-0" checked={serviceDown} aria-describedby={fieldError('essential_service_down') ? 'service-down-error' : undefined} onChange={(e) => setServiceDown(e.target.checked)} />
                        Water, electricity, a lift or security access is not working
                    </label>
                    {([['safety_risk', 'safety-risk-error'], ['essential_service_down', 'service-down-error']] as const).map(([field, id]) => fieldError(field) && (
                        <p key={field} id={id} className="text-sm text-red-700">{fieldError(field)}</p>
                    ))}
                </fieldset>

                <PhotoPicker photos={photos} onChange={setPhotos} error={photoError()} />

                <div className="flex flex-wrap items-center justify-end gap-3">
                    <Link to="/resident" className="inline-flex min-h-11 items-center rounded-xl px-4 text-[15px] hover:bg-ink-100 focus:outline-2 focus:outline-brand-600">Cancel</Link>
                    <button type="submit" disabled={busy} className={`${button.primary} min-h-12`}>
                        <Send aria-hidden="true" className="size-[18px]" /> {busy ? 'Submitting…' : 'Submit complaint'}
                    </button>
                </div>
            </form>
        </section>

        <aside className="space-y-4" aria-label="Tips">
            <div className="rounded-xl bg-sun p-6">
                <Lightbulb aria-hidden="true" className="size-6" strokeWidth={1.75} />
                <h2 className="mt-3 text-[22px] font-light">Is this already reported?</h2>
                <p className="mt-2 text-sm leading-relaxed">
                    For common areas, open problems already raised there are listed when you pick the place, so you can follow one instead. Problems inside your unit are always new reports.
                </p>
            </div>
            <div className="rounded-xl bg-ink-50 p-6">
                <h2 className="text-[22px] font-light">Good reports get fixed faster</h2>
                <ul className="mt-4 space-y-3 text-sm text-ink-600">
                    {['Say exactly where it is (room, near what).', 'Add a clear photo of the problem.', 'Mention when it started and if it is getting worse.', 'Pick Critical only for danger or no water, power, lift or security.'].map((tip) => (
                        <li key={tip} className="flex gap-2.5"><CircleCheck aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-brand-600" strokeWidth={1.75} />{tip}</li>
                    ))}
                </ul>
            </div>
        </aside>
        </div>
    );
}

/** The asterisk after a required field's label; screen readers hear "(required)" instead, so the field needs no aria-required. */
function Required() {
    return <span className="text-red-700"><span aria-hidden="true">*</span><span className="sr-only">(required)</span></span>;
}
