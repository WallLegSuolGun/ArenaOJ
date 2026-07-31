import { Router } from "express";
import { query, execute } from "../db.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { recordActivity, fetchFeed, fetchUserActivities } from "../services/activity.js";
import { getDailyChallengeStatus } from "../services/daily.js";
import type { User, Activity } from "../../../src/types/index.js";

type UserRow = User & Record<string, unknown>;

export const usersRouter = Router();

// 列表
usersRouter.get("/", async (_req, res) => {
  const rows = await query<UserRow>(
    "SELECT * FROM users ORDER BY rating DESC LIMIT 50",
  );
  res.json(rows.map(mapUserRow));
});

// 单个用户
usersRouter.get("/:username", optionalAuth, async (req, res) => {
  const username = req.params.username;
  const rows = await query<UserRow>(
    "SELECT * FROM users WHERE username = ?",
    [username],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "User not found" });
    return;
  }
  const user = mapUserRow(rows[0]);
  // 排名
  const rankRow = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM users WHERE rating > ?",
    [user.rating],
  );
  user.rank = Number(rankRow[0]?.cnt ?? 0) + 1;

  // Rating 历史
  const rh = await query<{
    contest_id: number; contest_name: string; rating: number; rank: number; date: number;
  }>(
    "SELECT contest_id, contest_name, rating, `rank`, date FROM rating_history WHERE user_id = ? ORDER BY date ASC",
    [user.id],
  );
  user.ratingHistory = rh.map((r) => ({
    contestId: r.contest_id,
    contestName: r.contest_name,
    rating: r.rating,
    date: r.date,
    rank: r.rank,
  }));

  // 成就
  const ach = await query<{
    achievement_id: string; name: string; description: string; icon: string; color: string; unlocked_at: number;
  }>(
    "SELECT achievement_id, name, description, icon, color, unlocked_at FROM achievements WHERE user_id = ?",
    [user.id],
  );
  user.achievements = ach.map((a) => ({
    id: a.achievement_id,
    name: a.name,
    description: a.description,
    icon: a.icon,
    color: a.color as "lime" | "magenta" | "flame" | "aqua",
    unlockedAt: a.unlocked_at,
  }));

  // 提交热力图
  const heat = await query<{ date: string; count: number }>(
    "SELECT date, count FROM submission_heatmap WHERE user_id = ? ORDER BY date ASC",
    [user.id],
  );
  user.submissionHeatmap = heat.map((h) => ({ date: h.date, count: h.count }));

  // 标签统计
  const tagStats = await query<{ name: string; cnt: number }>(
    `SELECT t.name, COUNT(*) AS cnt
     FROM submissions s
     JOIN problem_tags pt ON pt.problem_id = s.problem_id
     JOIN tags t ON t.id = pt.tag_id
     WHERE s.user_id = ? AND s.status = 'AC'
     GROUP BY t.name`,
    [user.id],
  );
  user.tagStats = Object.fromEntries(tagStats.map((t) => [t.name, Number(t.cnt)]));

  // 当前登录用户的关注状态 + 今日打卡状态
  const viewerId = (req as any).user?.id as string | undefined;
  if (viewerId) {
    if (viewerId !== user.id) {
      const followRows = await query<{ follower_id: string }>(
        "SELECT follower_id FROM user_follows WHERE follower_id = ? AND followee_id = ?",
        [viewerId, user.id],
      );
      user.isFollowing = followRows.length > 0;
    } else {
      // 查看自己的资料时返回今日打卡状态
      const daily = await getDailyChallengeStatus(viewerId);
      user.todayCheckin = daily.checkedIn;
    }
  } else {
    user.isFollowing = false;
  }

  res.json(user);
});

// 用户的提交记录
usersRouter.get("/:username/submissions", async (req, res) => {
  const username = req.params.username;
  const limit = Number(req.query.limit) || 50;
  const userRows = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [username]);
  if (userRows.length === 0) {
    res.json([]);
    return;
  }
  const rows = await query(
    "SELECT * FROM submissions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userRows[0].id, limit],
  );
  res.json(rows);
});

// ============ 用户关注 ============
// 关注
usersRouter.post("/:username/follow", requireAuth, async (req, res) => {
  const targetUsername = req.params.username;
  const viewerId = (req as any).user?.id as string | undefined;
  if (!viewerId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const targetRows = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [targetUsername]);
  if (targetRows.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }
  const targetId = targetRows[0].id;
  if (targetId === viewerId) {
    res.status(400).json({ ok: false, error: "不能关注自己" });
    return;
  }
  // 幂等：已关注则直接返回成功
  const existing = await query<{ follower_id: string }>(
    "SELECT follower_id FROM user_follows WHERE follower_id = ? AND followee_id = ?",
    [viewerId, targetId],
  );
  if (existing.length === 0) {
    await execute(
      "INSERT IGNORE INTO user_follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)",
      [viewerId, targetId, Date.now()],
    );
    await execute("UPDATE users SET following_count = following_count + 1 WHERE id = ?", [viewerId]);
    await execute("UPDATE users SET follower_count = follower_count + 1 WHERE id = ?", [targetId]);
    await recordActivity(viewerId, "FOLLOW_USER", targetId);
  }
  res.json({ ok: true, isFollowing: true });
});

// 取消关注
usersRouter.delete("/:username/follow", requireAuth, async (req, res) => {
  const targetUsername = req.params.username;
  const viewerId = (req as any).user?.id as string | undefined;
  if (!viewerId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const targetRows = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [targetUsername]);
  if (targetRows.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }
  const targetId = targetRows[0].id;
  const existing = await query<{ follower_id: string }>(
    "SELECT follower_id FROM user_follows WHERE follower_id = ? AND followee_id = ?",
    [viewerId, targetId],
  );
  if (existing.length > 0) {
    await execute(
      "DELETE FROM user_follows WHERE follower_id = ? AND followee_id = ?",
      [viewerId, targetId],
    );
    await execute("UPDATE users SET following_count = GREATEST(0, following_count - 1) WHERE id = ?", [viewerId]);
    await execute("UPDATE users SET follower_count = GREATEST(0, follower_count - 1) WHERE id = ?", [targetId]);
  }
  res.json({ ok: true, isFollowing: false });
});

// 关注列表 / 粉丝列表
usersRouter.get("/:username/following", async (req, res) => {
  const username = req.params.username;
  const limit = Math.min(100, Number(req.query.limit) || 50);
  const userRows = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [username]);
  if (userRows.length === 0) {
    res.json([]);
    return;
  }
  const rows = await query<{ id: string; username: string; avatar: string }>(
    `SELECT u.id, u.username, u.avatar FROM user_follows f
     JOIN users u ON u.id = f.followee_id
     WHERE f.follower_id = ?
     ORDER BY f.created_at DESC
     LIMIT ?`,
    [userRows[0].id, limit],
  );
  res.json(rows);
});

usersRouter.get("/:username/followers", async (req, res) => {
  const username = req.params.username;
  const limit = Math.min(100, Number(req.query.limit) || 50);
  const userRows = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [username]);
  if (userRows.length === 0) {
    res.json([]);
    return;
  }
  const rows = await query<{ id: string; username: string; avatar: string }>(
    `SELECT u.id, u.username, u.avatar FROM user_follows f
     JOIN users u ON u.id = f.follower_id
     WHERE f.followee_id = ?
     ORDER BY f.created_at DESC
     LIMIT ?`,
    [userRows[0].id, limit],
  );
  res.json(rows);
});

// ============ 动态 ============
// 当前用户的关注动态（首页用）
usersRouter.get("/me/feed", requireAuth, async (req, res) => {
  const viewerId = (req as any).user?.id as string | undefined;
  if (!viewerId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const limit = Number(req.query.limit) || 20;
  const offset = Number(req.query.offset) || 0;
  const feed = await fetchFeed(viewerId, { limit, offset });
  res.json(feed as Activity[]);
});

// 某用户的动态
usersRouter.get("/:username/activities", async (req, res) => {
  const username = req.params.username;
  const limit = Number(req.query.limit) || 20;
  const offset = Number(req.query.offset) || 0;
  const userRows = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [username]);
  if (userRows.length === 0) {
    res.json([]);
    return;
  }
  const activities = await fetchUserActivities(userRows[0].id, { limit, offset });
  res.json(activities as Activity[]);
});

// ============ 每日打卡 ============
// 注：每日打卡题获取 / 打卡接口在 /api/community/daily/* 中实现

function mapUserRow(row: UserRow): User {
  return {
    id: String(row.id),
    username: String(row.username),
    avatar: String(row.avatar),
    bio: String(row.bio ?? ""),
    rating: Number(row.rating),
    maxRating: Number(row.max_rating),
    rank: 0,
    solvedCount: Number(row.solved_count),
    submissionCount: Number(row.submission_count),
    acRate: Number(row.ac_rate),
    tagStats: {},
    ratingHistory: [],
    submissionHeatmap: [],
    achievements: [],
    joinedAt: Number(row.joined_at),
    title: row.title ? String(row.title) : undefined,
    role: (row.role === "admin" ? "admin" : "user") as "user" | "admin",
    followingCount: Number(row.following_count ?? 0),
    followerCount: Number(row.follower_count ?? 0),
    streakDays: Number(row.streak_days ?? 0),
    totalCheckins: Number(row.total_checkins ?? 0),
  };
}
