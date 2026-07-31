import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { cn, formatDateTime } from "@/lib/utils";

// 与 api.getPendingAnnouncements 返回的提醒结构保持一致
interface Announcement {
  id: number;
  title: string;
  content: string;
  severity: "info" | "warning" | "important";
  isActive: boolean;
  createdAt: number;
  readAt?: number | null;
  targetUserId?: string | null; // NULL=全站通知，非 NULL=定向通知
}

// 严重级别徽章样式：info=蓝色、warning=黄色、important=红色
const severityStyles = {
  info: {
    badge: "bg-aqua/10 text-aqua border-aqua/30",
    label: "信息",
  },
  warning: {
    badge: "bg-amber-500/10 text-amber-500 border-amber-500/30",
    label: "警告",
  },
  important: {
    badge: "bg-magenta/10 text-magenta border-magenta/30",
    label: "重要",
  },
} as const;

/**
 * 登录后站点提醒弹窗。
 *
 * 弹窗策略：
 *  - 全站通知（targetUserId === null）：只显示最新的一条，用户点击"我知道了"后
 *    批量标记所有未读全站通知为已读，避免连续弹窗打扰
 *  - 定向通知（targetUserId !== null）：逐条弹窗显示，每条单独标记已读
 *
 * 触发时机：
 *  - 登录成功（isAuthenticated 由 false 变 true）
 *  - 刷新页面恢复登录态（挂载时 isAuthenticated 已为 true）
 *  - 已登录用户不会重复弹窗（每次登录态建立只触发一次）
 *
 * 401 等接口错误静默忽略，不影响主流程。
 */
export default function AnnouncementPopup() {
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);

  // 一次"登录态建立"只拉取一次未读提醒；登出后重置，下次登录可再次触发
  const hasTriggeredRef = useRef(false);

  const [queue, setQueue] = useState<Announcement[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMarking, setIsMarking] = useState(false);
  // 记录全站提醒的批量标记集合：当前显示的全站提醒 ID → 所有未读全站提醒 ID 列表
  // 点击"我知道了"时，对集合中所有 ID 调用 markAnnouncementRead
  const [bulkMarkIds, setBulkMarkIds] = useState<number[]>([]);

  useEffect(() => {
    if (isAuthenticated && !hasTriggeredRef.current) {
      hasTriggeredRef.current = true;
      void (async () => {
        try {
          const res = await api.getPendingAnnouncements();
          if (res.ok && res.announcements?.length) {
            const all = res.announcements;
            // 区分全站通知和定向通知
            const globalAnnouncements = all.filter((a) => !a.targetUserId);
            const directAnnouncements = all.filter((a) => !!a.targetUserId);

            // 全站通知只取最新的一条（已按 createdAt DESC 排序）
            // 但需要记住所有未读全站通知的 ID，点击后批量标记已读
            const latestGlobal = globalAnnouncements.length > 0 ? [globalAnnouncements[0]] : [];
            const globalIds = globalAnnouncements.map((a) => a.id);

            // 队列：最新全站通知（如果有）+ 所有定向通知
            // 全站通知排在前面，让用户先看到
            const displayQueue = [...latestGlobal, ...directAnnouncements];

            if (displayQueue.length > 0) {
              setQueue(displayQueue);
              setCurrentIndex(0);
              // 如果第一条是全站通知，记录需要批量标记的 ID
              if (latestGlobal.length > 0) {
                setBulkMarkIds(globalIds);
              } else {
                setBulkMarkIds([]);
              }
            }
          }
        } catch {
          // 401（未登录）或其他错误：静默忽略，不弹窗、不报错
        }
      })();
    }
    // 登出（或 token 失效）时重置状态，允许下次登录再次触发
    if (!isAuthenticated) {
      hasTriggeredRef.current = false;
      setQueue([]);
      setCurrentIndex(0);
      setIsMarking(false);
      setBulkMarkIds([]);
    }
  }, [isAuthenticated]);

  const current = queue[currentIndex];
  const isOpen = !!current;

  const handleAck = async () => {
    if (!current || isMarking) return;
    setIsMarking(true);
    try {
      // 判断当前是否为全站通知（targetUserId 为空）
      const isGlobal = !current.targetUserId;
      if (isGlobal && bulkMarkIds.length > 0) {
        // 全站通知：批量标记所有未读全站通知为已读
        // 并行调用，失败的不影响推进
        await Promise.allSettled(bulkMarkIds.map((id) => api.markAnnouncementRead(id)));
      } else {
        // 定向通知：只标记当前这一条
        await api.markAnnouncementRead(current.id);
      }
    } catch {
      // 标记失败也继续前进，避免卡住用户
    } finally {
      setIsMarking(false);
      setBulkMarkIds([]);
      // 关闭当前弹窗，推进到下一条（若没有下一条则 isOpen 自动变 false）
      setCurrentIndex((i) => i + 1);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && current ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[110] bg-ink-base/80 backdrop-blur-sm flex items-center justify-center p-4"
          // 故意不绑定 onClick：点击遮罩不关闭，必须点"我知道了"
        >
          <motion.div
            initial={{ scale: 0.95, y: 10, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 10, opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
            className="bg-ink-elevated border border-ink-border w-full max-w-md shadow-2xl"
          >
            {/* Header：徽章 + 创建时间 + 标题 */}
            <div className="px-5 py-4 border-b border-ink-border">
              <div className="flex items-center gap-2 mb-2">
                <span
                  className={cn(
                    "px-2 py-0.5 text-[10px] font-mono uppercase tracking-ultra-wide border",
                    severityStyles[current.severity].badge,
                  )}
                >
                  {severityStyles[current.severity].label}
                </span>
                {/* 全站通知 vs 定向通知 标识 */}
                <span
                  className={cn(
                    "px-2 py-0.5 text-[10px] font-mono uppercase tracking-ultra-wide border",
                    current.targetUserId
                      ? "bg-lime/10 text-lime border-lime/30"
                      : "bg-bone-faint/10 text-bone-faint border-bone-faint/30",
                  )}
                >
                  {current.targetUserId ? "定向通知" : "全站通知"}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-muted ml-auto">
                  {formatDateTime(current.createdAt)}
                </span>
              </div>
              <h3 className="font-display font-bold text-lg text-bone break-words leading-snug">
                {current.title}
              </h3>
            </div>

            {/* Body：内容，保留换行 */}
            <div className="px-5 py-4 max-h-[60vh] overflow-y-auto">
              <p className="font-mono text-sm text-bone-muted whitespace-pre-wrap break-words leading-relaxed">
                {current.content}
              </p>
            </div>

            {/* Footer：右下角"我知道了"按钮，带 loading */}
            <div className="px-5 py-3 border-t border-ink-border flex items-center justify-end gap-2">
              <button
                onClick={handleAck}
                disabled={isMarking}
                className={cn(
                  "inline-flex items-center gap-2 px-4 py-1.5 font-mono text-xs font-bold transition-all",
                  "bg-lime hover:bg-lime/90 text-ink-base",
                  isMarking && "opacity-60 cursor-not-allowed",
                )}
              >
                {isMarking && (
                  <span className="w-3 h-3 border-2 border-ink-base/40 border-t-ink-base animate-spin" />
                )}
                {isMarking ? "处理中..." : "我知道了"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
