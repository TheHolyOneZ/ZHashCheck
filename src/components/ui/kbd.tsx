import { cn } from "@/lib/utils";
import { keyName } from "@/lib/platform";

export function Kbd({ keys, className, tone = "plain" }: { keys: string[]; className?: string; tone?: "plain" | "onAccent" }) {
  return (
    <span className={cn("inline-flex items-center gap-[3px]", className)} aria-hidden>
      {keys.map((k) => (
        <kbd
          key={k}
          className={cn(
            "kbd",
            tone === "onAccent" && "bg-[rgb(0_0_0/0.14)] text-accent-ink shadow-none",
          )}
        >
          {keyName(k)}
        </kbd>
      ))}
    </span>
  );
}
