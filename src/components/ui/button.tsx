import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";

const buttonVariants = cva(
  "relative inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-colors duration-ui ease-settle disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-accent-ink shadow-[inset_0_-1px_0_rgb(0_0_0/0.16),inset_0_1px_0_rgb(255_255_255/0.22)] hover:bg-accent-hover active:bg-accent-press",
        secondary:
          "bg-raised text-text-1 shadow-[inset_0_0_0_1px_var(--line-2),inset_0_1px_0_rgb(255_255_255/0.03)] hover:bg-[color-mix(in_oklab,var(--raised),var(--text-1)_6%)] active:bg-[color-mix(in_oklab,var(--raised),var(--text-1)_10%)]",
        quiet: "text-text-2 hover:bg-hover hover:text-text-1 active:bg-press",
        ghost: "text-text-3 hover:text-text-1",
        danger: "text-fail hover:bg-fail-soft active:bg-[color-mix(in_oklab,var(--fail)_22%,transparent)]",
      },
      size: {
        xs: "h-6 rounded-xs px-1.5 text-xs",
        sm: "h-7 rounded-sm px-2.5 text-sm",
        md: "h-8 rounded-sm px-3 text-sm",
        icon: "h-7 w-7 rounded-sm",
      },
    },
    defaultVariants: { variant: "secondary", size: "sm" },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  icon?: ReactNode;
  kbd?: string[];
  labelClassName?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, icon, kbd, labelClassName, children, type = "button", ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {icon}
      {children != null && <span className={labelClassName}>{children}</span>}
      {kbd && <Kbd keys={kbd} tone={variant === "primary" ? "onAccent" : "plain"} className="ml-0.5" />}
    </button>
  ),
);
Button.displayName = "Button";
