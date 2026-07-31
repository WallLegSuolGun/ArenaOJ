/**
 * 比赛防作弊路由
 *
 * 路由前缀：/api/anticheat
 *
 * 提供接口：
 *   1. POST /focus-event   前端上报窗口失焦/获焦事件
 *   2. GET  /contests/:id/alerts  查询某场比赛的作弊警报（管理员/团队管理员）
 *   3. GET  /contests/:id/my-focus-events  查询当前用户在某场比赛的失焦事件
 *   4. POST /alerts/:id/review  管理员审核警报（confirmed/dismissed）
 *   5. GET  /alerts  全局警报列表（管理员）
 */
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { query, execute } from "../db.js";
import { requireAuth, getUserId } from "../middleware/auth.js";
import { recordFocusEvent } from "../services/anticheat.js";
import { parsePaging, paginate, type PaginatedResult } from "../lib/pagination.js";

export const anticheatRouter = Router();

// ============ async 包装器 ============
type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
function wrap(fn: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error("[anticheat error]", err);
      res.status(500).json({ ok: false, error: err?.message ?? "Internal error" });
    });
  };
}

// ============ 类型定义 ============
interface CheatingLogRow {
  id: number;
  contest_id: number;
  user_id: string;
  type: "same_ip" | "multi_device" | "code_similarity" | "focus_loss" | "abnormal_pattern" | "ai_detected";
  severity: "info" | "warning" | "serious" | "critical";
  message: string;
  evidence: string | null;
  submission_id: string | null;
  status: "pending" | "reviewing" | "confirmed" | "dismissed";
  reviewer_id: string | null;
  review_note: string | null;
  reviewed_at: number | null;
  created_at: number;
}

interface CheatingAlert {
  id: number;
  contestId: number;
  userId: string;
  username?: string;
  type: CheatingLogRow["type"];
  severity: CheatingLogRow["severity"];
  message: string;
  evidence: any;
  submissionId: string | null;
  status: CheatingLogRow["status"];
  reviewerId: string | null;
  reviewNote: string | null;
  reviewedAt: number | null;
  createdAt: number;
}

function mapAlertRow(row: CheatingLogRow & { username?: string }): CheatingAlert {
  let evidence: any = null;
  try {
    evidence = row.evidence ? JSON.parse(row.evidence) : null;
  } catch {
    evidence = row.evidence;
  }
  return {
    id: Number(row.id),
    contestId: Number(row.contest_id),
    userId: String(row.user_id),
    username: row.username,
    type: row.type,
    severity: row.severity,
    message: String(row.message),
    evidence,
    submissionId: row.submission_id,
    status: row.status,
    reviewerId: row.reviewer_id,
    reviewNote: row.review_note,
    reviewedAt: row.reviewed_at ? Number(row.reviewed_at) : null,
    createdAt: Number(row.created_at),
  };
}

// ============ 1. 上报失焦/获焦事件 ============
// POST /api/anticheat/focus-event
// body: { contestId, eventType: 'blur'|'focus', durationMs?, problemId? }
anticheatRouter.post(
  "/focus-event",
  requireAuth,
  wrap(async (req, res) => {
    const userId = getUserId(req)!;
    const { contestId, eventType, durationMs, problemId } = req.body || {};
    if (!contestId || !Number.isFinite(Number(contestId))) {
      res.status(400).json({ ok: false, error: "缺少 contestId" });
      return;
    }
    if (eventType !== "blur" && eventType !== "focus") {
      res.status(400).json({ ok: false, error: "eventType 必须是 blur 或 focus" });
      return;
    }
    // 校验用户已报名此比赛（防止恶意上报）
    const reg = await query<{ user_id: string }>(
      "SELECT user_id FROM contest_registrations WHERE user_id = ? AND contest_id = ?",
      [userId, Number(contestId)],
    );
    if (reg.length === 0) {
      res.status(403).json({ ok: false, error: "未报名此比赛" });
      return;
    }
    // 管理员可关闭某场比赛的防作弊：关闭后不再记录失焦事件
    const contestRows = await query<{ anticheat_enabled: number }>(
      "SELECT anticheat_enabled FROM contests WHERE id = ?",
      [Number(contestId)],
    );
    if (contestRows.length > 0 && Number(contestRows[0].anticheat_enabled ?? 1) === 0) {
      // 静默成功：前端不需要知道开关状态，避免泄漏配置
      res.json({ ok: true });
      return;
    }
    await recordFocusEvent({
      contestId: Number(contestId),
      userId,
      eventType,
      durationMs: durationMs != null ? Number(durationMs) : null,
      problemId: problemId != null ? Number(problemId) : null,
    });
    res.json({ ok: true });
  }),
);

// ============ 2. 查询某场比赛的作弊警报 ============
// GET /api/anticheat/contests/:id/alerts?status=&type=&severity=
// 仅管理员或团队管理员可查
anticheatRouter.get(
  "/contests/:id/alerts",
  requireAuth,
  wrap(async (req, res) => {
    const contestId = Number(req.params.id);
    const userId = getUserId(req)!;
    const role = (req as any).user?.role as string | undefined;
    const isPaged = req.query.page !== undefined;

    // 权限检查：仅管理员或团队管理员可查
    const contestRows = await query<{ team_id: number | null }>(
      "SELECT team_id FROM contests WHERE id = ?",
      [contestId],
    );
    if (contestRows.length === 0) {
      res.status(404).json({ ok: false, error: "比赛不存在" });
      return;
    }
    const teamId = contestRows[0].team_id;
    let canView = role === "admin" || role === "problem_setter";
    if (!canView && teamId != null) {
      // 团队管理员可查
      const memberRows = await query<{ role: string; status: string }>(
        "SELECT role, status FROM team_members WHERE team_id = ? AND user_id = ?",
        [teamId, userId],
      );
      if (memberRows[0]?.status === "active" && (memberRows[0].role === "owner" || memberRows[0].role === "admin")) {
        canView = true;
      }
    }
    if (!canView) {
      res.status(403).json({ ok: false, error: "无权查看比赛警报" });
      return;
    }

    let sql = `SELECT l.*, u.username FROM contest_cheating_logs l
               LEFT JOIN users u ON l.user_id = u.id
               WHERE l.contest_id = ?`;
    const params: unknown[] = [contestId];
    if (req.query.status) {
      sql += " AND l.status = ?";
      params.push(String(req.query.status));
    }
    if (req.query.type) {
      sql += " AND l.type = ?";
      params.push(String(req.query.type));
    }
    if (req.query.severity) {
      sql += " AND l.severity = ?";
      params.push(String(req.query.severity));
    }
    sql += " ORDER BY l.created_at DESC";
    const rows = await query<CheatingLogRow & { username: string }>(sql, params);
    const alerts = rows.map(mapAlertRow);

    if (!isPaged) {
      res.json({ ok: true, items: alerts });
      return;
    }
    const p = parsePaging(req, 50);
    res.json({ ok: true, ...(paginate(alerts, p) as PaginatedResult<CheatingAlert>) });
  }),
);

// ============ 3. 查询当前用户在某场比赛的失焦事件 ============
// GET /api/anticheat/contests/:id/my-focus-events
// 仅本人可查
anticheatRouter.get(
  "/contests/:id/my-focus-events",
  requireAuth,
  wrap(async (req, res) => {
    const contestId = Number(req.params.id);
    const userId = getUserId(req)!;
    const rows = await query<{
      id: number;
      event_type: string;
      duration_ms: number | null;
      problem_id: number | null;
      created_at: number;
    }>(
      `SELECT id, event_type, duration_ms, problem_id, created_at
       FROM contest_focus_events
       WHERE contest_id = ? AND user_id = ?
       ORDER BY created_at ASC`,
      [contestId, userId],
    );
    const items = rows.map((r) => ({
      id: Number(r.id),
      eventType: r.event_type as "blur" | "focus",
      durationMs: r.duration_ms != null ? Number(r.duration_ms) : null,
      problemId: r.problem_id != null ? Number(r.problem_id) : null,
      createdAt: Number(r.created_at),
    }));
    // 统计摘要
    const stats = await query<{ cnt: number; total_ms: number }>(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(duration_ms), 0) AS total_ms
       FROM contest_focus_events
       WHERE contest_id = ? AND user_id = ? AND event_type = 'blur'`,
      [contestId, userId],
    );
    res.json({
      ok: true,
      items,
      summary: {
        blurCount: Number(stats[0]?.cnt ?? 0),
        totalBlurMs: Number(stats[0]?.total_ms ?? 0),
      },
    });
  }),
);

// ============ 4. 审核警报 ============
// POST /api/anticheat/alerts/:id/review
// body: { status: 'confirmed'|'dismissed', note? }
// 仅管理员
anticheatRouter.post(
  "/alerts/:id/review",
  requireAuth,
  wrap(async (req, res) => {
    const role = (req as any).user?.role as string | undefined;
    if (role !== "admin" && role !== "problem_setter") {
      res.status(403).json({ ok: false, error: "仅管理员可审核警报" });
      return;
    }
    const userId = getUserId(req)!;
    const alertId = Number(req.params.id);
    const { status, note } = req.body || {};
    if (status !== "confirmed" && status !== "dismissed" && status !== "reviewing") {
      res.status(400).json({ ok: false, error: "status 必须是 confirmed/dismissed/reviewing" });
      return;
    }
    const result = await execute(
      `UPDATE contest_cheating_logs
       SET status = ?, reviewer_id = ?, review_note = ?, reviewed_at = ?
       WHERE id = ?`,
      [status, userId, note ? String(note).slice(0, 512) : null, Date.now(), alertId],
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ ok: false, error: "警报不存在" });
      return;
    }
    res.json({ ok: true });
  }),
);

// ============ 5. 全局警报列表 ============
// GET /api/anticheat/alerts?status=&type=&severity=&contestId=
// 仅管理员
anticheatRouter.get(
  "/alerts",
  requireAuth,
  wrap(async (req, res) => {
    const role = (req as any).user?.role as string | undefined;
    if (role !== "admin" && role !== "problem_setter") {
      res.status(403).json({ ok: false, error: "仅管理员可查看全部警报" });
      return;
    }
    const isPaged = req.query.page !== undefined;
    let sql = `SELECT l.*, u.username, c.title AS contest_title
               FROM contest_cheating_logs l
               LEFT JOIN users u ON l.user_id = u.id
               LEFT JOIN contests c ON l.contest_id = c.id
               WHERE 1=1`;
    const params: unknown[] = [];
    if (req.query.status) {
      sql += " AND l.status = ?";
      params.push(String(req.query.status));
    }
    if (req.query.type) {
      sql += " AND l.type = ?";
      params.push(String(req.query.type));
    }
    if (req.query.severity) {
      sql += " AND l.severity = ?";
      params.push(String(req.query.severity));
    }
    if (req.query.contestId) {
      sql += " AND l.contest_id = ?";
      params.push(Number(req.query.contestId));
    }
    sql += " ORDER BY l.created_at DESC";
    if (!isPaged) {
      // 默认限制最近 200 条
      sql += " LIMIT 200";
    }
    const rows = await query<CheatingLogRow & { username: string; contest_title: string }>(sql, params);
    const alerts = rows.map((r) => ({
      ...mapAlertRow(r),
      contestTitle: r.contest_title,
    }));

    if (!isPaged) {
      res.json({ ok: true, items: alerts });
      return;
    }
    const p = parsePaging(req, 50);
    res.json({ ok: true, ...(paginate(alerts, p) as PaginatedResult<typeof alerts[number]>) });
  }),
);

// ============ 6. 防作弊统计概览 ============
// GET /api/anticheat/stats?contestId=
// 仅管理员
anticheatRouter.get(
  "/stats",
  requireAuth,
  wrap(async (req, res) => {
    const role = (req as any).user?.role as string | undefined;
    if (role !== "admin" && role !== "problem_setter") {
      res.status(403).json({ ok: false, error: "仅管理员可查看统计" });
      return;
    }
    const contestId = req.query.contestId ? Number(req.query.contestId) : null;
    const whereClause = contestId ? "WHERE contest_id = ?" : "";
    const params = contestId ? [contestId] : [];

    // 按状态统计
    const byStatus = await query<{ status: string; cnt: number }>(
      `SELECT status, COUNT(*) AS cnt FROM contest_cheating_logs ${whereClause} GROUP BY status`,
      params,
    );
    // 按类型统计
    const byType = await query<{ type: string; cnt: number }>(
      `SELECT type, COUNT(*) AS cnt FROM contest_cheating_logs ${whereClause} GROUP BY type`,
      params,
    );
    // 按严重程度统计
    const bySeverity = await query<{ severity: string; cnt: number }>(
      `SELECT severity, COUNT(*) AS cnt FROM contest_cheating_logs ${whereClause} GROUP BY severity`,
      params,
    );
    // 总数
    const total = await query<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM contest_cheating_logs ${whereClause}`,
      params,
    );

    res.json({
      ok: true,
      total: Number(total[0]?.cnt ?? 0),
      byStatus: byStatus.reduce((acc, r) => ({ ...acc, [r.status]: Number(r.cnt) }), {} as Record<string, number>),
      byType: byType.reduce((acc, r) => ({ ...acc, [r.type]: Number(r.cnt) }), {} as Record<string, number>),
      bySeverity: bySeverity.reduce((acc, r) => ({ ...acc, [r.severity]: Number(r.cnt) }), {} as Record<string, number>),
    });
  }),
);
