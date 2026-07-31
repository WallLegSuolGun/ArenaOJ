import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { query, execute } from "../db.js";
import { requireAuth, getUserId } from "../middleware/auth.js";

export const filesRouter = Router();

// ============ 常量 ============
// 默认存储配额：10MB（与迁移 005 中 storage_quota 列的 DEFAULT 10485760 保持一致）
const DEFAULT_QUOTA_BYTES = 10 * 1024 * 1024;

// ============ 类型定义 ============
interface UserFileRow {
  id: string;
  user_id: string;
  name: string;
  language: string;
  content: string;
  size: number;
  problem_id: number | null;
  created_at: number;
  updated_at: number;
}

interface UserFile {
  id: string;
  userId: string;
  name: string;
  language: string;
  content: string;
  size: number;
  problemId: number | null;
  createdAt: number;
  updatedAt: number;
}

// ============ async 包装器 ============
type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
function wrap(fn: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error("[files error]", err);
      res.status(500).json({ ok: false, error: err?.message ?? "Internal error" });
    });
  };
}

// ============ 工具函数 ============
function mapFileRow(row: UserFileRow): UserFile {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    language: String(row.language),
    content: String(row.content ?? ""),
    size: Number(row.size) || 0,
    problemId: row.problem_id != null ? Number(row.problem_id) : null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

// 获取用户当前已用存储（字节）
async function getUserUsedBytes(userId: string): Promise<number> {
  const rows = await query<{ total: number | null }>(
    "SELECT COALESCE(SUM(`size`), 0) AS total FROM user_files WHERE user_id = ?",
    [userId],
  );
  return Number(rows[0]?.total ?? 0);
}

// 获取用户配额（字节）
// 注意：storage_quota 默认 10MB（10485760），但历史数据可能存在 0 或 null 的异常值
// 这里做防御性处理：若为 0/null/undefined，统一回退到默认 10MB
async function getUserQuota(userId: string): Promise<number> {
  const rows = await query<{ storage_quota: number | null }>(
    "SELECT storage_quota FROM users WHERE id = ?",
    [userId],
  );
  if (rows.length === 0) return DEFAULT_QUOTA_BYTES;
  const v = rows[0].storage_quota;
  if (v === null || v === undefined || Number(v) <= 0) return DEFAULT_QUOTA_BYTES;
  return Number(v);
}

// 校验文件名合法性
function isValidFileName(name: string): boolean {
  if (!name || name.length === 0 || name.length > 128) return false;
  // 禁止路径分隔符、空字节、控制字符
  if (/[\\/\x00-\x1f]/.test(name)) return false;
  // 禁止 . .. 等特殊名字
  if (name === "." || name === "..") return false;
  return true;
}

// 根据文件名推断语言
function inferLanguage(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".cxx") || lower.endsWith(".c")) {
    return "C++";
  }
  if (lower.endsWith(".py")) return "Python";
  if (lower.endsWith(".java")) return "Java";
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".ts")) return "JavaScript";
  return "C++";
}

// 所有路由都需要登录
filesRouter.use(requireAuth);

// ============ 配额信息 ============
// GET /api/files/quota
filesRouter.get("/quota", wrap(async (req, res) => {
  const userId = getUserId(req)!;
  const [used, quota] = await Promise.all([
    getUserUsedBytes(userId),
    getUserQuota(userId),
  ]);
  // 调试日志：用于排查存储统计异常显示为 0.00MB 的问题
  console.log(`[files/quota] user=${userId} used=${used} quota=${quota} usedMB=${(used / (1024 * 1024)).toFixed(2)} quotaMB=${(quota / (1024 * 1024)).toFixed(2)}`);
  res.json({
    ok: true,
    used,
    quota,
    remaining: Math.max(0, quota - used),
    usedMB: Number((used / (1024 * 1024)).toFixed(2)),
    quotaMB: Number((quota / (1024 * 1024)).toFixed(2)),
  });
}));

// ============ 列出当前用户的文件 ============
// GET /api/files?problemId=xxx
filesRouter.get("/", wrap(async (req, res) => {
  const userId = getUserId(req)!;
  const problemId = req.query.problemId ? Number(req.query.problemId) : undefined;

  let sql = "SELECT * FROM user_files WHERE user_id = ?";
  const params: unknown[] = [userId];
  if (problemId !== undefined) {
    sql += " AND problem_id = ?";
    params.push(problemId);
  }
  sql += " ORDER BY updated_at DESC";

  const rows = await query<UserFileRow>(sql, params);
  res.json(rows.map(mapFileRow));
}));

// ============ 获取单个文件 ============
// GET /api/files/:id
filesRouter.get("/:id", wrap(async (req, res) => {
  const userId = getUserId(req)!;
  const id = req.params.id;
  const rows = await query<UserFileRow>(
    "SELECT * FROM user_files WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "文件不存在" });
    return;
  }
  res.json(mapFileRow(rows[0]));
}));

// ============ 创建文件 ============
// POST /api/files
// body: { name, content, language?, problemId? }
filesRouter.post("/", wrap(async (req, res) => {
  const userId = getUserId(req)!;
  const { name, content, language, problemId } = req.body as {
    name: string;
    content: string;
    language?: string;
    problemId?: number | null;
  };

  if (!isValidFileName(name)) {
    res.status(400).json({ ok: false, error: "文件名不合法（1-128 字符，不含路径分隔符）" });
    return;
  }
  if (typeof content !== "string") {
    res.status(400).json({ ok: false, error: "content 必须是字符串" });
    return;
  }

  // 单文件大小限制：5MB（避免 MEDIUMTEXT 撑爆）
  const MAX_FILE_SIZE = 5 * 1024 * 1024;
  if (content.length > MAX_FILE_SIZE) {
    res.status(400).json({ ok: false, error: `单个文件不能超过 5MB` });
    return;
  }

  // 配额检查
  const used = await getUserUsedBytes(userId);
  const quota = await getUserQuota(userId);
  const newSize = Buffer.byteLength(content, "utf8");
  if (used + newSize > quota) {
    res.status(413).json({
      ok: false,
      error: `存储空间不足。已用 ${(used / (1024 * 1024)).toFixed(2)}MB / 配额 ${(quota / (1024 * 1024)).toFixed(2)}MB`,
    });
    return;
  }

  const id = `f_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const now = Date.now();
  const lang = language || inferLanguage(name);

  await execute(
    `INSERT INTO user_files (id, user_id, name, language, content, size, problem_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, name, lang, content, newSize, problemId ?? null, now, now],
  );

  const rows = await query<UserFileRow>("SELECT * FROM user_files WHERE id = ?", [id]);
  res.status(201).json({ ok: true, file: mapFileRow(rows[0]) });
}));

// ============ 更新文件 ============
// PUT /api/files/:id
// body: { name?, content?, language? }
filesRouter.put("/:id", wrap(async (req, res) => {
  const userId = getUserId(req)!;
  const id = req.params.id;
  const { name, content, language } = req.body as {
    name?: string;
    content?: string;
    language?: string;
  };

  // 查询现有文件
  const existing = await query<UserFileRow>(
    "SELECT * FROM user_files WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "文件不存在" });
    return;
  }
  const cur = existing[0];

  // 校验
  if (name !== undefined && !isValidFileName(name)) {
    res.status(400).json({ ok: false, error: "文件名不合法" });
    return;
  }
  let newSize = Number(cur.size);
  if (content !== undefined) {
    if (typeof content !== "string") {
      res.status(400).json({ ok: false, error: "content 必须是字符串" });
      return;
    }
    const MAX_FILE_SIZE = 5 * 1024 * 1024;
    if (content.length > MAX_FILE_SIZE) {
      res.status(400).json({ ok: false, error: `单个文件不能超过 5MB` });
      return;
    }
    newSize = Buffer.byteLength(content, "utf8");
  }

  // 配额检查（用新大小减去旧大小，看增量是否超限）
  if (content !== undefined && newSize > Number(cur.size)) {
    const used = await getUserUsedBytes(userId);
    const quota = await getUserQuota(userId);
    const increment = newSize - Number(cur.size);
    if (used + increment > quota) {
      res.status(413).json({
        ok: false,
        error: `存储空间不足。已用 ${(used / (1024 * 1024)).toFixed(2)}MB / 配额 ${(quota / (1024 * 1024)).toFixed(2)}MB`,
      });
      return;
    }
  }

  const now = Date.now();
  await execute(
    `UPDATE user_files SET name = ?, language = ?, content = ?, size = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    [
      name ?? cur.name,
      language ?? cur.language,
      content !== undefined ? content : cur.content,
      newSize,
      now,
      id,
      userId,
    ],
  );

  const rows = await query<UserFileRow>("SELECT * FROM user_files WHERE id = ?", [id]);
  res.json({ ok: true, file: mapFileRow(rows[0]) });
}));

// ============ 删除文件 ============
// DELETE /api/files/:id
filesRouter.delete("/:id", wrap(async (req, res) => {
  const userId = getUserId(req)!;
  const id = req.params.id;
  const result = await execute(
    "DELETE FROM user_files WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  if (result.affectedRows === 0) {
    res.status(404).json({ ok: false, error: "文件不存在" });
    return;
  }
  res.json({ ok: true });
}));

// ============ 批量删除文件 ============
// DELETE /api/files?problemId=xxx
filesRouter.delete("/", wrap(async (req, res) => {
  const userId = getUserId(req)!;
  const problemId = req.query.problemId ? Number(req.query.problemId) : undefined;
  if (problemId === undefined) {
    res.status(400).json({ ok: false, error: "必须指定 problemId" });
    return;
  }
  const result = await execute(
    "DELETE FROM user_files WHERE user_id = ? AND problem_id = ?",
    [userId, problemId],
  );
  res.json({ ok: true, deleted: result.affectedRows });
}));
