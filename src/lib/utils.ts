import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { useEffect, useState } from "react";
import type { Difficulty } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * 响应式断点检测 hook
 * @param breakpoint 像素值，默认 768 (Tailwind md)
 * @returns 是否小于该断点
 */
export function useIsMobile(breakpoint = 768): boolean {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < breakpoint;
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = () => setIsMobile(window.innerWidth < breakpoint);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, [breakpoint]);
  return isMobile;
}

/** 数字前补零 */
export function padZero(n: number, len = 2): string {
  return String(n).padStart(len, "0");
}

/** 格式化数字（带千分位） */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** 时间戳格式化为 YYYY-MM-DD */
export function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${padZero(d.getMonth() + 1)}-${padZero(d.getDate())}`;
}

/** 时间戳格式化为 YYYY-MM-DD HH:mm */
export function formatDateTime(ts: number): string {
  const d = new Date(ts);
  return `${formatDate(ts)} ${padZero(d.getHours())}:${padZero(d.getMinutes())}`;
}

/** 相对时间（"3 分钟前"） */
export function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  return formatDate(ts);
}

/** 倒计时拆分为 天/时/分/秒 */
export function countdownParts(targetTs: number, now = Date.now()) {
  const diff = Math.max(0, targetTs - now);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return { days, hours, mins, secs, done: diff === 0 };
}

/** 生成随机 ID */
export function genId(prefix = "sub"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

/** 模拟随机延时 */
export function randomDelay(min = 600, max = 2400): Promise<void> {
  const ms = Math.floor(min + Math.random() * (max - min));
  return new Promise((r) => setTimeout(r, ms));
}

/** 从范围中取随机整数 */
export function randInt(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min + 1));
}

/** 数组随机取一个 */
export function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** 难度对应的中文标签（7 档洛谷风） */
export function difficultyLabel(d: Difficulty): string {
  const map: Record<Difficulty, string> = {
    Beginner: "入门",
    EasyMinus: "普及-",
    Easy: "普及",
    MediumMinus: "提高-",
    Medium: "提高",
    Hard: "省选",
    Expert: "NOI",
  };
  return map[d];
}

/** 难度对应的 Tailwind 文字色 class（用于侧栏筛选 / 卡片色条等） */
export function difficultyColor(d: Difficulty): string {
  const map: Record<Difficulty, string> = {
    Beginner: "text-diff-beginner",
    EasyMinus: "text-diff-easy-minus",
    Easy: "text-diff-easy",
    MediumMinus: "text-diff-medium-minus",
    Medium: "text-diff-medium",
    Hard: "text-diff-hard",
    Expert: "text-diff-expert",
  };
  return map[d];
}

/** 难度对应的 Tailwind 背景色 class（用于色条等） */
export function difficultyBg(d: Difficulty): string {
  const map: Record<Difficulty, string> = {
    Beginner: "bg-diff-beginner",
    EasyMinus: "bg-diff-easy-minus",
    Easy: "bg-diff-easy",
    MediumMinus: "bg-diff-medium-minus",
    Medium: "bg-diff-medium",
    Hard: "bg-diff-hard",
    Expert: "bg-diff-expert",
  };
  return map[d];
}

/** 判题状态中文标签 */
export function statusLabel(s: string): string {
  const map: Record<string, string> = {
    AC: "Accepted",
    WA: "Wrong Answer",
    TLE: "Time Limit",
    MLE: "Memory Limit",
    RE: "Runtime Error",
    CE: "Compile Error",
    Pending: "Pending",
    Judging: "Judging",
  };
  return map[s] ?? s;
}
