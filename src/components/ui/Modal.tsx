import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

// ============ 类型定义 ============
interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info";
}

interface PromptOptions {
  title?: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmText?: string;
  cancelText?: string;
  // 校验函数，返回字符串表示错误信息，返回 null/undefined 表示通过
  validate?: (value: string) => string | null;
}

interface AlertOptions {
  title?: string;
  message: string;
  confirmText?: string;
  // variant 决定图标和按钮色
  variant?: "info" | "success" | "danger" | "warning";
}

interface ModalState {
  open: boolean;
  type: "confirm" | "prompt" | "alert";
  options: ConfirmOptions | PromptOptions | AlertOptions;
  resolve: (value: any) => void;
}

interface ModalContextValue {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
  prompt: (options: PromptOptions | string) => Promise<string | null>;
  alert: (options: AlertOptions | string) => Promise<void>;
}

// ============ Context ============
const ModalContext = createContext<ModalContextValue | null>(null);

export function useModal(): ModalContextValue {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error("useModal must be used within <ModalProvider>");
  return ctx;
}

// ============ Provider ============
export function ModalProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ModalState | null>(null);

  // 打开 confirm：返回 Promise<boolean>
  const confirm = useCallback((options: ConfirmOptions | string) => {
    const opts: ConfirmOptions = typeof options === "string" ? { message: options } : options;
    return new Promise<boolean>((resolve) => {
      setState({ open: true, type: "confirm", options: opts, resolve });
    });
  }, []);

  // 打开 prompt：返回 Promise<string | null>（null 表示用户取消）
  const prompt = useCallback((options: PromptOptions | string) => {
    const opts: PromptOptions = typeof options === "string" ? { message: options } : options;
    return new Promise<string | null>((resolve) => {
      setState({ open: true, type: "prompt", options: opts, resolve });
    });
  }, []);

  // 打开 alert：返回 Promise<void>，用户点击"我知道了"或按 ESC/回车后 resolve
  // 用于替代 window.alert，支持 info/success/danger/warning 四种语义变体
  const alert = useCallback((options: AlertOptions | string) => {
    const opts: AlertOptions = typeof options === "string" ? { message: options } : options;
    return new Promise<void>((resolve) => {
      setState({ open: true, type: "alert", options: opts, resolve });
    });
  }, []);

  // 关闭并 resolve
  const close = useCallback(
    (value: any) => {
      setState((prev) => {
        if (prev) prev.resolve(value);
        return null;
      });
    },
    [],
  );

  return (
    <ModalContext.Provider value={{ confirm, prompt, alert }}>
      {children}
      <AnimatePresence>
        {state?.open && (
          <ModalView
            state={state}
            onCancel={() => {
              if (state.type === "confirm") close(false);
              else if (state.type === "prompt") close(null);
              else close(undefined);
            }}
            onConfirm={(value: any) => {
              if (state.type === "confirm") close(true);
              else if (state.type === "alert") close(undefined);
              else close(value);
            }}
          />
        )}
      </AnimatePresence>
    </ModalContext.Provider>
  );
}

// ============ Modal 视图 ============
function ModalView({
  state,
  onCancel,
  onConfirm,
}: {
  state: ModalState;
  onCancel: () => void;
  onConfirm: (value: any) => void;
}) {
  const isPrompt = state.type === "prompt";
  const isAlert = state.type === "alert";
  const promptOpts = (isPrompt ? state.options : {}) as PromptOptions;
  const confirmOpts = (state.type === "confirm" ? state.options : {}) as ConfirmOptions;
  const alertOpts = (isAlert ? state.options : {}) as AlertOptions;

  // 变体样式（confirm / alert 共用，prompt 默认 info）
  const variant = isAlert
    ? (alertOpts.variant ?? "info")
    : (confirmOpts.variant ?? "warning");
  const variantStyles = {
    danger: {
      iconBg: "bg-magenta/10",
      iconColor: "text-magenta",
      btn: "bg-magenta hover:bg-magenta/90 text-ink-base",
      Icon: XCircle,
    },
    warning: {
      iconBg: "bg-amber-500/10",
      iconColor: "text-amber-500",
      btn: "bg-amber-500 hover:bg-amber-400 text-ink-base",
      Icon: AlertTriangle,
    },
    info: {
      iconBg: "bg-lime/10",
      iconColor: "text-lime",
      btn: "bg-lime hover:bg-lime/90 text-ink-base",
      Icon: Info,
    },
    success: {
      iconBg: "bg-lime/10",
      iconColor: "text-lime",
      btn: "bg-lime hover:bg-lime/90 text-ink-base",
      Icon: CheckCircle2,
    },
  }[variant];
  const VariantIcon = variantStyles.Icon;

  // prompt 输入框状态
  const [inputValue, setInputValue] = useState(promptOpts.defaultValue ?? "");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 打开时自动 focus（prompt）或主动聚焦容器（alert/confirm 支持回车确认）
  useEffect(() => {
    if (isPrompt) {
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [isPrompt]);

  // ESC 关闭（所有类型都支持）
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      // alert 支持回车确认
      if (e.key === "Enter" && isAlert) onConfirm(undefined);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onCancel, isAlert, onConfirm]);

  const handleSubmit = () => {
    if (isPrompt) {
      // 校验
      const validate = (state.options as PromptOptions).validate;
      if (validate) {
        const err = validate(inputValue);
        if (err) {
          setError(err);
          return;
        }
      }
      // 空字符串也允许，但 trim 后为空时给个提示
      if (!inputValue.trim()) {
        setError("不能为空");
        return;
      }
      onConfirm(inputValue.trim());
    } else if (isAlert) {
      onConfirm(undefined);
    } else {
      onConfirm(true);
    }
  };

  // 回车确认（prompt / alert）
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const title = isPrompt
    ? promptOpts.title
    : isAlert
      ? alertOpts.title
      : confirmOpts.title;
  const message = (
    isPrompt
      ? promptOpts.message
      : isAlert
        ? alertOpts.message
        : confirmOpts.message
  ) ?? "";
  const confirmText = isPrompt
    ? (promptOpts.confirmText ?? "确定")
    : isAlert
      ? (alertOpts.confirmText ?? "我知道了")
      : (confirmOpts.confirmText ?? "确认");
  const cancelText = (isPrompt ? promptOpts.cancelText : confirmOpts.cancelText) ?? "取消";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-[100] bg-ink-base/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <motion.div
        initial={{ scale: 0.95, y: 10, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.95, y: 10, opacity: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        onClick={(e) => e.stopPropagation()}
        className="bg-ink-elevated border border-ink-border w-full max-w-md shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start gap-3 px-5 py-4 border-b border-ink-border">
          <div className={cn("w-9 h-9 flex items-center justify-center shrink-0", variantStyles.iconBg)}>
            <VariantIcon className={cn("w-4 h-4", variantStyles.iconColor)} />
          </div>
          <div className="flex-1 min-w-0">
            {title && (
              <div className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-muted">
                {title}
              </div>
            )}
            <h3 className="font-display font-bold text-base text-bone mt-0.5 break-words whitespace-pre-line">
              {message}
            </h3>
          </div>
          <button
            onClick={onCancel}
            className="text-bone-faint hover:text-bone transition-colors shrink-0"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body (prompt only) */}
        {isPrompt && (
          <div className="px-5 py-4">
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={handleKeyDown}
              placeholder={promptOpts.placeholder}
              className="input-field font-mono"
              autoFocus
            />
            {error && (
              <p className="mt-2 font-mono text-[11px] text-magenta flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {error}
              </p>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 border-t border-ink-border flex items-center justify-end gap-2">
          {!isAlert && (
            <button
              onClick={onCancel}
              className="px-4 py-1.5 font-mono text-xs border border-ink-border bg-ink-base text-bone-muted hover:text-bone hover:border-white/20 transition-all"
            >
              {cancelText}
            </button>
          )}
          <button
            onClick={handleSubmit}
            className={cn(
              "px-4 py-1.5 font-mono text-xs font-bold transition-all",
              variantStyles.btn,
            )}
          >
            {confirmText}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
