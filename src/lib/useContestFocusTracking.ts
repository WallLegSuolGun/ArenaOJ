import { useEffect, useRef, useState, useCallback } from "react";
import { api } from "@/lib/api";

interface UseContestFocusTrackingOptions {
  contestId: number;
  enabled: boolean; // 仅在比赛进行中且用户已报名时启用
  problemId?: number | null;
}

interface FocusTrackingState {
  blurCount: number;
  totalBlurMs: number;
  isBlurred: boolean;
  lastBlurAt: number | null;
}

/**
 * 比赛窗口失焦监控 Hook
 *
 * 监听 window blur/focus 事件，在比赛进行中记录失焦次数与时长，
 * 并上报到后端防作弊系统。
 *
 * - 仅在 enabled=true 时启用监听
 * - blur 时记录开始时间，focus 时计算时长并上报
 * - 失焦超过 1 秒才上报（避免微小切换误报）
 * - 上报失败静默处理，不影响比赛
 */
export function useContestFocusTracking({
  contestId,
  enabled,
  problemId,
}: UseContestFocusTrackingOptions) {
  const [state, setState] = useState<FocusTrackingState>({
    blurCount: 0,
    totalBlurMs: 0,
    isBlurred: false,
    lastBlurAt: null,
  });

  const blurStartRef = useRef<number | null>(null);
  // 用 ref 保存最新的 problemId，避免事件监听器依赖变化
  const problemIdRef = useRef<number | null>(problemId ?? null);
  const contestIdRef = useRef<number>(contestId);

  useEffect(() => {
    problemIdRef.current = problemId ?? null;
  }, [problemId]);

  useEffect(() => {
    contestIdRef.current = contestId;
  }, [contestId]);

  // 加载历史失焦摘要（页面刷新后恢复计数）
  useEffect(() => {
    if (!enabled) return;
    api.getMyFocusEvents(contestId).then(({ summary }) => {
      setState((s) => ({
        ...s,
        blurCount: summary.blurCount,
        totalBlurMs: summary.totalBlurMs,
      }));
    }).catch(() => {
      // 静默失败
    });
  }, [contestId, enabled]);

  const handleBlur = useCallback(() => {
    if (!enabled) return;
    const now = Date.now();
    blurStartRef.current = now;
    setState((s) => ({ ...s, isBlurred: true, lastBlurAt: now }));
    // 上报 blur 事件
    api.reportFocusEvent({
      contestId: contestIdRef.current,
      eventType: "blur",
      problemId: problemIdRef.current,
    }).catch(() => {});
  }, [enabled]);

  const handleFocus = useCallback(() => {
    if (!enabled) return;
    const start = blurStartRef.current;
    blurStartRef.current = null;
    setState((s) => ({ ...s, isBlurred: false }));
    if (start == null) return;
    const duration = Date.now() - start;
    // 仅记录超过 1 秒的失焦（避免微小切换误报）
    if (duration < 1000) return;
    setState((s) => ({
      ...s,
      blurCount: s.blurCount + 1,
      totalBlurMs: s.totalBlurMs + duration,
    }));
    // 上报 focus 事件（含失焦时长）
    api.reportFocusEvent({
      contestId: contestIdRef.current,
      eventType: "focus",
      durationMs: duration,
      problemId: problemIdRef.current,
    }).catch(() => {});
  }, [enabled]);

  // 监听 visibilitychange（切换标签页）
  const handleVisibilityChange = useCallback(() => {
    if (document.hidden) {
      handleBlur();
    } else {
      handleFocus();
    }
  }, [handleBlur, handleFocus]);

  useEffect(() => {
    if (!enabled) return;
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, handleBlur, handleFocus, handleVisibilityChange]);

  return state;
}
