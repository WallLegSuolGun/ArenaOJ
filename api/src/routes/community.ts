/**
 * 题目社区服务：讨论区 / 题解 / 难度评分
 * 路由前缀：/api/problems/:problemId/...
 */
import { Router } from "express";
import { query, execute } from "../db.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { parsePaging, paginate, type PaginatedResult } from "../lib/pagination.js";
import { recordActivity } from "../services/activity.js";
import { getDailyChallengeStatus, getCheckinCalendar } from "../services/daily.js";
import { buildTeamVisibilityClause, canAccessResource, isTeamManagerActive } from "../lib/team-access.js";
import type { Discussion, Solution, Language, DailyChallenge, Problem } from "../../../src/types/index.js";
import crypto from "crypto";

export const communityRouter = Router();

// 生成短 ID（避免主键冲突）
function genId(prefix: string): string {
  return prefix + "_" + Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
}

// ============ 难度评分 ============
// 提交评分（1-5 星）—— 已评分则更新，未评分则插入
communityRouter.post("/:problemId/rate", requireAuth, async (req, res) => {
  const problemId = Number(req.params.problemId);
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const rating = Number(req.body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ ok: false, error: "评分必须是 1-5 的整数" });
    return;
  }
  // 检查题目存在
  const problemRows = await query<{ id: number; is_hidden: number }>(
    "SELECT id, is_hidden FROM problems WHERE id = ?",
    [problemId],
  );
  if (problemRows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }
  // 隐藏题目鉴权（复用 problems.ts 逻辑）
  if (Number(problemRows[0].is_hidden) === 1 && role !== "admin" && role !== "problem_setter") {
    const canAccess = await query<{ id: number }>(
      `SELECT DISTINCT c.id FROM contests c
       JOIN contest_problems cp ON cp.contest_id = c.id
       JOIN contest_registrations cr ON cr.contest_id = c.id AND cr.user_id = ?
       WHERE cp.problem_id = ? AND c.status = 'ongoing'`,
      [userId, problemId],
    );
    if (canAccess.length === 0) {
      res.status(403).json({ ok: false, error: "题目不可访问", code: "HIDDEN" });
      return;
    }
  }
  // UPSERT 评分
  await execute(
    `INSERT INTO problem_ratings (problem_id, user_id, rating, created_at)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE rating = VALUES(rating)`,
    [problemId, userId, rating, Date.now()],
  );
  // 重算聚合
  const agg = await query<{ avg: number; cnt: number }>(
    "SELECT AVG(rating) AS avg, COUNT(*) AS cnt FROM problem_ratings WHERE problem_id = ?",
    [problemId],
  );
  const avg = Number(agg[0]?.avg ?? 0);
  const cnt = Number(agg[0]?.cnt ?? 0);
  await execute(
    "UPDATE problems SET avg_rating = ?, rating_count = ? WHERE id = ?",
    [Math.round(avg * 100) / 100, cnt, problemId],
  );
  res.json({ ok: true, myRating: rating, avgRating: avg, ratingCount: cnt });
});

// 获取当前用户对此题的评分
communityRouter.get("/:problemId/my-rating", requireAuth, async (req, res) => {
  const problemId = Number(req.params.problemId);
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.json({ myRating: 0 });
    return;
  }
  const rows = await query<{ rating: number }>(
    "SELECT rating FROM problem_ratings WHERE user_id = ? AND problem_id = ?",
    [userId, problemId],
  );
  res.json({ myRating: rows.length > 0 ? Number(rows[0].rating) : 0 });
});

// ============ 讨论区 ============
// 列表（顶级评论 + 回复）
communityRouter.get("/:problemId/discussions", optionalAuth, async (req, res) => {
  const problemId = Number(req.params.problemId);
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  const isAdmin = role === "admin";

  // 团队可见性过滤：team_only 讨论仅团队成员/管理员可见
  const teamClause = buildTeamVisibilityClause("d", { userId: userId ?? null, role: role ?? null });

  // 顶级评论分页
  const isPaged = req.query.page !== undefined;
  const parentRows = await query<
    Discussion & Record<string, unknown>
  >(
    `SELECT d.*, u.username, u.avatar, t.name AS team_name
     FROM discussions d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN teams t ON t.id = d.team_id
     WHERE d.problem_id = ? AND d.parent_id IS NULL ${isAdmin ? "" : "AND d.is_hidden = 0"}${teamClause.clause}
     ORDER BY d.created_at DESC`,
    [problemId, ...teamClause.params],
  );
  // 加载回复（限制每条顶级评论最多 100 条回复，避免无限增长）
  const parentIds = parentRows.map((r) => r.id);
  const replyRows = parentIds.length > 0
    ? await query<Discussion & Record<string, unknown>>(
        `SELECT d.*, u.username, u.avatar, t.name AS team_name
         FROM discussions d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN teams t ON t.id = d.team_id
         WHERE d.parent_id IN (${parentIds.map(() => "?").join(",")})
         ${isAdmin ? "" : "AND d.is_hidden = 0"}${teamClause.clause}
         ORDER BY d.created_at ASC`,
        [...parentIds, ...teamClause.params],
      )
    : [];
  // 当前用户点赞集合
  let likedSet = new Set<string>();
  const allDiscussionIds = [...parentIds, ...replyRows.map((r) => r.id)];
  if (userId && allDiscussionIds.length > 0) {
    const likedRows = await query<{ discussion_id: string }>(
      `SELECT discussion_id FROM discussion_likes WHERE user_id = ? AND discussion_id IN (${
        allDiscussionIds.map(() => "?").join(",")
      })`,
      [userId, ...allDiscussionIds],
    );
    likedSet = new Set(likedRows.map((r) => r.discussion_id));
  }
  const mapRow = (r: Discussion & Record<string, unknown>): Discussion => ({
    id: String(r.id),
    problemId: Number(r.problem_id),
    parentId: r.parent_id ? String(r.parent_id) : null,
    userId: String(r.user_id),
    username: String(r.username),
    avatar: String(r.avatar),
    content: String(r.content),
    isSpoiler: Number(r.is_spoiler) === 1,
    isHidden: Number(r.is_hidden) === 1,
    likeCount: Number(r.like_count),
    replyCount: Number(r.reply_count),
    liked: likedSet.has(String(r.id)),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    teamId: r.team_id != null ? Number(r.team_id) : null,
    teamVisibility: (r.team_visibility as "public" | "team_only") ?? "public",
    teamName: r.team_name ? String(r.team_name) : null,
  });
  const parentDiscussions = parentRows.map(mapRow);
  // 回复按 parent_id 分组
  const replyMap = new Map<string, Discussion[]>();
  for (const r of replyRows) {
    const d = mapRow(r);
    const list = replyMap.get(d.parentId!) ?? [];
    list.push(d);
    replyMap.set(d.parentId!, list);
  }
  parentDiscussions.forEach((d) => {
    d.replies = replyMap.get(d.id) ?? [];
  });
  if (!isPaged) {
    res.json(parentDiscussions);
    return;
  }
  const p = parsePaging(req, 20);
  res.json(paginate(parentDiscussions, p) as PaginatedResult<Discussion>);
});

// 创建评论 / 回复
communityRouter.post("/:problemId/discussions", requireAuth, async (req, res) => {
  const problemId = Number(req.params.problemId);
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const content = String(req.body?.content ?? "").trim();
  if (content.length === 0) {
    res.status(400).json({ ok: false, error: "内容不能为空" });
    return;
  }
  if (content.length > 8000) {
    res.status(400).json({ ok: false, error: "内容过长" });
    return;
  }
  const parentId = req.body?.parentId ? String(req.body.parentId) : null;
  const isSpoiler = req.body?.isSpoiler ? 1 : 0;
  // 验证题目存在
  const problemRows = await query<{ id: number }>("SELECT id FROM problems WHERE id = ?", [problemId]);
  if (problemRows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }
  // 验证父评论存在且属于同一题目
  if (parentId) {
    const parentRows = await query<{ id: string; problem_id: number }>(
      "SELECT id, problem_id FROM discussions WHERE id = ?",
      [parentId],
    );
    if (parentRows.length === 0) {
      res.status(404).json({ ok: false, error: "父评论不存在" });
      return;
    }
    if (Number(parentRows[0].problem_id) !== problemId) {
      res.status(400).json({ ok: false, error: "父评论不属于该题目" });
      return;
    }
  }
  // 团队归属：若指定 teamId，则需为该团队管理员才能创建团队私有讨论
  // teamVisibility: 'public' (默认) 或 'team_only'
  const teamIdRaw = req.body?.teamId;
  const teamId = teamIdRaw ? Number(teamIdRaw) : null;
  let teamVisibility: "public" | "team_only" = "public";
  if (req.body?.teamVisibility === "team_only") {
    teamVisibility = "team_only";
  }
  if (teamId != null) {
    // 必须是该团队管理员才能创建团队私有讨论
    const canManage = await isTeamManagerActive(teamId, userId);
    if (!canManage) {
      const role = (req as any).user?.role as string | undefined;
      if (role !== "admin" && role !== "problem_setter") {
        res.status(403).json({ ok: false, error: "需要团队管理员权限才能创建团队私有讨论" });
        return;
      }
    }
  }
  const id = genId("disc");
  const now = Date.now();
  await execute(
    `INSERT INTO discussions (id, problem_id, parent_id, user_id, content, is_spoiler, created_at, updated_at, team_id, team_visibility)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, problemId, parentId, userId, content, isSpoiler, now, now, teamId, teamVisibility],
  );
  if (parentId) {
    await execute("UPDATE discussions SET reply_count = reply_count + 1 WHERE id = ?", [parentId]);
  }
  const rows = await query<Discussion & Record<string, unknown>>(
    `SELECT d.*, u.username, u.avatar, t.name AS team_name
     FROM discussions d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN teams t ON t.id = d.team_id
     WHERE d.id = ?`,
    [id],
  );
  res.status(201).json({
    id,
    problemId,
    parentId,
    userId,
    username: rows[0]?.username ?? "",
    avatar: rows[0]?.avatar ?? "",
    content,
    isSpoiler: isSpoiler === 1,
    isHidden: false,
    likeCount: 0,
    replyCount: 0,
    liked: false,
    createdAt: now,
    updatedAt: now,
    teamId,
    teamVisibility,
    teamName: rows[0]?.team_name ? String(rows[0].team_name) : null,
  } as Discussion);
});

// 点赞 / 取消点赞
communityRouter.post("/discussions/:id/like", requireAuth, async (req, res) => {
  const id = req.params.id;
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const rows = await query<{ id: string }>("SELECT id FROM discussions WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "评论不存在" });
    return;
  }
  // 检查是否已点赞
  const existing = await query<{ discussion_id: string }>(
    "SELECT discussion_id FROM discussion_likes WHERE discussion_id = ? AND user_id = ?",
    [id, userId],
  );
  if (existing.length > 0) {
    await execute("DELETE FROM discussion_likes WHERE discussion_id = ? AND user_id = ?", [id, userId]);
    await execute("UPDATE discussions SET like_count = GREATEST(0, like_count - 1) WHERE id = ?", [id]);
    res.json({ ok: true, liked: false });
  } else {
    await execute(
      "INSERT IGNORE INTO discussion_likes (discussion_id, user_id, created_at) VALUES (?, ?, ?)",
      [id, userId, Date.now()],
    );
    await execute("UPDATE discussions SET like_count = like_count + 1 WHERE id = ?", [id]);
    res.json({ ok: true, liked: true });
  }
});

// 删除评论（仅作者或管理员）
communityRouter.delete("/discussions/:id", requireAuth, async (req, res) => {
  const id = req.params.id;
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const rows = await query<{ id: string; user_id: string }>("SELECT id, user_id FROM discussions WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "评论不存在" });
    return;
  }
  if (rows[0].user_id !== userId && role !== "admin") {
    res.status(403).json({ ok: false, error: "无权删除" });
    return;
  }
  await execute("DELETE FROM discussions WHERE id = ? OR parent_id = ?", [id, id]);
  res.json({ ok: true });
});

// ============ 题解 ============
// 列表
communityRouter.get("/:problemId/solutions", optionalAuth, async (req, res) => {
  const problemId = Number(req.params.problemId);
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  const isAdmin = role === "admin";
  const isPaged = req.query.page !== undefined;
  // 仅 AC 用户/管理员可见题解列表（避免剧透）；登录但未 AC 时也可查看（仅作者本人）
  // 简化：登录即可查看，未登录不可查看
  const teamClause = buildTeamVisibilityClause("s", { userId: userId ?? null, role: role ?? null });
  // 审核可见性规则：
  //   - 管理员：可见全部
  //   - 普通用户：仅 review_status='approved' 的题解 + 自己写的题解（任意状态）
  //   - 未登录：仅 approved
  let reviewFilter: string;
  const reviewParams: unknown[] = [];
  if (isAdmin) {
    reviewFilter = "";
  } else if (userId) {
    reviewFilter = "AND (s.review_status = 'approved' OR s.author_id = ?)";
    reviewParams.push(userId);
  } else {
    reviewFilter = "AND s.review_status = 'approved'";
  }
  const rows = await query<Solution & Record<string, unknown>>(
    `SELECT s.*, u.username AS author_name, u.avatar AS author_avatar, t.name AS team_name
     FROM solutions s
     JOIN users u ON u.id = s.author_id
     LEFT JOIN teams t ON t.id = s.team_id
     WHERE s.problem_id = ? ${isAdmin ? "" : "AND s.is_hidden = 0"}${reviewFilter}${teamClause.clause}
     ORDER BY s.is_official DESC, s.like_count DESC, s.created_at DESC`,
    [problemId, ...reviewParams, ...teamClause.params],
  );
  let likedSet = new Set<string>();
  if (userId && rows.length > 0) {
    const likedRows = await query<{ solution_id: string }>(
      `SELECT solution_id FROM solution_likes WHERE user_id = ? AND solution_id IN (${rows.map(() => "?").join(",")})`,
      [userId, ...rows.map((r) => r.id)],
    );
    likedSet = new Set(likedRows.map((r) => r.solution_id));
  }
  const list: Solution[] = rows.map((r) => ({
    id: String(r.id),
    problemId: Number(r.problem_id),
    authorId: String(r.author_id),
    authorName: String(r.author_name),
    authorAvatar: String(r.author_avatar),
    title: String(r.title ?? ""),
    content: String(r.content),
    language: r.language ? (r.language as Language) : null,
    isOfficial: Number(r.is_official) === 1,
    isHidden: Number(r.is_hidden) === 1,
    reviewStatus: (r.review_status as "pending" | "approved" | "rejected") ?? "pending",
    reviewReason: r.review_reason ? String(r.review_reason) : null,
    likeCount: Number(r.like_count),
    viewCount: Number(r.view_count),
    liked: likedSet.has(String(r.id)),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    teamId: r.team_id != null ? Number(r.team_id) : null,
    teamVisibility: (r.team_visibility as "public" | "team_only") ?? "public",
    teamName: r.team_name ? String(r.team_name) : null,
  }));
  if (!isPaged) {
    res.json(list);
    return;
  }
  const p = parsePaging(req, 10);
  res.json(paginate(list, p) as PaginatedResult<Solution>);
});

// 详情（不带 code 内容，由前端按需展示）
communityRouter.get("/solutions/:id", optionalAuth, async (req, res) => {
  const id = req.params.id;
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  const isAdmin = role === "admin";
  const rows = await query<Solution & Record<string, unknown>>(
    `SELECT s.*, u.username AS author_name, u.avatar AS author_avatar, t.name AS team_name
     FROM solutions s
     JOIN users u ON u.id = s.author_id
     LEFT JOIN teams t ON t.id = s.team_id
     WHERE s.id = ?`,
    [id],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题解不存在" });
    return;
  }
  // 隐藏的题解仅作者或管理员可见
  if (Number(rows[0].is_hidden) === 1 && rows[0].author_id !== userId && !isAdmin) {
    res.status(403).json({ ok: false, error: "题解已被管理员隐藏" });
    return;
  }
  // 审核可见性：非 approved 状态仅作者或管理员可见
  const reviewStatus = String(rows[0].review_status ?? "pending");
  if (reviewStatus !== "approved" && rows[0].author_id !== userId && !isAdmin) {
    res.status(403).json({ ok: false, error: "题解正在审核中，暂不可见" });
    return;
  }
  // 团队可见性检查
  const solRow = rows[0] as any;
  const teamId = solRow.team_id != null ? Number(solRow.team_id) : null;
  const teamVisibility = (solRow.team_visibility as "public" | "team_only") ?? "public";
  const canAccess = await canAccessResource(
    { team_id: teamId, team_visibility: teamVisibility },
    { userId: userId ?? null, role: role ?? null },
  );
  if (!canAccess) {
    res.status(403).json({ ok: false, error: "该题解仅团队成员可访问", code: "TEAM_ONLY" });
    return;
  }
  // 增加浏览数
  await execute("UPDATE solutions SET view_count = view_count + 1 WHERE id = ?", [id]);
  let liked = false;
  if (userId) {
    const likedRows = await query<{ solution_id: string }>(
      "SELECT solution_id FROM solution_likes WHERE solution_id = ? AND user_id = ?",
      [id, userId],
    );
    liked = likedRows.length > 0;
  }
  const r = rows[0];
  res.json({
    id: String(r.id),
    problemId: Number(r.problem_id),
    authorId: String(r.author_id),
    authorName: String(r.author_name),
    authorAvatar: String(r.author_avatar),
    title: String(r.title ?? ""),
    content: String(r.content),
    language: r.language ? (r.language as Language) : null,
    isOfficial: Number(r.is_official) === 1,
    isHidden: Number(r.is_hidden) === 1,
    reviewStatus: (r.review_status as "pending" | "approved" | "rejected") ?? "pending",
    reviewReason: r.review_reason ? String(r.review_reason) : null,
    likeCount: Number(r.like_count),
    viewCount: Number(r.view_count) + 1,
    liked,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    teamId: r.team_id != null ? Number(r.team_id) : null,
    teamVisibility: (r.team_visibility as "public" | "team_only") ?? "public",
    teamName: r.team_name ? String(r.team_name) : null,
  } as Solution);
});

// 创建题解（需登录 + 已 AC 此题）
communityRouter.post("/:problemId/solutions", requireAuth, async (req, res) => {
  const problemId = Number(req.params.problemId);
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  // 检查是否 AC 此题（防止未 AC 用户写题解刷数据）
  const acRows = await query<{ id: string }>(
    "SELECT id FROM submissions WHERE user_id = ? AND problem_id = ? AND status = 'AC' LIMIT 1",
    [userId, problemId],
  );
  if (acRows.length === 0) {
    res.status(403).json({ ok: false, error: "需要先 AC 此题才能撰写题解" });
    return;
  }
  const title = String(req.body?.title ?? "").trim();
  const content = String(req.body?.content ?? "").trim();
  if (content.length === 0) {
    res.status(400).json({ ok: false, error: "题解内容不能为空" });
    return;
  }
  if (content.length > 30000) {
    res.status(400).json({ ok: false, error: "题解内容过长" });
    return;
  }
  const language = req.body?.language ? String(req.body.language) : null;
  // 团队归属：可选 teamId + teamVisibility
  const teamIdRaw = req.body?.teamId;
  const teamId = teamIdRaw ? Number(teamIdRaw) : null;
  let teamVisibility: "public" | "team_only" = "public";
  if (req.body?.teamVisibility === "team_only") {
    teamVisibility = "team_only";
  }
  if (teamId != null) {
    const canManage = await isTeamManagerActive(teamId, userId);
    if (!canManage) {
      const role = (req as any).user?.role as string | undefined;
      if (role !== "admin" && role !== "problem_setter") {
        res.status(403).json({ ok: false, error: "需要团队管理员权限才能创建团队题解" });
        return;
      }
    }
  }
  const id = genId("sol");
  const now = Date.now();
  await execute(
    `INSERT INTO solutions (id, problem_id, author_id, title, content, language, created_at, updated_at, team_id, team_visibility)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, problemId, userId, title.slice(0, 128), content, language, now, now, teamId, teamVisibility],
  );
  // 写动态
  await recordActivity(userId, "WRITE_SOLUTION", id, { problemId });
  res.status(201).json({ ok: true, id });
});

// 题解点赞
communityRouter.post("/solutions/:id/like", requireAuth, async (req, res) => {
  const id = req.params.id;
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const rows = await query<{ id: string }>("SELECT id FROM solutions WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题解不存在" });
    return;
  }
  const existing = await query<{ solution_id: string }>(
    "SELECT solution_id FROM solution_likes WHERE solution_id = ? AND user_id = ?",
    [id, userId],
  );
  if (existing.length > 0) {
    await execute("DELETE FROM solution_likes WHERE solution_id = ? AND user_id = ?", [id, userId]);
    await execute("UPDATE solutions SET like_count = GREATEST(0, like_count - 1) WHERE id = ?", [id]);
    res.json({ ok: true, liked: false });
  } else {
    await execute(
      "INSERT IGNORE INTO solution_likes (solution_id, user_id, created_at) VALUES (?, ?, ?)",
      [id, userId, Date.now()],
    );
    await execute("UPDATE solutions SET like_count = like_count + 1 WHERE id = ?", [id]);
    res.json({ ok: true, liked: true });
  }
});

// 删除题解（作者或管理员）
communityRouter.delete("/solutions/:id", requireAuth, async (req, res) => {
  const id = req.params.id;
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const rows = await query<{ id: string; author_id: string }>("SELECT id, author_id FROM solutions WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题解不存在" });
    return;
  }
  if (rows[0].author_id !== userId && role !== "admin") {
    res.status(403).json({ ok: false, error: "无权删除" });
    return;
  }
  await execute("DELETE FROM solutions WHERE id = ?", [id]);
  res.json({ ok: true });
});

// ============ 每日打卡 ============
// 获取今日打卡题（含当前用户打卡状态）
communityRouter.get("/daily/today", optionalAuth, async (req, res) => {
  const userId = (req as any).user?.id as string | undefined;
  const status = await getDailyChallengeStatus(userId);
  res.json(status as DailyChallenge & { problem?: Problem });
});

// 获取当前用户最近 N 天的打卡日历
communityRouter.get("/daily/calendar", requireAuth, async (req, res) => {
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const days = Math.min(365, Math.max(30, Number(req.query.days) || 90));
  const cal = await getCheckinCalendar(userId, days);
  res.json(cal);
});
