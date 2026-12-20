import { useEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import { cn } from "@/lib/utils";
import { dur, ease, motionDuration } from "@/lib/motion";
import { Button } from "@/components/ui/button";
import { IconClose } from "@/components/icons";
import { useConfirmStore } from "@/store/confirm";

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 520,
  initialFocus,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  initialFocus?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      const target = initialFocus ? el.querySelector<HTMLElement>(initialFocus) : null;
      target?.focus();
      if (panelRef.current) {
        gsap.fromTo(
          panelRef.current,
          { y: 8, scale: 0.985, opacity: 0 },
          { y: 0, scale: 1, opacity: 1, duration: motionDuration(dur.move), ease: ease.settle },
        );
      }
    } else if (!open && el.open) {
      el.close();
    }
  }, [open, initialFocus]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-auto max-h-[84vh] max-w-[calc(100vw-48px)] overflow-visible bg-transparent p-0 text-text-1"
      style={{ width }}
    >
      <div ref={panelRef} className="flex max-h-[84vh] flex-col overflow-hidden rounded-lg bg-panel shadow-lift">
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 id="dialog-title" className="text-md font-bold tracking-[-0.01em]">
              {title}
            </h2>
            {description && <div className="mt-1 text-sm text-text-2">{description}</div>}
          </div>
          <Button variant="quiet" size="icon" aria-label="Close" onClick={onClose} icon={<IconClose />} />
        </div>
        {children && <div className="min-h-0 overflow-auto px-5 pb-4">{children}</div>}
        {footer && (
          <div className="flex items-center justify-end gap-2 bg-[color-mix(in_oklab,var(--ground)_45%,transparent)] px-5 py-3 hairline-t">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}

export function ConfirmDialog() {
  const request = useConfirmStore((s) => s.request);
  const settle = useConfirmStore((s) => s.settle);
  return (
    <Dialog
      open={!!request}
      onClose={() => settle(false)}
      title={request?.title ?? ""}
      description={request?.body}
      initialFocus="[data-confirm-cancel]"
      footer={
        <>
          <Button variant="quiet" size="md" data-confirm-cancel onClick={() => settle(false)}>
            {request?.cancelLabel ?? "Cancel"}
          </Button>
          <Button
            variant={request?.tone === "danger" ? "danger" : "primary"}
            size="md"
            className={cn(request?.tone === "danger" && "shadow-[inset_0_0_0_1px_var(--fail-line)]")}
            onClick={() => settle(true)}
          >
            {request?.confirmLabel ?? "Continue"}
          </Button>
        </>
      }
    >
      {request?.list && request.list.length > 0 && (
        <ul className="selectable max-h-48 overflow-auto rounded-sm bg-sunken px-3 py-2 shadow-[inset_0_0_0_1px_var(--line-1)]">
          {request.list.map((p) => (
            <li key={p} className="data truncate py-0.5 text-[12px] text-text-2" title={p}>
              {p}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
