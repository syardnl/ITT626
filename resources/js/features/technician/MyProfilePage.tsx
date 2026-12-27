import { useEffect, useState } from 'react';
import { Alert } from '../../components/Alert';
import { Avatar, Card } from '../../components/ui';
import { api, technicianTypeLabel, toApiError, type ApiError, type Technician } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { AvailabilityBadge, TechnicianDetails } from '../technicians/TechnicianDetails';

const skillBars = ['bg-brand-500', 'bg-brand-200', 'bg-lime', 'bg-sun'];

/** The signed-in Technician's own profile, as the office recorded it (pen.dev "Technician · My profile"). Read-only. */
export function MyProfilePage() {
    const { account } = useAuth();
    const [technician, setTechnician] = useState<Technician | null>(null);
    const [error, setError] = useState<ApiError | null>(null);

    useEffect(() => {
        api.get<{ data: Technician }>('/technician/profile')
            .then((res) => setTechnician(res.data.data))
            .catch((e) => setError(toApiError(e)));
    }, []);

    return (
        <section className="space-y-4">
            <header className="bg-wash flex flex-wrap items-center gap-6 rounded-xl p-6 md:p-8">
                <Avatar name={account?.name ?? '?'} src={account?.avatar_url} size="xl" />
                <div className="min-w-0">
                    <h1 className="text-3xl font-light tracking-tight md:text-[38px] md:leading-tight">{account?.name}</h1>
                    <p className="mt-1 text-[15px] text-ink-700">
                        {technician ? `${technicianTypeLabel[technician.type]} technician${technician.company_name ? ` · ${technician.company_name}` : ''} · ` : 'My profile · '}
                        {account?.email}
                    </p>
                </div>
                {technician && <div className="ml-auto"><AvailabilityBadge availability={technician.availability} /></div>}
            </header>

            {!technician && !error && <p role="status" className="text-ink-600">Loading your profile…</p>}
            {error?.status === 404 && (
                <p className="rounded-xl border border-dashed border-ink-300 p-6 text-ink-600">
                    The office has not set up your Technician profile yet. Ask a Manager to add your Skills and home Block.
                </p>
            )}
            {error && error.status !== 404 && <Alert kind="error">{error.message}</Alert>}
            {technician && (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                    <Card as="section" className="space-y-4 p-6">
                        <div>
                            <h2 className="text-[22px] font-light">Skills</h2>
                            <p className="mt-2 text-sm text-ink-600">Set by the office. Complaints in these categories can be assigned to you.</p>
                        </div>
                        <ul className="space-y-2.5">
                            {technician.skills.map((skill, index) => (
                                <li key={skill.id} className="flex items-center gap-4 rounded-xl bg-white p-4">
                                    <span aria-hidden="true" className={`h-9 w-1.5 rounded-full ${skillBars[index % skillBars.length]}`} />
                                    <span className="text-[15px] font-medium">{skill.name}{!skill.active && <span className="font-normal text-ink-500"> (inactive)</span>}</span>
                                </li>
                            ))}
                        </ul>
                    </Card>
                    <Card as="section" className="space-y-4 p-6">
                        <div>
                            <h2 className="text-[22px] font-light">Details</h2>
                            <p className="mt-2 text-sm text-ink-600">What the office has recorded about you. Ask a Manager if anything needs to change.</p>
                        </div>
                        <TechnicianDetails technician={technician} />
                    </Card>
                </div>
            )}
        </section>
    );
}
