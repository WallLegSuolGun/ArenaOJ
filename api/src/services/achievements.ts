/**
 * 成就系统服务
 * 预设成就定义；在用户关键事件（AC 题、写题解、连续打卡等）发生时检查并授予
 */
import { execute, query } from "../db.js";

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: "lime" | "magenta" | "flame" | "aqua";
}

// 预设成就定义
export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  // AC 数量成就
  { id: "first_ac", name: "首战告捷", description: "第一次 AC 提交", icon: "🎯", color: "lime" },
  { id: "ac_10", name: "初露锋芒", description: "AC 10 道题目", icon: "🌟", color: "lime" },
  { id: "ac_50", name: "勤学苦练", description: "AC 50 道题目", icon: "💪", color: "aqua" },
  { id: "ac_100", name: "百题斩", description: "AC 100 道题目", icon: "🏆", color: "flame" },
  { id: "ac_500", name: "传奇解题者", description: "AC 500 道题目", icon: "👑", color: "magenta" },
  // 打卡成就
  { id: "streak_7", name: "一周不辍", description: "连续 7 天打卡", icon: "📅", color: "lime" },
  { id: "streak_30", name: "月度坚持", description: "连续 30 天打卡", icon: "🗓️", color: "aqua" },
  { id: "streak_100", name: "百日筑基", description: "连续 100 天打卡", icon: "🔥", color: "flame" },
  // 题解成就
  { id: "first_solution", name: "笔耕不辍", description: "发布第一篇题解", icon: "✍️", color: "lime" },
  { id: "solution_10", name: "题解达人", description: "发布 10 篇题解", icon: "📚", color: "aqua" },
  // 关注成就
  { id: "followed_10", name: "小有名气", description: "获得 10 位关注者", icon: "👥", color: "lime" },
  { id: "followed_100", name: "众星捧月", description: "获得 100 位关注者", icon: "🌟", color: "magenta" },
];

/**
 * 授予成就（幂等：已授予则跳过）
 * 返回是否实际新授予
 */
export async function grantAchievement(userId: string, achievementId: string): Promise<boolean> {
  const def = ACHIEVEMENT_DEFS.find((d) => d.id === achievementId);
  if (!def) {
    console.warn(`[achievements] 未知成就 ID: ${achievementId}`);
    return false;
  }
  // 检查是否已授予
  const existing = await query<{ id: number }>(
    "SELECT id FROM achievements WHERE user_id = ? AND achievement_id = ?",
    [userId, achievementId],
  );
  if (existing.length > 0) return false;

  // id 列为 INT AUTO_INCREMENT，由数据库自增分配，无需应用层生成
  await execute(
    `INSERT INTO achievements (user_id, achievement_id, name, description, icon, color, unlocked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, def.id, def.name, def.description, def.icon, def.color, Date.now()],
  );
  // 写动态
  try {
    const { recordActivity } = await import("./activity.js");
    await recordActivity(userId, "UNLOCK_ACHIEVEMENT", def.id, { name: def.name });
  } catch (e) {
    console.warn("[achievements] 记录动态失败:", (e as Error).message);
  }
  return true;
}

/**
 * 检查并授予用户所有应当解锁的成就
 * 在 AC / 写题解 / 关注 等事件后调用
 */
export async function checkAndGrantAchievements(userId: string): Promise<string[]> {
  const granted: string[] = [];
  // 读取用户数据
  const userRows = await query<{
    solved_count: number; streak_days: number; total_checkins: number; follower_count: number;
  }>(
    "SELECT solved_count, streak_days, total_checkins, follower_count FROM users WHERE id = ?",
    [userId],
  );
  if (userRows.length === 0) return granted;
  const u = userRows[0];
  const solved = Number(u.solved_count);
  const streak = Number(u.streak_days);

  // AC 数量
  if (solved >= 1) {
    if (await grantAchievement(userId, "first_ac")) granted.push("first_ac");
  }
  if (solved >= 10) {
    if (await grantAchievement(userId, "ac_10")) granted.push("ac_10");
  }
  if (solved >= 50) {
    if (await grantAchievement(userId, "ac_50")) granted.push("ac_50");
  }
  if (solved >= 100) {
    if (await grantAchievement(userId, "ac_100")) granted.push("ac_100");
  }
  if (solved >= 500) {
    if (await grantAchievement(userId, "ac_500")) granted.push("ac_500");
  }
  // 打卡
  if (streak >= 7) {
    if (await grantAchievement(userId, "streak_7")) granted.push("streak_7");
  }
  if (streak >= 30) {
    if (await grantAchievement(userId, "streak_30")) granted.push("streak_30");
  }
  if (streak >= 100) {
    if (await grantAchievement(userId, "streak_100")) granted.push("streak_100");
  }
  // 关注
  if (Number(u.follower_count) >= 10) {
    if (await grantAchievement(userId, "followed_10")) granted.push("followed_10");
  }
  if (Number(u.follower_count) >= 100) {
    if (await grantAchievement(userId, "followed_100")) granted.push("followed_100");
  }
  // 题解
  const solCount = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM solutions WHERE author_id = ? AND is_hidden = 0",
    [userId],
  );
  const sols = Number(solCount[0]?.cnt ?? 0);
  if (sols >= 1) {
    if (await grantAchievement(userId, "first_solution")) granted.push("first_solution");
  }
  if (sols >= 10) {
    if (await grantAchievement(userId, "solution_10")) granted.push("solution_10");
  }
  return granted;
}
