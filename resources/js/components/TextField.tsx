import type { InputHTMLAttributes, ReactNode } from 'react';

/** Shared look of text inputs and selects; 44px tall with a visible focus ring. */
export const inputClassName =
    'block min-h-12 w-full rounded-xl border border-ink-200 bg-white px-4 text-[15px] text-ink-900 placeholder:text-ink-500 focus:border-ink-900 focus:outline-2 focus:outline-brand-600 aria-invalid:border-red-600';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
    id: string;
    label: ReactNode;
    /** Guidance shown under the field and announced with it. */
    hint?: string;
    /** Field-level error from the API envelope; announced and linked to the input. */
    error?: string;
}

export function TextField({ id, label, hint, error, ...input }: TextFieldProps) {
    const hintId = `${id}-hint`;
    const errorId = `${id}-error`;
    const describedBy = [error && errorId, hint && hintId].filter(Boolean).join(' ') || undefined;

    return (
        <div className="space-y-1.5">
            <label htmlFor={id} className="block text-sm font-medium text-ink-900">{label}</label>
            <input
                id={id}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
                className={inputClassName}
                {...input}
            />
            {error && <p id={errorId} role="alert" className="text-sm text-red-700">{error}</p>}
            {hint && <p id={hintId} className="text-sm text-ink-600">{hint}</p>}
        </div>
    );
}
