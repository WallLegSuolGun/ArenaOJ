import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { query, execute } from "../db.js";
import { requireAuth, getUserId } from "../middleware/auth.js";

export const teamsRouter = Router();

// ============ 类型定义 ============
interface TeamRow {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  avatar: string;
  owner_id: string;
  visibility: "public" | "private" | "hidden";
  member_count: number;
  created_at: number;
  updated_at: number;
}

interface TeamMemberRow {
  team_id: number;
  user_id: string;
  role: "owner" | "admin" | "member";
  joined_at: number;
  status: "active" | "invited" | "requested" | "left" | "kicked";
}

// 带用户信息的成员行（JOIN users 表后）
interface TeamMemberWithUserRow extends TeamMemberRow {
  username: string;
  avatar: string;
  rating: number;
}

// 带用户信息的成员行（不含 rating，用于申请列表）
interface TeamMemberBasicRow extends TeamMemberRow {
  username: string;
  avatar: string;
}

interface Team {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  avatar: string;
  ownerId: string;
  ownerUsername?: string;
  visibility: "public" | "private" | "hidden";
  memberCount: number;
  createdAt: number;
  updatedAt: number;
  // 当前用户相关
  myRole?: "owner" | "admin" | "member" | null;
  myStatus?: "active" | "invited" | "requested" | "left" | "kicked" | null;
}

// ============ async 包装器 ============
type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
function wrap(fn: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error("[teams error]", err);
      res.status(500).json({ ok: false, error: err?.message ?? "Internal error" });
    });
  };
}

// ============ 工具函数 ============
function mapTeamRow(row: TeamRow): Team {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    avatar: row.avatar,
    ownerId: row.owner_id,
    visibility: row.visibility,
    memberCount: row.member_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// slug 生成：中文/特殊字符转拼音无效时用 base36
function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // 若全是非 ASCII（如纯中文），fallback 用时间戳 base36
  if (!base || /^[^a-z0-9]+$/.test(base)) {
    return "team-" + Date.now().toString(36);
  }
  return base.slice(0, 64);
}

// 查询用户在某团队的成员记录（含 status）
async function getMemberRecord(teamId: number, userId: string): Promise<TeamMemberRow | null> {
  const rows = await query<TeamMemberRow>(
    "SELECT team_id, user_id, role, joined_at, status FROM team_members WHERE team_id = ? AND user_id = ?",
    [teamId, userId],
  );
  return rows[0] ?? null;
}

// 判断用户是否为团队成员（active 状态）
async function isTeamMember(teamId: number, userId: string): Promise<boolean> {
  const m = await getMemberRecord(teamId, userId);
  return m?.status === "active";
}

// 判断用户是否有团队管理权限（owner 或 admin）
async function isTeamManager(teamId: number, userId: string): Promise<boolean> {
  const m = await getMemberRecord(teamId, userId);
  return m?.status === "active" && (m.role === "owner" || m.role === "admin");
}

// 判断用户是否为团队 owner
async function isTeamOwner(teamId: number, userId: string): Promise<boolean> {
  const m = await getMemberRecord(teamId, userId);
  return m?.status === "active" && m.role === "owner";
}

// 判断用户是否能访问团队（可见性 + 成员）
async function canAccessTeam(teamId: number, userId: string | null, userRole: string | null): Promise<boolean> {
  // 管理员可访问所有团队
  if (userRole === "admin" || userRole === "problem_setter") return true;
  const teams = await query<{ visibility: string }>("SELECT visibility FROM teams WHERE id = ?", [teamId]);
  if (teams.length === 0) return false;
  const vis = teams[0].visibility;
  // public 团队所有人可访问
  if (vis === "public") return true;
  // private/hidden 仅团队成员可访问
  if (!userId) return false;
  return isTeamMember(teamId, userId);
}

// 更新团队成员数冗余字段
async function refreshMemberCount(teamId: number): Promise<void> {
  const result = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM team_members WHERE team_id = ? AND status = 'active'",
    [teamId],
  );
  const count = result[0]?.cnt ?? 0;
  await execute("UPDATE teams SET member_count = ?, updated_at = ? WHERE id = ?", [count, Date.now(), teamId]);
}

// ============ 路由 ============

// 创建团队
teamsRouter.post(
  "/",
  requireAuth,
  wrap(async (req, res) => {
    const userId = getUserId(req)!;
    const userRole = (req as any).user?.role ?? null;
    // 站点配置：是否允许普通用户创建团队（管理员始终可创建）
    // 默认 "true"（允许），管理员可在站点设置中关闭
    if (userRole !== "admin" && userRole !== "problem_setter") {
      const cfgRows = await query<{ value: string }>(
        "SELECT value FROM site_config WHERE `key` = 'allow_user_create_team'",
      );
      const allow = cfgRows[0]?.value ?? "true";
      if (allow !== "true") {
        res.status(403).json({ ok: false, error: "管理员已关闭普通用户创建团队功能" });
        return;
      }
    }
    const { name, description, visibility } = req.body || {};
    if (!name || typeof name !== "string" || name.trim().length < 2 || name.trim().length > 64) {
      res.status(400).json({ ok: false, error: "团队名称需 2-64 字符" });
      return;
    }
    const vis = visibility === "private" || visibility === "hidden" ? visibility : "public";
    const slug = slugify(name.trim());
    // 检查 slug 冲突
    const existing = await query<{ id: number }>("SELECT id FROM teams WHERE slug = ?", [slug]);
    if (existing.length > 0) {
      res.status(409).json({ ok: false, error: "团队标识冲突，请换一个名称" });
      return;
    }
    const now = Date.now();
    const result = await execute(
      "INSERT INTO teams (name, slug, description, avatar, owner_id, visibility, member_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)",
      [name.trim(), slug, description ?? null, name.trim().charAt(0).toUpperCase(), userId, vis, now, now],
    );
    const teamId = result.insertId;
    // owner 加入成员表
    await execute(
      "INSERT INTO team_members (team_id, user_id, role, joined_at, status) VALUES (?, ?, 'owner', ?, 'active')",
      [teamId, userId, now],
    );
    res.json({ ok: true, team: { id: teamId, slug } });
  }),
);

// 团队列表（带搜索 + 分页）
teamsRouter.get(
  "/",
  wrap(async (req, res) => {
    const userId = (req as any).user?.id ?? null;
    const userRole = (req as any).user?.role ?? null;
    const search = (req.query.search as string) || "";
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = Math.min(parseInt(req.query.pageSize as string) || 20, 50);
    const offset = (page - 1) * pageSize;

    // hidden 团队对非成员不可见；private 团队对非成员不可见列表
    let sql = "SELECT * FROM teams WHERE visibility = 'public'";
    const params: any[] = [];
    if (search) {
      sql += " AND (name LIKE ? OR description LIKE ?)";
      params.push(`%${search}%`, `%${search}%`);
    }
    // 如果登录，加上自己已加入的团队
    if (userId) {
      sql += ` UNION SELECT t.* FROM teams t INNER JOIN team_members m ON t.id = m.team_id
              WHERE m.user_id = ? AND m.status = 'active'`;
      params.push(userId);
    }
    sql += " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    params.push(pageSize, offset);

    const teams = await query<TeamRow>(sql, params);
    // 总数
    let countSql = "SELECT COUNT(*) AS total FROM teams WHERE visibility = 'public'";
    const countParams: any[] = [];
    if (search) {
      countSql += " AND (name LIKE ? OR description LIKE ?)";
      countParams.push(`%${search}%`, `%${search}%`);
    }
    if (userId) {
      countSql += ` UNION SELECT t.id FROM teams t INNER JOIN team_members m ON t.id = m.team_id
                   WHERE m.user_id = ? AND m.status = 'active'`;
      countParams.push(userId);
    }
    // UNION 后 COUNT 复杂，简化为子查询
    const totalRow = await query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM (${countSql}) AS sub`,
      countParams,
    );
    const total = totalRow[0]?.total ?? 0;

    const result = teams.map(mapTeamRow);
    // 填充 myRole/myStatus
    if (userId) {
      for (const t of result) {
        const m = await getMemberRecord(t.id, userId);
        t.myRole = m?.status === "active" ? m.role : null;
        t.myStatus = m?.status ?? null;
      }
    }

    if (req.query.page) {
      res.json({ ok: true, items: result, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
    } else {
      res.json({ ok: true, items: result });
    }
  }),
);

// 团队详情
teamsRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = (req as any).user?.id ?? null;
    const userRole = (req as any).user?.role ?? null;

    const teams = await query<TeamRow>("SELECT * FROM teams WHERE id = ?", [teamId]);
    if (teams.length === 0) {
      res.status(404).json({ ok: false, error: "团队不存在" });
      return;
    }
    const team = mapTeamRow(teams[0]);

    // 权限检查：hidden/private 团队仅成员可见
    if (team.visibility !== "public") {
      const can = await canAccessTeam(teamId, userId, userRole);
      if (!can) {
        res.status(403).json({ ok: false, error: "无权访问此团队" });
        return;
      }
    }

    // owner 用户名
    const ownerRows = await query<{ username: string }>("SELECT username FROM users WHERE id = ?", [team.ownerId]);
    team.ownerUsername = ownerRows[0]?.username;

    // myRole/myStatus
    if (userId) {
      const m = await getMemberRecord(teamId, userId);
      team.myRole = m?.status === "active" ? m.role : null;
      team.myStatus = m?.status ?? null;
    }

    res.json({ ok: true, team });
  }),
);

// 更新团队信息（owner/admin）
teamsRouter.put(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = getUserId(req)!;
    const isManager = await isTeamManager(teamId, userId);
    if (!isManager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const { name, description, visibility } = req.body || {};
    const updates: string[] = [];
    const params: any[] = [];
    if (name && typeof name === "string" && name.trim().length >= 2 && name.trim().length <= 64) {
      updates.push("name = ?");
      params.push(name.trim());
      updates.push("avatar = ?");
      params.push(name.trim().charAt(0).toUpperCase());
    }
    if (description !== undefined) {
      updates.push("description = ?");
      params.push(description ?? null);
    }
    if (visibility === "public" || visibility === "private" || visibility === "hidden") {
      updates.push("visibility = ?");
      params.push(visibility);
    }
    if (updates.length === 0) {
      res.status(400).json({ ok: false, error: "无更新字段" });
      return;
    }
    updates.push("updated_at = ?");
    params.push(Date.now());
    params.push(teamId);
    await execute(`UPDATE teams SET ${updates.join(", ")} WHERE id = ?`, params);
    res.json({ ok: true });
  }),
);

// 删除团队（仅 owner）
teamsRouter.delete(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = getUserId(req)!;
    const isOwner = await isTeamOwner(teamId, userId);
    if (!isOwner) {
      res.status(403).json({ ok: false, error: "仅团队拥有者可删除团队" });
      return;
    }
    // 删除成员记录
    await execute("DELETE FROM team_members WHERE team_id = ?", [teamId]);
    // 清空资源的 team_id（不删除资源本身）
    await execute("UPDATE problems SET team_id = NULL, team_visibility = 'public' WHERE team_id = ?", [teamId]);
    await execute("UPDATE discussions SET team_id = NULL, team_visibility = 'public' WHERE team_id = ?", [teamId]);
    await execute("UPDATE solutions SET team_id = NULL, team_visibility = 'public' WHERE team_id = ?", [teamId]);
    await execute("UPDATE contests SET team_id = NULL, team_visibility = 'public' WHERE team_id = ?", [teamId]);
    // 删除团队
    await execute("DELETE FROM teams WHERE id = ?", [teamId]);
    res.json({ ok: true });
  }),
);

// ============ 成员管理 ============

// 成员列表
teamsRouter.get(
  "/:id/members",
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = (req as any).user?.id ?? null;
    const userRole = (req as any).user?.role ?? null;
    const can = await canAccessTeam(teamId, userId, userRole);
    if (!can) {
      res.status(403).json({ ok: false, error: "无权访问此团队" });
      return;
    }
    const rows = await query<TeamMemberWithUserRow>(
      `SELECT m.*, u.username, u.avatar, u.rating
       FROM team_members m INNER JOIN users u ON m.user_id = u.id
       WHERE m.team_id = ? AND m.status = 'active'
       ORDER BY FIELD(m.role, 'owner', 'admin', 'member'), m.joined_at`,
      [teamId],
    );
    const members = rows.map((r) => ({
      userId: r.user_id,
      username: r.username,
      avatar: r.avatar,
      rating: r.rating,
      role: r.role,
      joinedAt: r.joined_at,
    }));
    res.json({ ok: true, items: members });
  }),
);

// 加入团队（public 直接加入，private 创建 request 申请）
teamsRouter.post(
  "/:id/join",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = getUserId(req)!;
    const teams = await query<{ visibility: string }>("SELECT visibility FROM teams WHERE id = ?", [teamId]);
    if (teams.length === 0) {
      res.status(404).json({ ok: false, error: "团队不存在" });
      return;
    }
    const vis = teams[0].visibility;
    const existing = await getMemberRecord(teamId, userId);
    if (existing?.status === "active") {
      res.status(400).json({ ok: false, error: "已是团队成员" });
      return;
    }
    const now = Date.now();
    if (vis === "public") {
      // 直接加入
      if (existing) {
        await execute(
          "UPDATE team_members SET status = 'active', role = 'member', joined_at = ? WHERE team_id = ? AND user_id = ?",
          [now, teamId, userId],
        );
      } else {
        await execute(
          "INSERT INTO team_members (team_id, user_id, role, joined_at, status) VALUES (?, ?, 'member', ?, 'active')",
          [teamId, userId, now],
        );
      }
      await refreshMemberCount(teamId);
      res.json({ ok: true, status: "active" });
    } else if (vis === "private") {
      // 创建申请
      if (existing?.status === "requested") {
        res.status(400).json({ ok: false, error: "已申请，等待审批" });
        return;
      }
      if (existing) {
        await execute(
          "UPDATE team_members SET status = 'requested', joined_at = ? WHERE team_id = ? AND user_id = ?",
          [now, teamId, userId],
        );
      } else {
        await execute(
          "INSERT INTO team_members (team_id, user_id, role, joined_at, status) VALUES (?, ?, 'member', ?, 'requested')",
          [teamId, userId, now],
        );
      }
      res.json({ ok: true, status: "requested" });
    } else {
      // hidden 团队不可主动加入
      res.status(403).json({ ok: false, error: "此团队不开放加入" });
    }
  }),
);

// 退出团队（owner 不能退出，需先转让）
teamsRouter.post(
  "/:id/leave",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = getUserId(req)!;
    const m = await getMemberRecord(teamId, userId);
    if (!m || m.status !== "active") {
      res.status(400).json({ ok: false, error: "非团队成员" });
      return;
    }
    if (m.role === "owner") {
      res.status(400).json({ ok: false, error: "拥有者不能直接退出，请先转让或删除团队" });
      return;
    }
    await execute(
      "UPDATE team_members SET status = 'left' WHERE team_id = ? AND user_id = ?",
      [teamId, userId],
    );
    await refreshMemberCount(teamId);
    res.json({ ok: true });
  }),
);

// 邀请用户（owner/admin 邀请）
teamsRouter.post(
  "/:id/invite",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = getUserId(req)!;
    const isManager = await isTeamManager(teamId, userId);
    if (!isManager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const { username } = req.body || {};
    if (!username) {
      res.status(400).json({ ok: false, error: "请输入用户名" });
      return;
    }
    const users = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [username]);
    if (users.length === 0) {
      res.status(404).json({ ok: false, error: "用户不存在" });
      return;
    }
    const targetId = users[0].id;
    const existing = await getMemberRecord(teamId, targetId);
    if (existing?.status === "active") {
      res.status(400).json({ ok: false, error: "该用户已是成员" });
      return;
    }
    const now = Date.now();
    if (existing) {
      await execute(
        "UPDATE team_members SET status = 'invited', joined_at = ? WHERE team_id = ? AND user_id = ?",
        [now, teamId, targetId],
      );
    } else {
      await execute(
        "INSERT INTO team_members (team_id, user_id, role, joined_at, status) VALUES (?, ?, 'member', ?, 'invited')",
        [teamId, targetId, now],
      );
    }
    res.json({ ok: true });
  }),
);

// 接受邀请
teamsRouter.post(
  "/:id/accept-invite",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = getUserId(req)!;
    const m = await getMemberRecord(teamId, userId);
    if (!m || m.status !== "invited") {
      res.status(400).json({ ok: false, error: "无有效邀请" });
      return;
    }
    await execute(
      "UPDATE team_members SET status = 'active', joined_at = ? WHERE team_id = ? AND user_id = ?",
      [Date.now(), teamId, userId],
    );
    await refreshMemberCount(teamId);
    res.json({ ok: true });
  }),
);

// 审批加入申请（owner/admin）
teamsRouter.post(
  "/:id/approve/:userId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const targetUserId = req.params.userId;
    const userId = getUserId(req)!;
    const isManager = await isTeamManager(teamId, userId);
    if (!isManager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const m = await getMemberRecord(teamId, targetUserId);
    if (!m || m.status !== "requested") {
      res.status(400).json({ ok: false, error: "无待审批申请" });
      return;
    }
    await execute(
      "UPDATE team_members SET status = 'active', joined_at = ? WHERE team_id = ? AND user_id = ?",
      [Date.now(), teamId, targetUserId],
    );
    await refreshMemberCount(teamId);
    res.json({ ok: true });
  }),
);

// 拒绝申请 / 踢出成员（owner/admin）
teamsRouter.post(
  "/:id/reject/:userId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const targetUserId = req.params.userId;
    const userId = getUserId(req)!;
    const isManager = await isTeamManager(teamId, userId);
    if (!isManager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const m = await getMemberRecord(teamId, targetUserId);
    if (!m) {
      res.status(400).json({ ok: false, error: "无记录" });
      return;
    }
    if (m.role === "owner") {
      res.status(400).json({ ok: false, error: "不能踢出拥有者" });
      return;
    }
    // requested → kicked（拒绝申请）；active → kicked（踢出）
    await execute(
      "UPDATE team_members SET status = 'kicked' WHERE team_id = ? AND user_id = ?",
      [teamId, targetUserId],
    );
    await refreshMemberCount(teamId);
    res.json({ ok: true });
  }),
);

// 修改成员角色（owner/admin → admin/member；仅 owner 可提升 admin）
teamsRouter.put(
  "/:id/members/:userId/role",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const targetUserId = req.params.userId;
    const userId = getUserId(req)!;
    const { role } = req.body || {};
    if (role !== "admin" && role !== "member") {
      res.status(400).json({ ok: false, error: "角色只能是 admin 或 member" });
      return;
    }
    const m = await getMemberRecord(teamId, userId);
    if (!m || m.status !== "active") {
      res.status(403).json({ ok: false, error: "非团队成员" });
      return;
    }
    // 仅 owner 可改他人角色；admin 可降级 member 但不能改 admin
    const target = await getMemberRecord(teamId, targetUserId);
    if (!target || target.status !== "active") {
      res.status(400).json({ ok: false, error: "目标用户非成员" });
      return;
    }
    if (target.role === "owner") {
      res.status(400).json({ ok: false, error: "不能修改拥有者角色" });
      return;
    }
    if (m.role === "admin" && target.role === "admin") {
      res.status(403).json({ ok: false, error: "管理员不能修改其他管理员" });
      return;
    }
    await execute(
      "UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?",
      [role, teamId, targetUserId],
    );
    res.json({ ok: true });
  }),
);

// 转让拥有者（仅 owner）
teamsRouter.post(
  "/:id/transfer/:userId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const targetUserId = req.params.userId;
    const userId = getUserId(req)!;
    const isOwner = await isTeamOwner(teamId, userId);
    if (!isOwner) {
      res.status(403).json({ ok: false, error: "仅拥有者可转让" });
      return;
    }
    const target = await getMemberRecord(teamId, targetUserId);
    if (!target || target.status !== "active") {
      res.status(400).json({ ok: false, error: "目标用户非成员" });
      return;
    }
    const now = Date.now();
    // 旧 owner 降为 admin
    await execute(
      "UPDATE team_members SET role = 'admin' WHERE team_id = ? AND user_id = ?",
      [teamId, userId],
    );
    // 新 owner
    await execute(
      "UPDATE team_members SET role = 'owner' WHERE team_id = ? AND user_id = ?",
      [teamId, targetUserId],
    );
    await execute("UPDATE teams SET owner_id = ?, updated_at = ? WHERE id = ?", [targetUserId, now, teamId]);
    res.json({ ok: true });
  }),
);

// ============ 我的团队 ============
teamsRouter.get(
  "/my/teams",
  requireAuth,
  wrap(async (req, res) => {
    const userId = getUserId(req)!;
    const rows = await query<TeamRow>(
      `SELECT t.* FROM teams t INNER JOIN team_members m ON t.id = m.team_id
       WHERE m.user_id = ? AND m.status = 'active' ORDER BY m.joined_at DESC`,
      [userId],
    );
    const teams = rows.map(mapTeamRow);
    for (const t of teams) {
      const m = await getMemberRecord(t.id, userId);
      t.myRole = m?.role ?? null;
      t.myStatus = m?.status ?? null;
    }
    res.json({ ok: true, items: teams });
  }),
);

// 待审批申请列表（owner/admin）
teamsRouter.get(
  "/:id/requests",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = getUserId(req)!;
    const isManager = await isTeamManager(teamId, userId);
    if (!isManager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const rows = await query<TeamMemberBasicRow>(
      `SELECT m.*, u.username, u.avatar FROM team_members m
       INNER JOIN users u ON m.user_id = u.id
       WHERE m.team_id = ? AND m.status IN ('requested', 'invited') ORDER BY m.joined_at DESC`,
      [teamId],
    );
    const items = rows.map((r) => ({
      userId: r.user_id,
      username: r.username,
      avatar: r.avatar,
      role: r.role,
      status: r.status,
      joinedAt: r.joined_at,
    }));
    res.json({ ok: true, items });
  }),
);

// ============ 团队资源聚合 ============

// 团队资源列表（题目/讨论/题解/比赛汇总）
teamsRouter.get(
  "/:id/resources",
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = (req as any).user?.id ?? null;
    const userRole = (req as any).user?.role ?? null;
    const can = await canAccessTeam(teamId, userId, userRole);
    if (!can) {
      res.status(403).json({ ok: false, error: "无权访问此团队" });
      return;
    }

    // 题目
    const problems = await query<{ id: number; title: string; difficulty: string; team_visibility: string }>(
      "SELECT id, title, difficulty, team_visibility FROM problems WHERE team_id = ? ORDER BY id",
      [teamId],
    );
    // 比赛
    const contests = await query<{ id: number; title: string; status: string; start_time: number; team_visibility: string }>(
      "SELECT id, title, status, start_time, team_visibility FROM contests WHERE team_id = ? ORDER BY start_time DESC",
      [teamId],
    );
    // 题解
    const solutions = await query<{ id: string; problem_id: number; title: string; author_id: string; team_visibility: string }>(
      "SELECT id, problem_id, title, author_id, team_visibility FROM solutions WHERE team_id = ? ORDER BY created_at DESC LIMIT 50",
      [teamId],
    );
    // 讨论
    const discussions = await query<{ id: string; problem_id: number; content: string; user_id: string; team_visibility: string }>(
      "SELECT id, problem_id, LEFT(content, 100) AS content, user_id, team_visibility FROM discussions WHERE team_id = ? ORDER BY created_at DESC LIMIT 50",
      [teamId],
    );

    res.json({
      ok: true,
      problems: problems.map((p) => ({ ...p, teamVisibility: p.team_visibility })),
      contests: contests.map((c) => ({ ...c, teamVisibility: c.team_visibility, startTime: c.start_time })),
      solutions: solutions.map((s) => ({ ...s, teamVisibility: s.team_visibility, authorId: s.author_id })),
      discussions: discussions.map((d) => ({ ...d, teamVisibility: d.team_visibility, userId: d.user_id })),
    });
  }),
);

// ============ 团队题目管理 ============
// 团队管理员可以：
//   1. 将已有题目划归团队（设置 team_id）
//   2. 将题目从团队移除（清除 team_id）
//   3. 修改题目的团队可见性（public / team_only）
// 注意：只有系统管理员/出题人创建的题目才能被划归团队

// 列出团队所有题目（含可见性、难度等信息）
teamsRouter.get(
  "/:id/problems",
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = (req as any).user?.id ?? null;
    const userRole = (req as any).user?.role ?? null;
    const can = await canAccessTeam(teamId, userId, userRole);
    if (!can) {
      res.status(403).json({ ok: false, error: "无权访问此团队" });
      return;
    }
    const rows = await query<
      { id: number; title: string; title_en: string; difficulty: string; team_visibility: string; is_hidden: number }
    >(
      "SELECT id, title, title_en, difficulty, team_visibility, is_hidden FROM problems WHERE team_id = ? ORDER BY id ASC",
      [teamId],
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        title: r.title,
        titleEn: r.title_en,
        difficulty: r.difficulty,
        teamVisibility: r.team_visibility,
        isHidden: Number(r.is_hidden) === 1,
      })),
    );
  }),
);

// 将已有题目划归团队（设置 team_id）
// 仅团队管理员可操作；题目必须存在且当前不属于其他团队
teamsRouter.post(
  "/:id/problems/:problemId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const problemId = parseInt(req.params.problemId);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    // 检查题目是否存在
    const probRows = await query<{ id: number; team_id: number | null }>(
      "SELECT id, team_id FROM problems WHERE id = ?",
      [problemId],
    );
    if (probRows.length === 0) {
      res.status(404).json({ ok: false, error: "题目不存在" });
      return;
    }
    // 检查题目是否已属于其他团队
    if (probRows[0].team_id != null && probRows[0].team_id !== teamId) {
      res.status(400).json({ ok: false, error: "该题目已属于其他团队" });
      return;
    }
    const visibility = req.body?.teamVisibility === "team_only" ? "team_only" : "public";
    await execute(
      "UPDATE problems SET team_id = ?, team_visibility = ? WHERE id = ?",
      [teamId, visibility, problemId],
    );
    res.json({ ok: true });
  }),
);

// 将题目从团队移除（清除 team_id）
teamsRouter.delete(
  "/:id/problems/:problemId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const problemId = parseInt(req.params.problemId);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    await execute(
      "UPDATE problems SET team_id = NULL, team_visibility = 'public' WHERE id = ? AND team_id = ?",
      [problemId, teamId],
    );
    res.json({ ok: true });
  }),
);

// 修改团队题目的可见性
teamsRouter.put(
  "/:id/problems/:problemId/visibility",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const problemId = parseInt(req.params.problemId);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const visibility = req.body?.teamVisibility === "team_only" ? "team_only" : "public";
    await execute(
      "UPDATE problems SET team_visibility = ? WHERE id = ? AND team_id = ?",
      [visibility, problemId, teamId],
    );
    res.json({ ok: true });
  }),
);

// ============ 团队题单管理 ============
// 题单是团队管理员创建的题目集合，用于组织练习

// 列出团队所有题单
teamsRouter.get(
  "/:id/lists",
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = (req as any).user?.id ?? null;
    const userRole = (req as any).user?.role ?? null;
    const can = await canAccessTeam(teamId, userId, userRole);
    if (!can) {
      res.status(403).json({ ok: false, error: "无权访问此团队" });
      return;
    }
    const rows = await query<
      {
        id: number; name: string; description: string | null; creator_id: string;
        is_hidden: number; sort_order: number; created_at: number; updated_at: number;
        item_count: number; creator_username: string;
      }
    >(
      `SELECT tpl.*, u.username AS creator_username,
        (SELECT COUNT(*) FROM team_problem_list_items ti WHERE ti.list_id = tpl.id) AS item_count
       FROM team_problem_lists tpl
       LEFT JOIN users u ON u.id = tpl.creator_id
       WHERE tpl.team_id = ?
       ORDER BY tpl.sort_order ASC, tpl.created_at DESC`,
      [teamId],
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        creatorId: r.creator_id,
        creatorUsername: r.creator_username,
        isHidden: Number(r.is_hidden) === 1,
        sortOrder: r.sort_order,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        itemCount: Number(r.item_count),
      })),
    );
  }),
);

// 创建题单
teamsRouter.post(
  "/:id/lists",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const name = String(req.body?.name ?? "").trim();
    if (!name) {
      res.status(400).json({ ok: false, error: "题单名称不能为空" });
      return;
    }
    const description = req.body?.description ? String(req.body.description) : null;
    const isHidden = req.body?.isHidden ? 1 : 0;
    const now = Date.now();
    const result = await execute(
      "INSERT INTO team_problem_lists (team_id, name, description, creator_id, is_hidden, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
      [teamId, name.slice(0, 128), description, userId, isHidden, now, now],
    );
    res.status(201).json({ ok: true, id: result.insertId });
  }),
);

// 更新题单
teamsRouter.put(
  "/:id/lists/:listId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const listId = parseInt(req.params.listId);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    const name = req.body?.name ? String(req.body.name).trim().slice(0, 128) : undefined;
    const description = req.body?.description !== undefined ? String(req.body.description) || null : undefined;
    const isHidden = req.body?.isHidden !== undefined ? (req.body.isHidden ? 1 : 0) : undefined;
    const sortOrder = req.body?.sortOrder !== undefined ? Number(req.body.sortOrder) : undefined;
    const now = Date.now();

    const sets: string[] = [];
    const params: unknown[] = [];
    if (name !== undefined) { sets.push("name = ?"); params.push(name); }
    if (description !== undefined) { sets.push("description = ?"); params.push(description); }
    if (isHidden !== undefined) { sets.push("is_hidden = ?"); params.push(isHidden); }
    if (sortOrder !== undefined) { sets.push("sort_order = ?"); params.push(sortOrder); }
    sets.push("updated_at = ?"); params.push(now);
    params.push(listId, teamId);

    await execute(
      `UPDATE team_problem_lists SET ${sets.join(", ")} WHERE id = ? AND team_id = ?`,
      params,
    );
    res.json({ ok: true });
  }),
);

// 删除题单
teamsRouter.delete(
  "/:id/lists/:listId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const listId = parseInt(req.params.listId);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    // 先删关联题目，再删题单
    await execute("DELETE FROM team_problem_list_items WHERE list_id = ?", [listId]);
    await execute("DELETE FROM team_problem_lists WHERE id = ? AND team_id = ?", [listId, teamId]);
    res.json({ ok: true });
  }),
);

// 查看题单详情（含题目列表）
teamsRouter.get(
  "/:id/lists/:listId",
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const listId = parseInt(req.params.listId);
    const userId = (req as any).user?.id ?? null;
    const userRole = (req as any).user?.role ?? null;
    const can = await canAccessTeam(teamId, userId, userRole);
    if (!can) {
      res.status(403).json({ ok: false, error: "无权访问此团队" });
      return;
    }
    const listRows = await query<{ id: number; name: string; description: string | null; creator_id: string; is_hidden: number; created_at: number; updated_at: number }>(
      "SELECT id, name, description, creator_id, is_hidden, created_at, updated_at FROM team_problem_lists WHERE id = ? AND team_id = ?",
      [listId, teamId],
    );
    if (listRows.length === 0) {
      res.status(404).json({ ok: false, error: "题单不存在" });
      return;
    }
    const items = await query<{ problem_id: number; sort_order: number; added_at: number; title: string; title_en: string; difficulty: string; is_hidden: number; acceptance: number }>(
      `SELECT ti.problem_id, ti.sort_order, ti.added_at, p.title, p.title_en, p.difficulty, p.is_hidden, p.acceptance
       FROM team_problem_list_items ti
       JOIN problems p ON p.id = ti.problem_id
       WHERE ti.list_id = ?
       ORDER BY ti.sort_order ASC, ti.added_at ASC`,
      [listId],
    );
    res.json({
      id: listRows[0].id,
      name: listRows[0].name,
      description: listRows[0].description,
      creatorId: listRows[0].creator_id,
      isHidden: Number(listRows[0].is_hidden) === 1,
      createdAt: listRows[0].created_at,
      updatedAt: listRows[0].updated_at,
      problems: items.map((it) => ({
        problemId: it.problem_id,
        sortOrder: it.sort_order,
        addedAt: it.added_at,
        title: it.title,
        titleEn: it.title_en,
        difficulty: it.difficulty,
        isHidden: Number(it.is_hidden) === 1,
        acceptance: Number(it.acceptance),
      })),
    });
  }),
);

// 向题单添加题目
teamsRouter.post(
  "/:id/lists/:listId/problems/:problemId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const listId = parseInt(req.params.listId);
    const problemId = parseInt(req.params.problemId);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    // 检查题单属于该团队
    const listRows = await query<{ id: number }>("SELECT id FROM team_problem_lists WHERE id = ? AND team_id = ?", [listId, teamId]);
    if (listRows.length === 0) {
      res.status(404).json({ ok: false, error: "题单不存在" });
      return;
    }
    // 检查题目存在
    const probRows = await query<{ id: number }>("SELECT id FROM problems WHERE id = ?", [problemId]);
    if (probRows.length === 0) {
      res.status(404).json({ ok: false, error: "题目不存在" });
      return;
    }
    const sortOrder = req.body?.sortOrder !== undefined ? Number(req.body.sortOrder) : 0;
    const now = Date.now();
    await execute(
      "INSERT IGNORE INTO team_problem_list_items (list_id, problem_id, sort_order, added_at, added_by) VALUES (?, ?, ?, ?, ?)",
      [listId, problemId, sortOrder, now, userId],
    );
    // 更新题单的 updated_at
    await execute("UPDATE team_problem_lists SET updated_at = ? WHERE id = ?", [now, listId]);
    res.json({ ok: true });
  }),
);

// 从题单移除题目
teamsRouter.delete(
  "/:id/lists/:listId/problems/:problemId",
  requireAuth,
  wrap(async (req, res) => {
    const teamId = parseInt(req.params.id);
    const listId = parseInt(req.params.listId);
    const problemId = parseInt(req.params.problemId);
    const userId = (req as any).user.id;
    const manager = await isTeamManager(teamId, userId);
    if (!manager) {
      res.status(403).json({ ok: false, error: "需要团队管理员权限" });
      return;
    }
    await execute(
      "DELETE FROM team_problem_list_items WHERE list_id = ? AND problem_id = ?",
      [listId, problemId],
    );
    await execute("UPDATE team_problem_lists SET updated_at = ? WHERE id = ?", [Date.now(), listId]);
    res.json({ ok: true });
  }),
);
