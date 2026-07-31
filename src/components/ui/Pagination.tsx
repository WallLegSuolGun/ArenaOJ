import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface PaginationProps {
  page: number;          // 当前页（1-based）
  totalPages: number;
  onPageChange: (page: number) => void;
  /** 显示在分页器左侧的辅助文本，例如 "共 123 项" */
  label?: string;
  className?: string;
}

/**
 * 通用分页组件
 * - 显示首页、末页、当前页前后 2 页
 * - 超过 7 页时省略中间部分
 */
export default function Pagination({
  page,
  totalPages,
  onPageChange,
  label,
  className,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  // 计算要显示的页码
  const pages: (number | "...")[] = [];
  const push = (n: number | "...") => {
    if (pages[pages.length - 1] !== n) pages.push(n);
  };

  push(1);
  if (page > 4) push("...");
  for (let i = Math.max(2, page - 2); i <= Math.min(totalPages - 1, page + 2); i++) {
    push(i);
  }
  if (page < totalPages - 3) push("...");
  if (totalPages > 1) push(totalPages);

  return (
    <div className={cn("flex items-center justify-between gap-3 flex-wrap", className)}>
      <div className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">
        {label ?? `PAGE ${page} / ${totalPages}`}
      </div>
      <div className="flex items-center gap-1">
        <PageBtn
          disabled={page === 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="上一页"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </PageBtn>

        {pages.map((p, i) =>
          p === "..." ? (
            <span key={`gap-${i}`} className="px-2 font-mono text-xs text-bone-faint">
              …
            </span>
          ) : (
            <PageBtn
              key={p}
              active={p === page}
              onClick={() => onPageChange(p)}
            >
              {p}
            </PageBtn>
          ),
        )}

        <PageBtn
          disabled={page === totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="下一页"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </PageBtn>
      </div>
    </div>
  );
}

function PageBtn({
  children,
  active,
  disabled,
  onClick,
  ...rest
}: {
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  "aria-label"?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "min-w-[28px] h-7 px-2 flex items-center justify-center font-mono text-xs border transition-colors",
        active
          ? "border-lime/40 bg-lime/10 text-lime"
          : "border-ink-border text-bone-muted hover:text-bone hover:border-bone-faint",
        disabled && "opacity-30 cursor-not-allowed hover:text-bone-muted hover:border-ink-border",
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
