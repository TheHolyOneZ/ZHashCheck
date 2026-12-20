import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { IconAlert, IconClose, type IconComponent } from "@/components/icons";

export function ViewHeader({ title, note, actions }: { title: string; note?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="cq shrink-0 hairline-b">
      <div className="flex h-[52px] min-w-0 items-center gap-3 px-5">
        <h1 className="shrink-0 text-lg font-bold tracking-[-0.015em]">{title}</h1>
        {note && <p className="cq-wide min-w-0 flex-1 truncate text-sm text-text-3">{note}</p>}
        {!note && <div className="flex-1" />}
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
    </header>
  );
}

export function Section({
  title,
  note,
  actions,
  children,
  className,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="mb-3 flex min-w-0 items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-md font-semibold tracking-[-0.01em]">{title}</h2>
          {note && <p className="mt-0.5 text-sm text-text-3">{note}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function SettingRow({
  label,
  note,
  control,
  htmlFor,
}: {
  label: string;
  note: ReactNode;
  control: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-6 py-3.5 hairline-b last:shadow-none">
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="block text-sm font-semibold text-text-1">
          {label}
        </label>
        <p className="mt-0.5 text-sm text-text-3">{note}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  actions,
  className,
}: {
  icon?: IconComponent;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-full min-h-[180px] flex-col items-center justify-center px-6 py-10 text-center", className)}>
      {Icon && (
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-md bg-raised text-text-3 shadow-[inset_0_0_0_1px_var(--line-1)]">
          <Icon size={20} />
        </div>
      )}
      <h2 className="text-md font-semibold">{title}</h2>
      {children && <div className="mt-1.5 max-w-[46ch] text-sm text-text-2">{children}</div>}
      {actions && <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({
  tone = "fail",
  children,
  onDismiss,
  className,
}: {
  tone?: "fail" | "plain";
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  return (
    <div
      role={tone === "fail" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-sm px-3 py-2 text-sm",
        tone === "fail" ? "bg-fail-soft text-fail" : "bg-raised text-text-2 shadow-[inset_0_0_0_1px_var(--line-1)]",
        className,
      )}
    >
      {tone === "fail" && <IconAlert size={15} className="mt-0.5 shrink-0" />}
      <div className="selectable min-w-0 flex-1 break-words">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="rounded-xs p-0.5 opacity-70 hover:opacity-100">
          <IconClose size={14} />
        </button>
      )}
    </div>
  );
}

export function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-text-2">
      {children}
    </label>
  );
}
