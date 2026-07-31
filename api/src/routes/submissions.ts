import { Router } from "express";
import { query, execute } from "../db.js";
import { runCode } from "../services/judge.js";
import { requireAuth, optionalAuth } from "../middleware/auth.js";
import { parsePaging } from "../lib/pagination.js";
import type { Submission } from "../../../src/types/index.js";

export const submissionsRouter = Router();

// 所有支持的语言（用于校验）
const ALL_LANGUAGES = ["C++", "Python", "Java", "JavaScript"] as const;

// 读取管理员允许的提交语言（从 site_config.allowed_languages）
// 返回数组，例如 ["C++", "Python", "Java", "JavaScript"]
// 缓存 30 秒以避免每次提交都查库
let allowedLanguagesCache: string[] | null = null;
let allowedLanguagesCacheTime = 0;
const ALLOWED_LANG_CACHE_TTL = 30_000;

async function getAllowedLanguages(): Promise<string[]> {
  const now = Date.now();
  if (allowedLanguagesCache && now - allowedLanguagesCacheTime < ALLOWED_LANG_CACHE_TTL) {
    return allowedLanguagesCache;
  }
  try {
    const rows = await query<{ value: string }>(
      "SELECT value FROM site_config WHERE `key` = 'allowed_languages'",
    );
    const raw = rows[0]?.value || "C++,Python,Java,JavaScript";
    const list = raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => (ALL_LANGUAGES as readonly string[]).includes(s));
    // 如果配置为空，默认全部允许
    const result = list.length > 0 ? list : [...ALL_LANGUAGES];
    allowedLanguagesCache = result;
    allowedLanguagesCacheTime = now;
    return result;
  } catch {
    return [...ALL_LANGUAGES];
  }
}

function clearAllowedLanguagesCache() {
  allowedLanguagesCache = null;
  allowedLanguagesCacheTime = 0;
}

// 列表（可按 problem/user/status/language 过滤，支持分页）
// 隐私策略：
//   - 未登录：仅返回公开提交（is_public=1）
//   - 已登录：返回当前用户自己的提交 + 所有公开提交
//   - 管理员：返回所有提交
// 不传 page 时返回数组（向后兼容），传 page 时返回分页对象
submissionsRouter.get("/", optionalAuth, async (req, res) => {
  const problemId = req.query.problemId ? Number(req.query.problemId) : undefined;
  const username = req.query.username as string | undefined;
  const status = req.query.status as string | undefined;
  const language = req.query.language as string | undefined;
  const isPaged = req.query.page !== undefined;

  const viewerId = (req as any).user?.id as string | undefined;
  const viewerRole = (req as any).user?.role as string | undefined;
  const isAdmin = viewerRole === "admin" || viewerRole === "problem_setter";

  // 构建 WHERE 条件
  const where: string[] = [];
  const params: unknown[] = [];
  if (problemId) {
    where.push("s.problem_id = ?");
    params.push(problemId);
  }
  if (username) {
    where.push("u.username = ?");
    params.push(username);
  }
  if (status) {
    where.push("s.status = ?");
    params.push(status);
  }
  if (language) {
    where.push("s.language = ?");
    params.push(language);
  }
  // 隐私过滤
  if (!isAdmin) {
    if (viewerId) {
      where.push("(s.is_public = 1 OR s.user_id = ?)");
      params.push(viewerId);
    } else {
      where.push("s.is_public = 1");
    }
  }

  const whereSql = where.length > 0 ? "WHERE " + where.join(" AND ") : "";

  // 分页模式：返回 { items, total, page, pageSize, totalPages }
  if (isPaged) {
    const p = parsePaging(req, 30);
    // 先查总数
    const countRows = await query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM submissions s JOIN users u ON u.id = s.user_id ${whereSql}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / p.pageSize));
    const safePage = Math.min(p.page, totalPages);
    const offset = (safePage - 1) * p.pageSize;

    const rows = await query<Submission & Record<string, unknown> & { username: string }>(
      `SELECT s.*, u.username FROM submissions s
       JOIN users u ON u.id = s.user_id
       ${whereSql}
       ORDER BY s.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, p.pageSize, offset],
    );
    res.json({
      items: rows.map(mapSubmissionRow),
      total,
      page: safePage,
      pageSize: p.pageSize,
      totalPages,
    });
    return;
  }

  // 向后兼容：不传 page 时返回数组
  const limit = Number(req.query.limit) || 50;
  const rows = await query<Submission & Record<string, unknown> & { username: string }>(
    `SELECT s.*, u.username FROM submissions s
     JOIN users u ON u.id = s.user_id
     ${whereSql}
     ORDER BY s.created_at DESC
     LIMIT ?`,
    [...params, limit],
  );
  res.json(rows.map(mapSubmissionRow));
});

// 单个提交详情（含 error_message）
// 公开提交：任何人都可查看
// 私有提交：仅作者本人或管理员可查看
submissionsRouter.get("/:id", optionalAuth, async (req, res) => {
  const id = req.params.id;
  const rows = await query<Submission & Record<string, unknown> & { username: string }>(
    `SELECT s.*, u.username FROM submissions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ?`,
    [id],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "提交不存在" });
    return;
  }
  const sub = mapSubmissionRow(rows[0]);
  const isPublic = Number(rows[0].is_public) === 1;
  const viewerId = (req as any).user?.id as string | undefined;
  const viewerRole = (req as any).user?.role as string | undefined;
  const isOwner = viewerId && viewerId === rows[0].user_id;
  const isAdmin = viewerRole === "admin" || viewerRole === "problem_setter";

  // 非公开提交：仅作者本人或管理员可查看完整内容（含代码）
  if (!isPublic && !isOwner && !isAdmin) {
    // 返回部分元数据（不含 code/errorMessage），让前端知道存在但不公开
    res.status(403).json({
      ok: false,
      error: "该提交未公开",
      code: "PRIVATE",
      submission: {
        id: sub.id,
        problemId: sub.problemId,
        username: sub.username,
        language: sub.language,
        status: sub.status,
        time: sub.time,
        memory: sub.memory,
        createdAt: sub.createdAt,
        passedCases: sub.passedCases,
        totalCases: sub.totalCases,
        isPublic: false,
      },
    });
    return;
  }
  res.json(sub);
});

// 提交（异步：先入队返回 Pending，worker 后台判题）
submissionsRouter.post("/", optionalAuth, async (req, res) => {
  const { problemId, userId, language, code, contestId, isPublic, o2 } = req.body as {
    problemId: number;
    userId: string;
    language: string;
    code: string;
    contestId?: number;
    isPublic?: boolean;
    o2?: boolean;
  };

  if (!problemId || !userId || !language || !code) {
    res.status(400).json({ ok: false, error: "Missing required fields" });
    return;
  }

  // 校验：管理员允许的提交语言（自由编辑区 /run 不受此限制）
  const allowed = await getAllowedLanguages();
  if (!allowed.includes(language)) {
    res.status(403).json({
      ok: false,
      error: `当前不允许使用 ${language} 提交，管理员允许的语言：${allowed.join(", ")}`,
    });
    return;
  }

  // 获取题目（含 timeLimit / memoryLimit / is_hidden）
  const problemRows = await query<Record<string, unknown>>(
    "SELECT * FROM problems WHERE id = ?",
    [problemId],
  );
  if (problemRows.length === 0) {
    res.status(404).json({ ok: false, error: "Problem not found" });
    return;
  }

  // 隐藏题目权限检查：非管理员必须已报名包含该题目的进行中比赛
  const isHidden = Number(problemRows[0].is_hidden) === 1;
  if (isHidden) {
    const viewerRole = (req as any).user?.role as string | undefined;
    if (viewerRole !== "admin" && viewerRole !== "problem_setter") {
      // 检查用户是否已报名包含该题目的进行中比赛
      const contestRows = await query<{ id: number }>(
        `SELECT DISTINCT c.id FROM contests c
         JOIN contest_problems cp ON cp.contest_id = c.id
         JOIN contest_registrations cr ON cr.contest_id = c.id AND cr.user_id = ?
         WHERE cp.problem_id = ? AND c.status = 'ongoing'`,
        [userId, problemId],
      );
      if (contestRows.length === 0) {
        res.status(403).json({ ok: false, error: "题目不可访问", code: "HIDDEN" });
        return;
      }
    }
  }

  // 生成提交 ID 并写入数据库，状态 Pending
  const submissionId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const createdAt = Date.now();
  const publicFlag = isPublic ? 1 : 0;

  // 防作弊：记录 IP 与设备指纹（前端通过 header / body 上报）
  // - IP: 优先 X-Forwarded-For（nginx 反代场景），fallback 到 socket.remoteAddress
  // - deviceFingerprint: 前端 canvas/webgl hash，通过 body 传入
  const forwarded = req.headers["x-forwarded-for"];
  const ipAddress = (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : forwarded?.[0] ?? req.socket.remoteAddress ?? null)
    ?.slice(0, 64) ?? null;
  const deviceFingerprint = (req.body?.deviceFingerprint ? String(req.body.deviceFingerprint) : null)?.slice(0, 128) ?? null;

  await execute(
    `INSERT INTO submissions (id, user_id, problem_id, contest_id, language, o2_enabled, code, status, time, memory, passed_cases, total_cases, created_at, is_public, ip_address, device_fingerprint)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', 0, 0, 0, 0, ?, ?, ?, ?)`,
    [submissionId, userId, problemId, contestId ?? null, language, language === "C++" && o2 ? 1 : 0, code, createdAt, publicFlag, ipAddress, deviceFingerprint],
  );

  // 立即返回 Pending，worker 会异步拉取并判题
  res.json({
    id: submissionId,
    problemId,
    userId,
    language,
    code,
    status: "Pending",
    time: 0,
    memory: 0,
    passedCases: 0,
    totalCases: 0,
    createdAt,
    contestId,
    isPublic: Boolean(isPublic),
  } as Submission & { username?: string });
});

// 自定义运行（不判题、不入库）：仅编译 + 用 stdin 跑一次返回输出
// 需登录鉴权；对客户端传入的时间/空间/代码长度做上限校验，防止恶意占用资源
submissionsRouter.post("/run", requireAuth, async (req, res) => {
  const { language, code, stdin, timeLimitMs, memoryLimitMB } = req.body as {
    language: string;
    code: string;
    stdin?: string;
    timeLimitMs?: number;
    memoryLimitMB?: number;
  };
  if (!language || !code) {
    res.status(400).json({ ok: false, error: "language 和 code 必填" });
    return;
  }

  // ===== 资源上限校验（防止恶意请求占用服务器资源）=====
  // 代码长度上限：64KB（避免编译超大文件拖垮容器）
  const MAX_CODE_BYTES = 64 * 1024;
  if (Buffer.byteLength(code, "utf8") > MAX_CODE_BYTES) {
    res.status(413).json({ ok: false, error: `代码过长（上限 ${MAX_CODE_BYTES / 1024}KB）` });
    return;
  }
  // stdin 长度上限：1MB（避免 OOM）
  const MAX_STDIN_BYTES = 1024 * 1024;
  if (stdin && Buffer.byteLength(stdin, "utf8") > MAX_STDIN_BYTES) {
    res.status(413).json({ ok: false, error: `输入数据过大（上限 ${MAX_STDIN_BYTES / 1024}KB）` });
    return;
  }
  // 时间限制：默认 3000ms，最大 5000ms（防止恶意传入 60s 拖垮容器）
  const MAX_TIME_MS = 5000;
  const DEFAULT_TIME_MS = 3000;
  const effectiveTimeMs = Math.min(
    Math.max(Number(timeLimitMs) || DEFAULT_TIME_MS, 500), // 下限 500ms
    MAX_TIME_MS,
  );
  // 内存限制：默认 128MB，最大 256MB（实际由预热容器硬限制 1GB）
  const MAX_MEM_MB = 256;
  const DEFAULT_MEM_MB = 128;
  const effectiveMemMB = Math.min(
    Math.max(Number(memoryLimitMB) || DEFAULT_MEM_MB, 16), // 下限 16MB
    MAX_MEM_MB,
  );

  try {
    const result = await runCode({
      language,
      code,
      stdin: stdin ?? "",
      timeLimitMs: effectiveTimeMs,
      memoryLimitMB: effectiveMemMB,
    });
    res.json(result);
  } catch (e) {
    res.status(500).json({
      ok: false,
      exitCode: -1,
      stdout: "",
      stderr: "",
      timeMs: 0,
      memoryKB: 0,
      timedOut: false,
      oomKilled: false,
      errorMessage: (e as Error).message,
    });
  }
});

function mapSubmissionRow(row: Submission & Record<string, unknown> & { username: string }): Submission & { errorMessage?: string } {
  return {
    id: String(row.id),
    problemId: Number(row.problem_id),
    userId: String(row.user_id),
    username: row.username,
    language: row.language as "C++" | "Python" | "Java" | "JavaScript",
    code: String(row.code ?? ""),
    status: row.status as Submission["status"],
    time: Number(row.time),
    memory: Number(row.memory),
    createdAt: Number(row.created_at),
    contestId: row.contest_id ? Number(row.contest_id) : undefined,
    passedCases: Number(row.passed_cases),
    totalCases: Number(row.total_cases),
    errorMessage: row.error_message ? String(row.error_message) : undefined,
    isPublic: Number(row.is_public) === 1,
    // 测试点详情：从 JSON 字段解析
    casesDetail: row.cases_detail
      ? (typeof row.cases_detail === "string" ? JSON.parse(row.cases_detail) : row.cases_detail)
      : undefined,
  };
}
