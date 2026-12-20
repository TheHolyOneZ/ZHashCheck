import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { data?: boolean }>(
  ({ className, data = false, ...props }, ref) => (
    <input
      ref={ref}
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      className={cn(
        "well h-8 w-full min-w-0 rounded-sm px-2.5 text-sm text-text-1 placeholder:text-text-4 disabled:cursor-not-allowed disabled:opacity-50",
        data && "data text-[12px]",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";
