import type { ReactNode } from 'react';

/** Split layout for signed-out screens: the patterned brand panel on desktop, a slim banner on mobile. */
export function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <main className="grid min-h-screen md:grid-cols-2">
            <section className="bg-dots flex flex-col justify-center px-6 py-8 text-white md:p-12">
                <span className="flex size-12 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/35">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
                    </svg>
                </span>
                <p className="mt-4 text-2xl font-extrabold md:mt-6 md:text-4xl">Apartment Maintenance</p>
                <p className="mt-2 max-w-md text-brand-100 md:mt-4 md:text-lg">
                    Report problems, follow repairs and see how the management office is keeping up.
                </p>
            </section>
            <section className="flex items-center justify-center p-6">
                <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-sheet md:p-8">{children}</div>
            </section>
        </main>
    );
}
