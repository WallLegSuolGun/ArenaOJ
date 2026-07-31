/**
 * 用户动态记录服务
 * 在关键事件发生时调用：AC 题目 / 写题解 / 解锁成就 / 报名比赛 / 关注用户 / 每日打卡
 */
import crypto from "crypto";
import { execute, query } from "../db.js";

export type ActivityType =
  | "AC_PROBLEM"
  | "SOLVE_DAILY"
  | "WRITE_SOLUTION"
  | "UNLOCK_ACHIEVEMENT"
  | "REGISTER_CONTEST"
  | "FOLLOW_USER";

function genId(): string {
  return "act_" + Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
}

/**
 * 记录一条用户动态
 * 失败时静默（避免影响主流程）
 */
export async function recordActivity(
  userId: string,
  type: ActivityType,
  targetId?: string | null,
  extra?: Record<string, unknown>,
): Promise<void> {
  try {
    const id = genId();
    const now = Date.now();
    await execute(
      `INSERT INTO activities (id, user_id, type, target_id, extra, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, userId, type, targetId ?? null, extra ? JSON.stringify(extra) : null, now],
    );
  } catch (err) {
    console.warn("[activity] 记录失败:", (err as Error).message);
  }
}

/**
 * 查询用户动态（含其关注的用户的动态）
 */
export async function fetchFeed(
  viewerId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<any[]> {
  const limit = Math.min(50, options.limit ?? 20);
  const offset = options.offset ?? 0;
  // 自己 + 关注的人的动态
  const rows = await query<any>(
    `SELECT a.*, u.username, u.avatar
     FROM activities a
     JOIN users u ON u.id = a.user_id
     WHERE a.user_id = ? OR a.user_id IN (
       SELECT followee_id FROM user_follows WHERE follower_id = ?
     )
     ORDER BY a.created_at DESC
     LIMIT ? OFFSET ?`,
    [viewerId, viewerId, limit, offset],
  );
  return rows.map((r: any) => ({
    id: String(r.id),
    userId: String(r.user_id),
    username: String(r.username),
    avatar: String(r.avatar),
    type: r.type as ActivityType,
    targetId: r.target_id ? String(r.target_id) : undefined,
    extra: r.extra
      ? typeof r.extra === "string"
        ? JSON.parse(r.extra)
        : r.extra
      : undefined,
    createdAt: Number(r.created_at),
  }));
}

/**
 * 查询单个用户的动态
 */
export async function fetchUserActivities(
  userId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<any[]> {
  const limit = Math.min(50, options.limit ?? 20);
  const offset = options.offset ?? 0;
  const rows = await query<any>(
    `SELECT a.*, u.username, u.avatar
     FROM activities a
     JOIN users u ON u.id = a.user_id
     WHERE a.user_id = ?
     ORDER BY a.created_at DESC
     LIMIT ? OFFSET ?`,
    [userId, limit, offset],
  );
  return rows.map((r: any) => ({
    id: String(r.id),
    userId: String(r.user_id),
    username: String(r.username),
    avatar: String(r.avatar),
    type: r.type as ActivityType,
    targetId: r.target_id ? String(r.target_id) : undefined,
    extra: r.extra
      ? typeof r.extra === "string"
        ? JSON.parse(r.extra)
        : r.extra
      : undefined,
    createdAt: Number(r.created_at),
  }));
}
