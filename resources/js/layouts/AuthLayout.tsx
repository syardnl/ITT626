import type { CSSProperties, ReactNode } from 'react';

/**
 * The iKediaman logo palette, used to theme the signed-out screens: navy (the building), teal (the "i"),
 * steel blue and orange (the check mark).
 */
const logo = { navy: '#193456', navyHover: '#24497a', teal: '#13a9b0', tealDark: '#084c51', orange: '#f97c0c' };

/**
 * Signed-out screens: one panel that fills the browser window with the photo of the apartment blocks as its background.
 * The logo and tagline sit at the top (the photo is tinted logo-navy there so the white text stays readable) and the
 * form sits in a frosted card at the bottom middle of the panel, styled in the logo's colours.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <main className="flex min-h-dvh bg-[#e6eef4] p-3 md:p-4">
            <section
                className="relative flex min-h-[calc(100dvh-1.5rem)] w-full flex-col justify-between gap-8 short:gap-4 overflow-hidden rounded-3xl bg-[#193456] bg-cover bg-center p-5 text-white md:min-h-[calc(100dvh-2rem)] md:p-10 md:short:p-6"
                style={{ backgroundImage: "linear-gradient(to bottom, rgb(25 52 86 / 0.9), rgb(25 52 86 / 0.55) 30%, rgb(25 52 86 / 0) 55%), url('/images/login-background.jpg')" }}
            >
                {/* On small screens the header text lands on the white building: darken the whole photo a little. */}
                <span aria-hidden="true" className="absolute inset-0 bg-[#193456]/45 md:hidden" />

                <header className="relative [text-shadow:0_1px_10px_rgb(25_52_86/0.75)]">
                    <div className="flex items-center gap-3">
                        <span className="flex size-12 items-center justify-center rounded-xl bg-white p-1.5">
                            <img src="/images/ikediaman-mark.png" alt="" aria-hidden="true" className="h-full w-auto" />
                        </span>
                        <span className="text-[22px] font-bold tracking-tight">
                            <span style={{ color: logo.teal }}>i</span>Kediaman
                        </span>
                    </div>
                    <p className="mt-6 font-display text-3xl font-bold leading-tight tracking-tight md:text-[52px] md:leading-[1.1] short:mt-3 md:short:text-[36px] shorter:hidden">Resident &amp; Maintenance Portal</p>
                    <p className="mt-3 max-w-2xl font-display text-[15px] text-white/90 md:text-lg short:hidden">
                        Report repairs, follow their progress and stay updated, all in one place.
                    </p>
                </header>

                {/* Frosted glass: the photo shows through, blurred and brightened. Inside, the app's colours are swapped for the
                    logo's: navy text and button, dark teal link, teal focus ring. All keep WCAG AA 4.5:1 contrast. */}
                <div
                    className="relative mx-auto w-full max-w-[360px] overflow-hidden rounded-2xl border border-white/50 bg-white/58 p-5 pt-6 text-ink-900 shadow-sheet backdrop-blur-[6px] backdrop-brightness-[1.5] md:p-6 md:pt-7"
                    style={{
                        '--color-ink-900': logo.navy,
                        '--color-ink-700': logo.navyHover,
                        '--color-ink-600': '#243b55',
                        '--color-ink-500': '#243b55',
                        '--color-brand-700': logo.tealDark,
                        '--color-brand-600': logo.teal,
                        '--color-red-700': '#7f1d1d',
                    } as CSSProperties}
                >
                    {/* The logo's colours as a strip along the top of the card. */}
                    <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-1.5"
                        style={{ background: `linear-gradient(to right, ${logo.navy} 0 45%, ${logo.teal} 45% 80%, ${logo.orange} 80%)` }}
                    />
                    <img src="/images/ikediaman-logo.png" alt="iKediaman" className="mx-auto mb-5 h-11 w-auto short:mb-4 short:h-9" />
                    {children}
                </div>
            </section>
        </main>
    );
}
