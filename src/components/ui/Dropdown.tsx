import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DropdownOption<T = string> {
  value: T;
  label: string;
  description?: string;
  // 可选：自定义颜色主题（与 tailwind 颜色 token 对应）
  tone?: "lime" | "magenta" | "aqua" | "flame" | "bone";
  // 可选：在 label 旁显示的小图标
  icon?: ReactNode;
  // 可选：禁用此选项
  disabled?: boolean;
}

interface DropdownProps<T = string> {
  options: DropdownOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
  // 选项展示格式：紧凑（仅 label）或扩展（含 description）
  variant?: "compact" | "expanded";
  // 禁用整个下拉框
  disabled?: boolean;
  // 触发器自定义 className
  triggerClassName?: string;
  // 面板自定义 className
  panelClassName?: string;
  // 触发器宽度（默认 full）
  align?: "start" | "end";
  // 受控关闭（点击外部关闭）
  closeOnSelect?: boolean;
}

const TONE_CLASSES: Record<NonNullable<DropdownOption["tone"]>, { text: string; bg: string; border: string; dot: string }> = {
  lime:    { text: "text-lime",    bg: "bg-lime/10",    border: "border-lime/40",    dot: "bg-lime" },
  magenta: { text: "text-magenta", bg: "bg-magenta/10", border: "border-magenta/40", dot: "bg-magenta" },
  aqua:    { text: "text-aqua",    bg: "bg-aqua/10",    border: "border-aqua/40",    dot: "bg-aqua" },
  flame:   { text: "text-flame",   bg: "bg-flame/10",   border: "border-flame/40",   dot: "bg-flame" },
  bone:    { text: "text-bone-muted", bg: "bg-ink-base", border: "border-ink-border", dot: "bg-bone-faint" },
};

export function Dropdown<T = string>({
  options,
  value,
  onChange,
  placeholder = "请选择...",
  variant = "compact",
  disabled = false,
  triggerClassName,
  panelClassName,
  align = "start",
  closeOnSelect = true,
}: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selected = options.find((o) => o.value === value) || null;
  const selectedTone = selected?.tone ? TONE_CLASSES[selected.tone] : null;

  const handleSelect = (opt: DropdownOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    if (closeOnSelect) setOpen(false);
  };

  return (
    <div ref={ref} className="relative inline-block w-full">
      <button
        type="button"
        onClick={() => !disabled && setOpen((o) => !o)}
        disabled={disabled}
        className={cn(
          "w-full flex items-center justify-between gap-2 px-3 py-2 font-mono text-sm",
          "bg-ink-base border border-ink-border text-bone",
          "hover:border-bone-faint/50 transition-colors",
          "focus:outline-none focus:border-lime/40",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          open && "border-lime/40",
          triggerClassName,
        )}
      >
        <span className="flex items-center gap-2 truncate">
          {selected ? (
            <>
              {selectedTone && (
                <span className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", selectedTone.dot)} />
              )}
              <span className={cn("truncate", selectedTone?.text)}>
                {selected.label}
              </span>
            </>
          ) : (
            <span className="text-bone-faint truncate">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-bone-faint flex-shrink-0 transition-transform",
            open && "rotate-180 text-lime",
          )}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className={cn(
              "absolute z-50 mt-1 min-w-full bg-ink-elevated border border-ink-border shadow-lg",
              "max-h-72 overflow-y-auto py-1",
              align === "end" ? "right-0" : "left-0",
              panelClassName,
            )}
            style={{ minWidth: "max(100%, 14rem)" }}
          >
            {options.length === 0 && (
              <div className="px-3 py-2 font-mono text-xs text-bone-faint text-center">
                无可选项
              </div>
            )}
            {options.map((opt) => {
              const tone = opt.tone ? TONE_CLASSES[opt.tone] : null;
              const isSel = opt.value === value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => handleSelect(opt)}
                  disabled={opt.disabled}
                  className={cn(
                    "w-full text-left px-3 py-2 transition-colors flex items-center gap-2",
                    "hover:bg-ink-base/70",
                    opt.disabled && "opacity-40 cursor-not-allowed hover:bg-transparent",
                    isSel && "bg-lime/5",
                  )}
                >
                  {/* 左侧颜色点 */}
                  {tone && (
                    <span className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", tone.dot)} />
                  )}
                  {!tone && <span className="w-1.5 flex-shrink-0" />}

                  <div className="flex-1 min-w-0">
                    <div className={cn(
                      "font-mono text-sm truncate",
                      isSel ? "text-lime" : tone ? tone.text : "text-bone",
                    )}>
                      {opt.icon && <span className="inline-flex items-center mr-1.5 align-middle">{opt.icon}</span>}
                      {opt.label}
                    </div>
                    {variant === "expanded" && opt.description && (
                      <div className="font-mono text-[10px] text-bone-faint mt-0.5 truncate">
                        {opt.description}
                      </div>
                    )}
                  </div>

                  {isSel && (
                    <Check className="w-3.5 h-3.5 text-lime flex-shrink-0" />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
