import type { ReactNode } from 'react';

const tone = {
    error: 'border-coral bg-[#fdecea] text-red-900',
    success: 'border-lime bg-[#e6f7f4] text-ink-900',
    warning: 'border-sun bg-[#fef5de] text-ink-900',
};

export function Alert({ kind, children }: { kind: keyof typeof tone; children: ReactNode }) {
    return (
        <p role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border p-3.5 text-sm ${tone[kind]}`}>
            {children}
        </p>
    );
}
