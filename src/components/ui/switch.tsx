import { cn } from "@/lib/utils";

export function Switch({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-ui",
        checked ? "bg-accent" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-3)]",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute left-[3px] h-3.5 w-3.5 rounded-full transition-transform duration-move ease-settle",
          checked ? "translate-x-4 bg-accent-ink" : "translate-x-0 bg-text-2",
        )}
      />
    </button>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={cn(
        "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-xs transition-colors duration-tap",
        checked
          ? "bg-accent text-accent-ink"
          : "bg-transparent shadow-[inset_0_0_0_1.5px_var(--line-3)] hover:shadow-[inset_0_0_0_1.5px_var(--text-3)]",
        className,
      )}
    >
      {checked && (
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden>
          <path d="M2.5 6.2 5 8.6l4.6-5.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
        </svg>
      )}
    </button>
  );
}
