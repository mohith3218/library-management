import { Loader2, X, Inbox } from "lucide-react";
export function Logo({ size = 40 }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-primary font-heading font-extrabold text-gold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        boxShadow: "0 0 24px oklch(0.58 0.22 18 / 45%)",
      }}
    >
      LF
    </div>
  );
}
export function PageHeader({ title, subtitle, right }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}
export function Spinner() {
  return <Loader2 className="h-4 w-4 animate-spin" />;
}
export function SkeletonList({ rows = 4 }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-secondary" />
      ))}
    </div>
  );
}
export function Empty({ text }) {
  return (
    <div className="card-surface flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
      <Inbox className="h-8 w-8" />
      {text}
    </div>
  );
}
export function ErrorBox({ text, onRetry }) {
  return (
    <div className="card-surface p-6 text-center text-sm">
      <p className="text-destructive">{text}</p>
      {onRetry && (
        <button className="btn-secondary mt-3" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
export function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="card-surface max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 sm:rounded-b-[var(--radius-xl)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg p-1 hover:bg-secondary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Confirm({
  open,
  onClose,
  title,
  message,
  onConfirm,
  busy,
  danger = true,
  confirmText = "Confirm",
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="text-sm text-muted-foreground">{message}</div>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          className={danger ? "btn-primary" : "btn-primary"}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy && <Spinner />} {confirmText}
        </button>
      </div>
    </Modal>
  );
}
export function FieldError({ msg }) {
  if (!msg) return null;
  return <p className="mt-1 text-xs text-destructive">{msg}</p>;
}
