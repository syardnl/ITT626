export function SubmitButton({ busy, label, busyLabel }: { busy: boolean; label: string; busyLabel: string }) {
    return (
        <button
            type="submit" disabled={busy}
            className="min-h-12 w-full rounded-[14px] bg-ink-900 font-medium text-white hover:bg-ink-700 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600 disabled:opacity-60"
        >
            {busy ? busyLabel : label}
        </button>
    );
}
