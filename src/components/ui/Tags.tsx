import { cn } from "@/lib/utils";
import type { Difficulty, SubmissionStatus } from "@/types";

const DIFFICULTY_STYLES: Record<Difficulty, { color: string; bg: string; border: string; label: string }> = {
  Beginner:    { color: "text-diff-beginner",     bg: "bg-diff-beginner/10",     border: "border-diff-beginner/40",     label: "入门" },
  EasyMinus:   { color: "text-diff-easy-minus",   bg: "bg-diff-easy-minus/10",   border: "border-diff-easy-minus/40",   label: "普及-" },
  Easy:        { color: "text-diff-easy",          bg: "bg-diff-easy/10",          border: "border-diff-easy/40",          label: "普及" },
  MediumMinus: { color: "text-diff-medium-minus", bg: "bg-diff-medium-minus/10", border: "border-diff-medium-minus/40", label: "提高-" },
  Medium:      { color: "text-diff-medium",       bg: "bg-diff-medium/10",        border: "border-diff-medium/40",       label: "提高" },
  Hard:        { color: "text-diff-hard",          bg: "bg-diff-hard/10",          border: "border-diff-hard/40",          label: "省选" },
  Expert:      { color: "text-diff-expert",        bg: "bg-diff-expert/10",        border: "border-diff-expert/40",        label: "NOI" },
};

const STATUS_STYLES: Record<SubmissionStatus, { color: string; bg: string; border: string; label: string; pulse?: boolean }> = {
  AC: { color: "text-status-ac", bg: "bg-status-ac/10", border: "border-status-ac/40", label: "Accepted" },
  WA: { color: "text-status-wa", bg: "bg-status-wa/10", border: "border-status-wa/40", label: "Wrong Answer" },
  TLE: { color: "text-status-tle", bg: "bg-status-tle/10", border: "border-status-tle/40", label: "Time Limit" },
  MLE: { color: "text-status-mle", bg: "bg-status-mle/10", border: "border-status-mle/40", label: "Memory Limit" },
  RE: { color: "text-status-re", bg: "bg-status-re/10", border: "border-status-re/40", label: "Runtime Error" },
  CE: { color: "text-status-ce", bg: "bg-status-ce/10", border: "border-status-ce/40", label: "Compile Error" },
  Pending: { color: "text-status-pending", bg: "bg-status-pending/10", border: "border-status-pending/40", label: "Pending", pulse: true },
  Judging: { color: "text-status-pending", bg: "bg-status-pending/10", border: "border-status-pending/40", label: "Judging", pulse: true },
};

export function DifficultyTag({ difficulty, className }: { difficulty: Difficulty; className?: string }) {
  const s = DIFFICULTY_STYLES[difficulty];
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border",
        s.color, s.bg, s.border,
        className,
      )}
    >
      {s.label}
    </span>
  );
}

export function StatusPill({ status, className }: { status: SubmissionStatus; className?: string }) {
  const s = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono uppercase tracking-wider border",
        s.color, s.bg, s.border,
        s.pulse && "animate-pulse",
        className,
      )}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {s.label}
    </span>
  );
}
