import { useJobsStore, type JobInfo } from "@/store/jobs";
import { cn } from "@/lib/utils";
import { formatBytes, formatDuration, formatRate, plural } from "@/lib/format";
import { Button } from "@/components/ui/button";

const TICKS = 56;

const STAGE: Record<string, string> = {
  scanning: "Listing files",
  "quick check": "Quick check of same-size files",
  hashing: "Reading",
  verifying: "Reading",
};

function fraction(job: JobInfo): number | null {
  if (job.bytesTotal > 0) return Math.min(1, job.bytesDone / job.bytesTotal);
  if (job.filesTotal > 0 && job.stage !== "scanning") return Math.min(1, job.filesDone / job.filesTotal);
  return null;
}

function ReadHead({ value }: { value: number | null }) {
  const lit = value == null ? 0 : Math.round(value * TICKS);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value == null ? undefined : Math.round(value * 100)}
      aria-label="Progress"
      className={cn("read-head flex h-3 items-center gap-[2px]", value == null && "read-head-sweep")}
    >
      {Array.from({ length: TICKS }, (_, i) => (
        <span
          key={i}
          style={{ "--i": i } as React.CSSProperties}
          className={cn(
            "w-[2px] shrink-0 rounded-[1px] transition-colors duration-ui",
            i % 4 === 0 ? "h-3" : "h-2",
            i < lit ? "bg-accent" : "bg-line-3",
          )}
        />
      ))}
    </div>
  );
}

export function StatusBar() {
  const job = useJobsStore((s) => {
    const id = s.order[s.order.length - 1];
    return id ? s.running[id] ?? null : null;
  });
  const others = useJobsStore((s) => Math.max(0, s.order.length - 1));
  const last = useJobsStore((s) => s.last);
  const cancel = useJobsStore((s) => s.cancel);

  if (!job) {
    return (
      <footer className="chrome cq flex h-statusbar shrink-0 items-center gap-3 bg-ground px-4 text-xs text-text-3 hairline-t">
        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", last && !last.cancelled ? "bg-pass" : "bg-line-3")} />
        <span className="min-w-0 truncate">
          {last ? last.summary : "Ready. Drop files anywhere to hash them."}
        </span>
      </footer>
    );
  }

  const value = fraction(job);
  const stage = job.stage ? STAGE[job.stage] ?? job.stage : "Starting";
  const showBytes = job.bytesTotal > 0;

  return (
    <footer className="chrome cq flex h-statusbar shrink-0 items-center gap-3 bg-ground px-4 text-xs text-text-2 hairline-t">
      <span className="min-w-0 max-w-[34%] shrink truncate font-medium text-text-1" title={job.label}>
        {job.cancelling ? "Cancelling" : job.label}
      </span>
      <span className="cq-wide shrink-0 text-text-3">{stage}</span>
      <ReadHead value={value} />
      <span className="data flex min-w-0 shrink items-center gap-3 truncate text-[11px] text-text-3">
        {showBytes ? (
          <span>
            {formatBytes(job.bytesDone)} of {formatBytes(job.bytesTotal)}
          </span>
        ) : job.filesTotal > 0 ? (
          <span>
            {job.filesDone.toLocaleString()} of {plural(job.filesTotal, "file")}
          </span>
        ) : null}
        {showBytes && job.throughputBps > 0 && <span className="cq-wide">{formatRate(job.throughputBps)}</span>}
        {job.etaS != null && job.etaS > 0 && <span className="cq-label">{formatDuration(job.etaS)} left</span>}
      </span>
      <span className="flex-1" />
      {others > 0 && <span className="cq-wide shrink-0 text-text-3">{plural(others, "more job")}</span>}
      <Button
        variant="quiet"
        size="xs"
        kbd={["esc"]}
        disabled={job.cancelling}
        onClick={() => void cancel(job.id)}
      >
        Cancel
      </Button>
    </footer>
  );
}
