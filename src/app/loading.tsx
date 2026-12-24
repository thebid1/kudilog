export default function Loading() {
  return (
    <main
      role="status"
      aria-label="Loading your shop"
      className="fixed inset-0 z-50 flex h-[100dvh] items-center justify-center bg-[var(--bg-canvas)]"
    >
      <div className="flex flex-col items-center gap-3">
        <span
          aria-hidden="true"
          className="h-8 w-8 animate-spin rounded-full border-[3px] border-[var(--border-dashed)] border-t-[var(--green-primary)]"
        />
        <p className="text-sm font-semibold text-[var(--text-secondary)]">
          Opening your shop...
        </p>
      </div>
    </main>
  );
}
