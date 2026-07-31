import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { query, execute } from "../db.js";
import { requireAuth } from "../middleware/auth.js";

export const announcementsRouter = Router();

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
function wrap(fn: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error("[announcements error]", err);
      res.status(500).json({ ok: false, error: err?.message ?? "Internal error" });
    });
  };
}

export interface Announcement {
  id: number;
  title: string;
  content: string;
  severity: "info" | "warning" | "important";
  isActive: boolean;
  createdAt: number;
  readAt?: number | null; // 用户已读时间（可选）
  targetUserId?: string | null; // NULL=全站通知，非 NULL=定向通知
}

// ============ 用户端：查询待查看的提醒 ============
// GET /api/announcements/pending
// 返回当前用户未读的、is_active=1 的提醒列表（按创建时间倒序）
// 包括：
//   1) 全站通知（target_user_id IS NULL）
//   2) 定向通知（target_user_id = 当前用户 ID）
// 前端在登录后调用此接口，如果有数据则弹窗显示
announcementsRouter.get("/pending", requireAuth, wrap(async (req, res) => {
  const userId = (req as any).user?.id as string;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const rows = await query<Announcement & { read_at: number | null; target_user_id: string | null }>(
    `SELECT a.id, a.title, a.content, a.severity, a.is_active AS isActive, a.created_at AS createdAt,
            a.target_user_id, ar.read_at AS readAt
     FROM announcements a
     LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.user_id = ?
     WHERE a.is_active = 1
       AND ar.read_at IS NULL
       AND (a.target_user_id IS NULL OR a.target_user_id = ?)
     ORDER BY a.created_at DESC
     LIMIT 10`,
    [userId, userId],
  );
  const list: Announcement[] = rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title),
    content: String(r.content),
    severity: r.severity as Announcement["severity"],
    isActive: Boolean(r.isActive),
    createdAt: Number(r.createdAt),
    readAt: r.read_at ? Number(r.read_at) : null,
    targetUserId: r.target_user_id ?? null,
  }));
  res.json({ ok: true, announcements: list });
}));

// ============ 用户端：标记提醒为已读 ============
// POST /api/announcements/:id/read
// 标记后该提醒不再对当前用户弹窗
announcementsRouter.post("/:id/read", requireAuth, wrap(async (req, res) => {
  const userId = (req as any).user?.id as string;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const announcementId = Number(req.params.id);
  if (!Number.isFinite(announcementId)) {
    res.status(400).json({ ok: false, error: "无效的提醒 ID" });
    return;
  }
  // INSERT IGNORE 防止重复标记
  await execute(
    `INSERT IGNORE INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)`,
    [announcementId, userId, Date.now()],
  );
  res.json({ ok: true });
}));
