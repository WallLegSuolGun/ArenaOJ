import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import jwt, { type Secret } from "jsonwebtoken";
import multer from "multer";
import AdmZip from "adm-zip";
import fs from "fs";
import path from "path";
import { query, execute } from "../db.js";
import { parsePaging, paginate, type PaginatedResult } from "../lib/pagination.js";
import { rebuildAllWarmContainers, invalidateJudgeCpuCoresCache, getJudgeCpuCores, invalidateJudgeMemoryModeCache, getJudgeMemoryMode } from "../services/judge.js";
import { settleContest } from "../services/contest-rating.js";
import { analyzeCodeForAdmin, invalidateDeepSeekConfigCache, computeOverallSuspicion, invalidatePracticeAiDetectionCache } from "../services/anticheat.js";
import { invalidateUserRoleCache } from "../middleware/auth.js";
import type { Problem, SiteConfig, Contest } from "../../../src/types/index.js";

export const adminRouter = Router();

type ProblemRow = Problem & Record<string, unknown>;

// ============ async 包装器 ============
// Express 4 不会自动捕获 async 路由的异常，需要手动包装
type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
function wrap(fn: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error("[admin error]", err);
      res.status(500).json({ ok: false, error: err?.message ?? "Internal error" });
    });
  };
}

// ============ 测试数据文件存储 ============
// 测试数据以文件形式存放在 api/data/testcases/<problem_id>/ 下
// 文件命名规则：1.in, 1.ans, 2.in, 2.ans, ...
const TESTCASES_DIR = path.resolve(process.cwd(), "data", "testcases");

// ============ 图片上传存储 ============
// Markdown 编辑器上传的图片存放在 api/data/uploads/<yyyy-mm>/ 下
// 通过静态路由 /uploads/<yyyy-mm>/<filename> 暴露访问
const UPLOADS_DIR = path.resolve(process.cwd(), "data", "uploads");
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// 图片允许的 MIME 类型和扩展名
const IMAGE_MIME_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
const IMAGE_MAX_SIZE = 10 * 1024 * 1024; // 10MB

// multer 配置：接收 zip 文件，存到内存中（再由我们手动解压到磁盘）
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith(".zip")) {
      cb(null, false);
      return;
    }
    cb(null, true);
  },
});

// ============ zip 校验 ============
// 校验 zip 内容是否符合规范：
// 1. 必须是有效的 zip 文件
// 2. 必须包含至少 1 组测试数据
// 3. 文件名格式：<basename>.in / <basename>.ans
//    - basename 可以是纯数字（1, 2, 3）或前缀+数字（abc1, test01, sample_2 等）
//    - 同一 basename 必须同时有 .in 和 .ans
// 4. 允许子目录（扁平化提取）
// 5. 跳过非测试数据文件（README、.DS_Store 等），不报错
// 提取时会按 basename 自然排序，重新编号为 1, 2, 3, ... 存盘
function validateZip(zipBuffer: Buffer): {
  ok: boolean;
  error?: string;
  entries?: { originalName: string; basename: string; newIndex: number; type: "in" | "ans" }[];
} {
  let zip: AdmZip;
  try {
    zip = new AdmZip(zipBuffer);
  } catch {
    return { ok: false, error: "无效的 zip 文件" };
  }

  const entries = zip.getEntries();
  if (entries.length === 0) {
    return { ok: false, error: "zip 文件为空" };
  }

  // 文件名规范：<basename>.in 或 <basename>.ans
  // basename 必须以数字结尾（如 1, abc1, test01, sample_2）
  // 这样才能按数字排序分配新编号
  // numberedPattern 匹配 "前缀+数字.in/ans"（如 abc1.in, test01.ans）
  const numberedPattern = /^(.+?)(\d+)\.(in|ans)$/;
  // plainNumberPattern 匹配纯数字 "N.in/ans"
  const plainNumberPattern = /^(\d+)\.(in|ans)$/;

  // 收集每个 basename 的输入和答案文件
  // key = basename, value = { input?: entryName, answer?: entryName, number?: number }
  const basenameMap = new Map<string, { input?: string; answer?: string; number: number }>();

  for (const entry of entries) {
    const fullName = entry.entryName;
    // 跳过 macOS 系统生成的元数据目录
    if (fullName.startsWith("__MACOSX") || fullName.includes("/__MACOSX/")) continue;
    // 跳过目录
    if (entry.isDirectory) continue;

    // 提取文件名（允许子目录，扁平化处理）
    // zip 内部路径一律使用正斜杠，与平台无关
    const lastSlash = Math.max(fullName.lastIndexOf("/"), fullName.lastIndexOf("\\"));
    const name = lastSlash >= 0 ? fullName.slice(lastSlash + 1) : fullName;
    // 跳过隐藏文件和系统文件
    if (!name || name.startsWith(".") || name.startsWith("__")) continue;

    // 优先匹配 "前缀+数字.in/ans" 格式（如 abc1.in, test01.ans）
    let basename: string | null = null;
    let number: number | null = null;
    let type: "in" | "ans" | null = null;

    const m1 = name.match(numberedPattern);
    if (m1) {
      basename = m1[1];
      number = Number(m1[2]);
      type = m1[3] as "in" | "ans";
    } else {
      // 退而匹配纯数字 "N.in/ans" 格式
      const m2 = name.match(plainNumberPattern);
      if (m2) {
        basename = "";
        number = Number(m2[1]);
        type = m2[2] as "in" | "ans";
      } else {
        // 不符合命名规范，跳过（不报错）
        continue;
      }
    }

    // 用 basename 作为唯一键（区分 abc1.in 和 def1.in）
    const key = basename + "_" + number;
    if (!basenameMap.has(key)) {
      basenameMap.set(key, { number: number! });
    }
    const item = basenameMap.get(key)!;
    if (type === "in") {
      if (item.input) {
        // 同一 basename 出现多个 .in 文件，可能是不同子目录下的同名文件
        // 优先用第一个（按 zip 顺序）
        continue;
      }
      item.input = fullName;
    } else {
      if (item.answer) {
        continue;
      }
      item.answer = fullName;
    }
  }

  // 校验：每个 basename 必须同时有 .in 和 .ans
  const keys = Array.from(basenameMap.keys());
  if (keys.length === 0) {
    return {
      ok: false,
      error: "未找到任何测试数据文件（应为 <前缀><数字>.in / .ans 格式，如 1.in / abc1.in / test01.ans）",
    };
  }

  for (const key of keys) {
    const item = basenameMap.get(key)!;
    if (!item.input || !item.answer) {
      return {
        ok: false,
        error: `测试数据（编号 ${item.number}）不完整：缺少 ${!item.input ? ".in" : ".ans"} 文件`,
      };
    }
  }

  // 按数字自然排序：1 < 2 < 10 < 100
  keys.sort((a, b) => {
    const na = basenameMap.get(a)!.number;
    const nb = basenameMap.get(b)!.number;
    if (na !== nb) return na - nb;
    return a.localeCompare(b);
  });

  // 分配新的连续编号（1, 2, 3, ...）
  const entries_result: { originalName: string; basename: string; newIndex: number; type: "in" | "ans" }[] = [];
  keys.forEach((key, i) => {
    const newIndex = i + 1;
    const item = basenameMap.get(key)!;
    entries_result.push({
      originalName: item.input!,
      basename: key,
      newIndex,
      type: "in",
    });
    entries_result.push({
      originalName: item.answer!,
      basename: key,
      newIndex,
      type: "ans",
    });
  });

  return { ok: true, entries: entries_result };
}

// ============ 鉴权中间件 ============
// 验证 Bearer token，且要求 role === 'admin'
// 注意：JWT 中的 role 是签发时的快照，管理员通过 Archer 调整角色后，
// 用户的旧 JWT 仍保留旧 role。这里通过查库（带 30 秒缓存）实时校验，
// 保证刚被提升为 admin 的用户无需重新登录即可生效，刚被降权/封禁的用户立即失效。
const roleCache = new Map<string, { role: string; expireAt: number }>();
const ROLE_CACHE_TTL_MS = 30_000; // 30 秒缓存，避免每次 admin 请求都查库

async function fetchRoleFromDb(userId: string): Promise<string> {
  const now = Date.now();
  const cached = roleCache.get(userId);
  if (cached && cached.expireAt > now) {
    return cached.role;
  }
  const rows = await query<{ role: string }>("SELECT role FROM users WHERE id = ?", [userId]);
  const role = rows.length > 0 ? String(rows[0].role) : "user";
  roleCache.set(userId, { role, expireAt: now + ROLE_CACHE_TTL_MS });
  return role;
}

// 当管理员角色被调整后，主动清除缓存让下次请求立即生效
// （PUT /users/:id/role 接口调用）
export function invalidateRoleCache(userId: string): void {
  roleCache.delete(userId);
}

adminRouter.use((req: Request, res: Response, next: NextFunction) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  try {
    const token = auth.slice(7);
    const payload = jwt.verify(token, process.env.JWT_SECRET as Secret) as {
      id: string;
      username: string;
      role?: string;
    };
    // 始终查库（带缓存）确认最新角色
    // 这样可以捕获两种情况：
    //   1. JWT role=user 但刚被 Archer 提升为 admin（旧 JWT 仍有效）
    //   2. JWT role=admin 但刚被降权（旧 admin JWT 立即失效）
    Promise.resolve(fetchRoleFromDb(payload.id)).then((dbRole) => {
      if (dbRole !== "admin") {
        res.status(403).json({ ok: false, error: "需要管理员权限", code: "ROLE_CHANGED" });
        return;
      }
      (req as any).adminUser = {
        id: payload.id,
        username: payload.username,
        role: dbRole,
      };
      next();
    }).catch((err) => {
      console.error("[admin auth] 角色校验失败:", err);
      res.status(500).json({ ok: false, error: "角色校验失败" });
    });
  } catch {
    res.status(401).json({ ok: false, error: "Token 无效" });
  }
});

// ============ 题目 CRUD ============

// 列出全部题目（含已删除/隐藏的，支持分页）
adminRouter.get("/problems", wrap(async (req, res) => {
  const isPaged = req.query.page !== undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const whereClause = search ? "WHERE title LIKE ? OR title_en LIKE ?" : "";
  const params = search ? [`%${search}%`, `%${search}%`] : [];
  const rows = await query<ProblemRow>(
    `SELECT * FROM problems ${whereClause} ORDER BY id ASC`,
    params,
  );
  const result = rows.map(mapProblemRow);
  if (!isPaged) {
    res.json(result);
    return;
  }
  const p = parsePaging(req, 20);
  res.json(paginate(result, p) as PaginatedResult<Problem>);
}));

// 单个题目
adminRouter.get("/problems/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query<ProblemRow>("SELECT * FROM problems WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }
  res.json(mapProblemRow(rows[0]));
}));

// 创建题目
adminRouter.post("/problems", wrap(async (req, res) => {
  const body = req.body as Partial<Problem> & { tags?: string[] };
  if (!body.title || !body.difficulty || !body.description) {
    res.status(400).json({ ok: false, error: "缺少必填字段：title/difficulty/description" });
    return;
  }

  // 生成自增 ID
  const maxRow = await query<{ max_id: number }>("SELECT MAX(id) AS max_id FROM problems");
  const newId = Number(maxRow[0]?.max_id ?? 0) + 1;

  const now = Date.now();
  // 团队归属（可选）
  const teamId = body.teamId ? Number(body.teamId) : null;
  const teamVisibility = body.teamVisibility === "team_only" ? "team_only" : "public";
  await query(
    `INSERT INTO problems (id, title, title_en, difficulty, description, input_format, output_format,
       samples, test_cases, hint, time_limit, memory_limit, total_submissions, ac_submissions, acceptance, is_hidden, created_at,
       team_id, team_visibility, spj_enabled, spj_checker, judge_engine)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId,
      body.title,
      body.titleEn ?? body.title,
      body.difficulty,
      body.description,
      body.inputFormat ?? "",
      body.outputFormat ?? "",
      JSON.stringify(body.samples ?? []),
      JSON.stringify(body.testCases ?? []),
      body.hint ?? "",
      body.timeLimit ?? 1000,
      body.memoryLimit ?? 256,
      body.isHidden ? 1 : 0,
      now,
      teamId,
      teamVisibility,
      body.spjEnabled ? 1 : 0,
      body.spjChecker ?? null,
      body.judgeEngine ?? "docker",
    ],
  );

  // 处理标签
  if (body.tags && body.tags.length > 0) {
    for (const tagName of body.tags) {
      // 找或建标签
      let tagRows = await query<{ id: number }>("SELECT id FROM tags WHERE name = ?", [tagName]);
      if (tagRows.length === 0) {
        const tagMax = await query<{ max_id: number }>("SELECT MAX(id) AS max_id FROM tags");
        const tagId = Number(tagMax[0]?.max_id ?? 0) + 1;
        await query("INSERT INTO tags (id, name) VALUES (?, ?)", [tagId, tagName]);
        await query("INSERT INTO problem_tags (problem_id, tag_id) VALUES (?, ?)", [newId, tagId]);
      } else {
        await query("INSERT INTO problem_tags (problem_id, tag_id) VALUES (?, ?)", [
          newId,
          tagRows[0].id,
        ]);
      }
    }
  }

  const rows = await query<ProblemRow>("SELECT * FROM problems WHERE id = ?", [newId]);
  res.status(201).json({ ok: true, problem: mapProblemRow(rows[0]) });
}));

// 更新题目
adminRouter.put("/problems/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const body = req.body as Partial<Problem> & { tags?: string[] };

  const existing = await query<ProblemRow>("SELECT * FROM problems WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }

  const cur = existing[0];
  await query(
    `UPDATE problems SET
       title = ?, title_en = ?, difficulty = ?, description = ?,
       input_format = ?, output_format = ?, samples = ?, test_cases = ?,
       hint = ?, time_limit = ?, memory_limit = ?, is_hidden = ?,
       team_id = ?, team_visibility = ?,
       spj_enabled = ?, spj_checker = ?, judge_engine = ?
     WHERE id = ?`,
    [
      body.title ?? cur.title,
      body.titleEn ?? cur.title_en,
      body.difficulty ?? cur.difficulty,
      body.description ?? cur.description,
      body.inputFormat ?? cur.input_format,
      body.outputFormat ?? cur.output_format,
      JSON.stringify(body.samples ?? cur.samples),
      JSON.stringify(body.testCases ?? cur.test_cases),
      body.hint ?? cur.hint,
      body.timeLimit ?? cur.time_limit,
      body.memoryLimit ?? cur.memory_limit,
      body.isHidden !== undefined ? (body.isHidden ? 1 : 0) : cur.is_hidden,
      body.teamId !== undefined ? (body.teamId ? Number(body.teamId) : null) : (cur.team_id ?? null),
      body.teamVisibility === "team_only" ? "team_only" : (body.teamVisibility === "public" ? "public" : (cur.team_visibility ?? "public")),
      body.spjEnabled !== undefined ? (body.spjEnabled ? 1 : 0) : (cur as any).spj_enabled ?? 0,
      body.spjChecker !== undefined ? (body.spjChecker || null) : (cur as any).spj_checker ?? null,
      body.judgeEngine !== undefined ? body.judgeEngine : ((cur as any).judge_engine ?? "docker"),
      id,
    ],
  );

  // 处理标签更新
  if (body.tags !== undefined) {
    await query("DELETE FROM problem_tags WHERE problem_id = ?", [id]);
    for (const tagName of body.tags) {
      let tagRows = await query<{ id: number }>("SELECT id FROM tags WHERE name = ?", [tagName]);
      if (tagRows.length === 0) {
        const tagMax = await query<{ max_id: number }>("SELECT MAX(id) AS max_id FROM tags");
        const tagId = Number(tagMax[0]?.max_id ?? 0) + 1;
        await query("INSERT INTO tags (id, name) VALUES (?, ?)", [tagId, tagName]);
        await query("INSERT INTO problem_tags (problem_id, tag_id) VALUES (?, ?)", [id, tagId]);
      } else {
        await query(
          "INSERT IGNORE INTO problem_tags (problem_id, tag_id) VALUES (?, ?)",
          [id, tagRows[0].id],
        );
      }
    }
  }

  const rows = await query<ProblemRow>("SELECT * FROM problems WHERE id = ?", [id]);
  res.json({ ok: true, problem: mapProblemRow(rows[0]) });
}));

// 删除题目
adminRouter.delete("/problems/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query<ProblemRow>("SELECT id FROM problems WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }
  await query("DELETE FROM problems WHERE id = ?", [id]);
  // 关联的 problem_tags 会通过外键 CASCADE 自动删除
  // 同时删除磁盘上的测试数据文件
  const testcaseDir = path.join(TESTCASES_DIR, String(id));
  if (fs.existsSync(testcaseDir)) {
    fs.rmSync(testcaseDir, { recursive: true, force: true });
  }
  res.json({ ok: true });
}));

// ============ 测试数据管理（基于文件存储） ============
//
// 测试数据存储约定：
//   api/data/testcases/<problem_id>/1.in   ← 第 1 组输入
//   api/data/testcases/<problem_id>/1.ans  ← 第 1 组答案
//   api/data/testcases/<problem_id>/2.in
//   api/data/testcases/<problem_id>/2.ans
//   ...
//
// 上传：POST /admin/problems/:id/testcases  (multipart/form-data, field: file = xxx.zip)
// 列表：GET  /admin/problems/:id/testcases
// 下载：GET  /admin/problems/:id/testcases/download
// 删除：DELETE /admin/problems/:id/testcases

// 列出某题的测试数据文件
adminRouter.get("/problems/:id/testcases", wrap(async (req, res) => {
  const id = Number(req.params.id);
  // 校验题目存在
  const rows = await query<ProblemRow>("SELECT id FROM problems WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }

  const dir = path.join(TESTCASES_DIR, String(id));
  if (!fs.existsSync(dir)) {
    res.json({ ok: true, testcases: [], count: 0 });
    return;
  }

  const files = fs.readdirSync(dir);
  // 按编号聚合
  const indexMap = new Map<number, { index: number; inputSize: number; answerSize: number }>();
  for (const f of files) {
    const m = f.match(/^(\d+)\.(in|ans)$/);
    if (!m) continue;
    const idx = Number(m[1]);
    const type = m[2];
    const stat = fs.statSync(path.join(dir, f));
    if (!indexMap.has(idx)) {
      indexMap.set(idx, { index: idx, inputSize: 0, answerSize: 0 });
    }
    const item = indexMap.get(idx)!;
    if (type === "in") item.inputSize = stat.size;
    else item.answerSize = stat.size;
  }

  const testcases = Array.from(indexMap.values()).sort((a, b) => a.index - b.index);
  res.json({ ok: true, testcases, count: testcases.length });
}));

// 上传测试数据 zip
// zip 文件名格式灵活：支持 1.in/1.ans、abc1.in/abc1.ans、test01.in/test01.ans 等
// 子目录会被扁平化，最终存盘为 N.in/N.ans
adminRouter.post(
  "/problems/:id/testcases",
  upload.single("file"),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    // 校验题目存在
    const rows = await query<ProblemRow>("SELECT id FROM problems WHERE id = ?", [id]);
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "题目不存在" });
      return;
    }
    if (!req.file) {
      res.status(400).json({ ok: false, error: "未上传文件，请选择 zip 文件" });
      return;
    }

    // 1. 校验 zip 内容并获取 originalName -> newIndex 映射
    const result = validateZip(req.file.buffer);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }

    // 2. 解压到磁盘（覆盖旧数据），重命名为 N.in / N.ans
    const targetDir = path.join(TESTCASES_DIR, String(id));
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    fs.mkdirSync(targetDir, { recursive: true });

    // 构建 originalName -> newIndex.type 的查找表
    const renameMap = new Map<string, string>();
    for (const e of result.entries!) {
      renameMap.set(e.originalName, `${e.newIndex}.${e.type}`);
    }

    const zip = new AdmZip(req.file.buffer);
    for (const entry of zip.getEntries()) {
      const fullName = entry.entryName;
      // 跳过 macOS 系统文件
      if (fullName.startsWith("__MACOSX")) continue;
      if (entry.isDirectory) continue;

      // 查找重命名映射
      const targetName = renameMap.get(fullName);
      if (!targetName) continue;

      const targetPath = path.join(targetDir, targetName);
      fs.writeFileSync(targetPath, entry.getData());
    }

    // 3. 更新数据库中的 test_cases 字段（存元数据，方便前端列表显示数量）
    const count = result.entries!.length / 2; // 每组测试数据占 2 个 entry（in + ans）
    const meta = Array.from({ length: count }, (_, i) => ({ index: i + 1 }));
    await query("UPDATE problems SET test_cases = ? WHERE id = ?", [
      JSON.stringify(meta),
      id,
    ]);

    res.json({
      ok: true,
      count,
      testcases: meta,
    });
  }),
);

// 下载测试数据 zip
// 将题目对应的测试数据打包成 zip 返回
adminRouter.get("/problems/:id/testcases/download", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query<ProblemRow>("SELECT id FROM problems WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }

  const dir = path.join(TESTCASES_DIR, String(id));
  if (!fs.existsSync(dir)) {
    res.status(404).json({ ok: false, error: "尚无测试数据" });
    return;
  }

  const files = fs.readdirSync(dir).filter((f) => /^(\d+)\.(in|ans)$/.test(f)).sort();
  if (files.length === 0) {
    res.status(404).json({ ok: false, error: "尚无测试数据" });
    return;
  }

  // 打包成 zip
  const zip = new AdmZip();
  for (const f of files) {
    zip.addLocalFile(path.join(dir, f));
  }
  const buffer = zip.toBuffer();

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="problem-${id}-testcases.zip"`);
  res.send(buffer);
}));

// 删除所有测试数据
adminRouter.delete("/problems/:id/testcases", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query<ProblemRow>("SELECT id FROM problems WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }
  const dir = path.join(TESTCASES_DIR, String(id));
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  await query("UPDATE problems SET test_cases = ? WHERE id = ?", ["[]", id]);
  res.json({ ok: true });
}));

// ============ 图片上传（Markdown 编辑器） ============
// 接收单张图片，存到 data/uploads/<yyyy-mm>/ 下，返回可访问 URL
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_MAX_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_MIME_TYPES[file.mimetype]) {
      cb(new Error(`不支持的图片类型：${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

adminRouter.post(
  "/upload-image",
  imageUpload.single("file"),
  wrap(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ ok: false, error: "未收到文件" });
      return;
    }
    const ext = IMAGE_MIME_TYPES[req.file.mimetype];
    const now = new Date();
    const yyyymm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const subdir = path.join(UPLOADS_DIR, yyyymm);
    fs.mkdirSync(subdir, { recursive: true });
    // 文件名：时间戳 + 随机串，避免冲突
    const filename = `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const fullPath = path.join(subdir, filename);
    fs.writeFileSync(fullPath, req.file.buffer);
    // 返回相对于 /uploads 静态前缀的 URL
    const url = `/uploads/${yyyymm}/${filename}`;
    res.json({ ok: true, url, filename: req.file.originalname, size: req.file.size });
  }),
);

// ============ 标签管理 ============
adminRouter.get("/tags", wrap(async (_req, res) => {
  const rows = await query<{ id: number; name: string }>(
    "SELECT id, name FROM tags ORDER BY name ASC",
  );
  res.json(rows);
}));

adminRouter.post("/tags", wrap(async (req, res) => {
  const { name } = req.body as { name: string };
  if (!name) {
    res.status(400).json({ ok: false, error: "标签名必填" });
    return;
  }
  const exists = await query("SELECT id FROM tags WHERE name = ?", [name]);
  if (exists.length > 0) {
    res.status(409).json({ ok: false, error: "标签已存在" });
    return;
  }
  const tagMax = await query<{ max_id: number }>("SELECT MAX(id) AS max_id FROM tags");
  const tagId = Number(tagMax[0]?.max_id ?? 0) + 1;
  await query("INSERT INTO tags (id, name) VALUES (?, ?)", [tagId, name]);
  res.status(201).json({ ok: true, tag: { id: tagId, name } });
}));

adminRouter.delete("/tags/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  await query("DELETE FROM tags WHERE id = ?", [id]);
  res.json({ ok: true });
}));

// ============ 站点配置 ============
adminRouter.get("/config", wrap(async (_req, res) => {
  const rows = await query<{ key: string; value: string }>(
    "SELECT `key`, `value` FROM site_config",
  );
  const config: Record<string, string> = {};
  for (const r of rows) {
    config[r.key] = r.value;
  }
  res.json(config as SiteConfig);
}));

adminRouter.put("/config", wrap(async (req, res) => {
  const adminUser = (req as any).adminUser;
  const body = req.body as Record<string, string>;
  const now = Date.now();
  for (const [key, value] of Object.entries(body)) {
    await query(
      `INSERT INTO site_config (\`key\`, \`value\`, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), updated_at = VALUES(updated_at), updated_by = VALUES(updated_by)`,
      [key, String(value), now, adminUser?.username ?? "admin"],
    );
  }
  // 如果更新了 judge_cpu_cores，刷新内存缓存（不重建容器，需要单独调 rebuild）
  if ("judge_cpu_cores" in body) {
    invalidateJudgeCpuCoresCache();
  }
  // 如果更新了 judge_memory_mode，刷新内存模式缓存（下次判题自动生效，无需重建容器）
  if ("judge_memory_mode" in body) {
    invalidateJudgeMemoryModeCache();
  }
  const rows = await query<{ key: string; value: string }>(
    "SELECT `key`, `value` FROM site_config",
  );
  const config: Record<string, string> = {};
  for (const r of rows) {
    config[r.key] = r.value;
  }
  res.json({ ok: true, config: config as SiteConfig });
}));

// ============ 判题容器管理 ============
// 重建所有预热容器（管理员修改 CPU 核心数后调用）
// 会先等待正在执行的判题任务完成，然后销毁旧容器并按新配置重建
adminRouter.post("/rebuild-warm-pool", wrap(async (_req, res) => {
  try {
    const result = await rebuildAllWarmContainers();
    res.json({
      ok: true,
      rebuilt: result.rebuilt,
      failed: result.failed,
      cpuCores: result.cpuCores,
      message: `已用 ${result.cpuCores} 核重建 ${result.rebuilt.length} 个容器${result.failed.length > 0 ? `（${result.failed.length} 个失败）` : ""}`,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: (e as Error).message });
  }
}));

// 查询当前判题容器 CPU 配置（不重建，只读）
adminRouter.get("/judge-config", wrap(async (_req, res) => {
  const cpuCores = await getJudgeCpuCores();
  const memoryMode = await getJudgeMemoryMode();
  res.json({
    cpuCores,
    min: 0.05,
    max: 16,
    note: "修改后需要在「站点配置」中保存，再点击「重建判题容器」按钮生效",
    memoryMode,
    memoryModes: [
      { value: "none", label: "不采集（最快）", desc: "~30ms/5测试点，内存显示 0" },
      { value: "cgroup_delta", label: "cgroup 差值（快）", desc: "~40ms，warm pool 复用后显示 0" },
      { value: "vmhwm", label: "VmHWM 轮询（准确）", desc: "~50ms，进程级峰值，内存准确" },
    ],
  });
}));

// ============ 用户管理（列表/封禁/角色升级/配额） ============
adminRouter.get("/users", wrap(async (req, res) => {
  const isPaged = req.query.page !== undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  // LEFT JOIN user_files 计算每个用户的已用存储
  const whereClause = search ? "WHERE u.username LIKE ? OR u.email LIKE ?" : "";
  const params = search ? [`%${search}%`, `%${search}%`] : [];
  const rows = await query<{
    id: string;
    username: string;
    avatar: string;
    email: string;
    bio: string | null;
    role: string;
    rating: number;
    max_rating: number;
    title: string;
    joined_at: number;
    storage_quota: number;
    used_bytes: number | null;
    solved_count: number;
    submission_count: number;
    ac_rate: number;
  }>(
    `SELECT u.id, u.username, u.avatar, u.email, u.bio, u.role, u.rating, u.max_rating, u.title, u.joined_at,
            u.storage_quota, u.solved_count, u.submission_count, u.ac_rate,
            COALESCE(SUM(uf.\`size\`), 0) AS used_bytes
     FROM users u
     LEFT JOIN user_files uf ON uf.user_id = u.id
     ${whereClause}
     GROUP BY u.id
     ORDER BY u.rating DESC`,
    params,
  );
  // 防御性处理：若 storage_quota 为 0 或 NULL（迁移 011 未应用时的历史数据），
  // 回退到默认 10MB（10485760 字节），避免前端显示 "0.00 / 0.00 MB"
  const DEFAULT_QUOTA = 10 * 1024 * 1024;
  const result = rows.map((r) => {
    const quota = Number(r.storage_quota);
    return {
      id: r.id,
      username: r.username,
      avatar: r.avatar,
      email: r.email,
      bio: r.bio ?? "",
      role: r.role,
      rating: Number(r.rating),
      maxRating: Number(r.max_rating),
      title: r.title,
      joinedAt: Number(r.joined_at),
      storageQuota: quota > 0 ? quota : DEFAULT_QUOTA,
      usedBytes: Number(r.used_bytes ?? 0),
      solvedCount: Number(r.solved_count),
      submissionCount: Number(r.submission_count),
      acRate: Number(r.ac_rate),
    };
  });
  if (!isPaged) {
    res.json(result);
    return;
  }
  const p = parsePaging(req, 20);
  res.json(paginate(result, p) as PaginatedResult<typeof result[number]>);
}));

// ============ 管理员创建用户 ============
// POST /api/admin/users
// body: { username, email?, password, role? }
adminRouter.post("/users", wrap(async (req, res) => {
  const { username, email, password, role } = req.body as {
    username: string;
    email?: string;
    password: string;
    role?: string;
  };
  if (!username || !password) {
    res.status(400).json({ ok: false, error: "用户名和密码必填" });
    return;
  }
  if (username.length < 2 || username.length > 64) {
    res.status(400).json({ ok: false, error: "用户名长度 2-64" });
    return;
  }
  if (password.length < 6 || password.length > 64) {
    res.status(400).json({ ok: false, error: "密码长度 6-64" });
    return;
  }
  const VALID_ROLES = ["user", "admin", "banned", "problem_setter"];
  const finalRole = VALID_ROLES.includes(role ?? "") ? role! : "user";

  // 用户名唯一性检查
  const exists = await query<{ id: string }>("SELECT id FROM users WHERE username = ?", [username]);
  if (exists.length > 0) {
    res.status(409).json({ ok: false, error: "用户名已存在" });
    return;
  }

  // 动态导入 bcrypt（避免在文件顶部引入未使用的依赖）
  const bcrypt = (await import("bcryptjs")).default;
  const hash = await bcrypt.hash(password, 10);
  const id = `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const avatar = username.slice(0, 2).toUpperCase();
  const now = Date.now();
  await query(
    `INSERT INTO users (id, username, email, password_hash, avatar, bio, rating, max_rating, title, role, solved_count, submission_count, ac_rate, joined_at)
     VALUES (?, ?, ?, ?, ?, '', 1200, 1200, 'Newbie', ?, 0, 0, 0, ?)`,
    [id, username, email ?? null, hash, avatar, finalRole, now],
  );

  res.status(201).json({ ok: true, id, username, role: finalRole });
}));

// ============ 管理员删除用户 ============
// DELETE /api/admin/users/:id
// 删除前会检查：不能删除自己、不能删除 Archer（超级管理员）
// 用户的提交记录、文件等保留（避免外键约束破坏），仅删除用户记录本身
// 如需彻底清理用户数据，请使用其他清理工具
adminRouter.delete("/users/:id", wrap(async (req, res) => {
  const id = req.params.id;
  const adminUser = (req as any).adminUser as { id: string; username: string };

  // 不能删除自己
  if (id === adminUser.id) {
    res.status(400).json({ ok: false, error: "不能删除自己" });
    return;
  }

  // 查询目标用户
  const target = await query<{ id: string; username: string; role: string }>(
    "SELECT id, username, role FROM users WHERE id = ?",
    [id],
  );
  if (target.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }

  // 不能删除 Archer（超级管理员保护）
  if (target[0].username === "Archer") {
    res.status(403).json({ ok: false, error: "不能删除超级管理员" });
    return;
  }

  // 删除用户（关联数据通过 ON DELETE CASCADE 或应用层处理）
  // 注意：users 表没有外键约束指向它，所以这里直接删除
  // 用户的提交记录会保留（user_id 字段变为悬空，但查询时会跳过）
  await query("DELETE FROM users WHERE id = ?", [id]);

  // 清理用户相关缓存
  invalidateUserRoleCache(id);
  invalidateRoleCache(id);

  res.json({ ok: true });
}));

// ============ 管理员给用户单独发送通知 ============
// POST /api/admin/users/:id/notification
// body: { title, content, severity? }
// 在 announcements 表中插入一条 target_user_id = id 的记录
adminRouter.post("/users/:id/notification", wrap(async (req, res) => {
  const userId = req.params.id;
  const { title, content, severity } = req.body as {
    title: string;
    content: string;
    severity?: string;
  };
  if (!title || !content) {
    res.status(400).json({ ok: false, error: "title 和 content 必填" });
    return;
  }

  // 验证用户存在
  const target = await query<{ id: string }>("SELECT id FROM users WHERE id = ?", [userId]);
  if (target.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }

  const sev = severity === "warning" || severity === "important" ? severity : "info";
  const now = Date.now();
  const createdBy = (req as any).adminUser?.username ?? "admin";
  const result = await execute(
    `INSERT INTO announcements (title, content, severity, is_active, target_user_id, created_by, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?)`,
    [title.slice(0, 200), content, sev, userId, createdBy, now, now],
  );
  res.status(201).json({ ok: true, id: result.insertId });
}));

adminRouter.put("/users/:id/role", wrap(async (req, res) => {
  const id = req.params.id;
  const { role } = req.body as { role: "user" | "admin" | "banned" | "problem_setter" };
  const VALID_ROLES = ["user", "admin", "banned", "problem_setter"];
  if (!VALID_ROLES.includes(role)) {
    res.status(400).json({ ok: false, error: "无效角色" });
    return;
  }
  // 权限分级：
  //   - Archer（超级管理员）：可调整任意用户角色，包括其他 admin
  //   - 普通 admin：仅能将普通用户调整为 banned/problem_setter，不能调整 admin 角色，也不能调整自己
  const adminUser = (req as any).adminUser as { id: string; username: string; role: string };
  const isArcher = adminUser.username === "Archer";
  // 查询目标用户当前角色
  const target = await query<{ id: string; username: string; role: string }>(
    "SELECT id, username, role FROM users WHERE id = ?",
    [id],
  );
  if (target.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }
  // 不能调整自己（避免意外降权自己）
  if (target[0].id === adminUser.id) {
    res.status(400).json({ ok: false, error: "不能调整自己的角色" });
    return;
  }
  // 非 Archer admin 不能调整 admin 用户（包括 Archer），也不能提升他人为 admin
  if (!isArcher) {
    if (target[0].role === "admin" || role === "admin") {
      res.status(403).json({ ok: false, error: "仅 Archer 可调整管理员权限" });
      return;
    }
  }
  await query("UPDATE users SET role = ? WHERE id = ?", [role, id]);
  // 主动清除角色缓存，让被调整用户的下次请求立即按新角色判定
  // - invalidateRoleCache: admin 中间件缓存（30秒）
  // - invalidateUserRoleCache: 普通用户中间件缓存（10秒）
  // 双清确保封禁/解封/角色变更立即生效，无需用户重新登录
  invalidateRoleCache(id);
  invalidateUserRoleCache(id);
  res.json({ ok: true });
}));

// 编辑用户资料（头像/标题/简介/邮箱/Rating/最大 Rating）
// body: { avatar?, title?, bio?, email?, rating?, maxRating? }
adminRouter.put("/users/:id/profile", wrap(async (req, res) => {
  const id = req.params.id;
  const body = req.body as {
    avatar?: string;
    title?: string;
    bio?: string;
    email?: string;
    rating?: number;
    maxRating?: number;
  };

  // 校验用户存在
  const existing = await query<{ id: string; username: string }>(
    "SELECT id, username FROM users WHERE id = ?",
    [id],
  );
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }

  // 构造字段更新
  const updates: string[] = [];
  const params: (string | number)[] = [];

  if (typeof body.avatar === "string") {
    const v = body.avatar.trim().slice(0, 8);
    if (v.length === 0) {
      res.status(400).json({ ok: false, error: "avatar 不能为空" });
      return;
    }
    updates.push("avatar = ?");
    params.push(v);
  }
  if (typeof body.title === "string") {
    const v = body.title.trim().slice(0, 64);
    updates.push("title = ?");
    params.push(v);
  }
  if (typeof body.bio === "string") {
    const v = body.bio.slice(0, 1000);
    updates.push("bio = ?");
    params.push(v);
  }
  if (typeof body.email === "string") {
    const v = body.email.trim().slice(0, 128);
    updates.push("email = ?");
    params.push(v);
  }
  if (typeof body.rating === "number" && Number.isFinite(body.rating)) {
    const v = Math.max(0, Math.min(9999, Math.floor(body.rating)));
    updates.push("rating = ?");
    params.push(v);
  }
  if (typeof body.maxRating === "number" && Number.isFinite(body.maxRating)) {
    const v = Math.max(0, Math.min(9999, Math.floor(body.maxRating)));
    updates.push("max_rating = ?");
    params.push(v);
  }

  if (updates.length === 0) {
    res.status(400).json({ ok: false, error: "无字段需要更新" });
    return;
  }

  params.push(id);
  await query(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, params);
  res.json({ ok: true });
}));

// 调整用户存储配额
// body: { quotaBytes: number }  // 单位：字节；最小 1MB，最大 1GB
adminRouter.put("/users/:id/quota", wrap(async (req, res) => {
  const id = req.params.id;
  const { quotaBytes } = req.body as { quotaBytes: number };
  if (typeof quotaBytes !== "number" || !Number.isFinite(quotaBytes)) {
    res.status(400).json({ ok: false, error: "quotaBytes 必须是数字" });
    return;
  }
  const MIN = 1 * 1024 * 1024;       // 1MB
  const MAX = 1024 * 1024 * 1024;    // 1GB
  if (quotaBytes < MIN || quotaBytes > MAX) {
    res.status(400).json({ ok: false, error: `配额范围：1MB ~ 1GB` });
    return;
  }
  // 校验用户存在
  const existing = await query<{ id: string }>("SELECT id FROM users WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }
  await query("UPDATE users SET storage_quota = ? WHERE id = ?", [Math.floor(quotaBytes), id]);
  // 返回最新信息（含已用存储）
  const rows = await query<{ storage_quota: number; used_bytes: number | null }>(
    `SELECT u.storage_quota, COALESCE(SUM(uf.\`size\`), 0) AS used_bytes
     FROM users u LEFT JOIN user_files uf ON uf.user_id = u.id
     WHERE u.id = ? GROUP BY u.id`,
    [id],
  );
  res.json({
    ok: true,
    storageQuota: Number(rows[0]?.storage_quota ?? 0),
    usedBytes: Number(rows[0]?.used_bytes ?? 0),
  });
}));

// 获取单个用户的存储详情
adminRouter.get("/users/:id/storage", wrap(async (req, res) => {
  const id = req.params.id;
  const rows = await query<{
    id: string;
    username: string;
    storage_quota: number;
    used_bytes: number | null;
    file_count: number | null;
  }>(
    `SELECT u.id, u.username, u.storage_quota,
            COALESCE(SUM(uf.\`size\`), 0) AS used_bytes,
            COUNT(uf.id) AS file_count
     FROM users u LEFT JOIN user_files uf ON uf.user_id = u.id
     WHERE u.id = ? GROUP BY u.id`,
    [id],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }
  const r = rows[0];
  res.json({
    ok: true,
    id: r.id,
    username: r.username,
    storageQuota: Number(r.storage_quota),
    usedBytes: Number(r.used_bytes ?? 0),
    fileCount: Number(r.file_count ?? 0),
  });
}));

// ============ 仪表板统计 ============
adminRouter.get("/dashboard", wrap(async (_req, res) => {
  const [p] = await query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM problems");
  const [u] = await query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM users");
  const [s] = await query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM submissions");
  const [c] = await query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM contests");
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const [today] = await query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM submissions WHERE created_at >= ?",
    [todayStart.getTime()],
  );
  res.json({
    problems: Number(p?.cnt ?? 0),
    users: Number(u?.cnt ?? 0),
    submissions: Number(s?.cnt ?? 0),
    contests: Number(c?.cnt ?? 0),
    todaySubmissions: Number(today?.cnt ?? 0),
  });
}));

// ============ 重测提交 ============
// 将指定提交的状态重置为 Pending，judge-worker 会自动重新拉取并判题
// 单条重测：POST /admin/submissions/:id/rejudge
// 批量重测（按题目/状态/语言）：POST /admin/submissions/rejudge-batch
adminRouter.post("/submissions/:id/rejudge", wrap(async (req, res) => {
  const id = req.params.id;
  const rows = await query<{ id: string }>(
    "SELECT id FROM submissions WHERE id = ?",
    [id],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "提交不存在" });
    return;
  }
  await execute(
    `UPDATE submissions SET status = 'Pending', time = 0, memory = 0, passed_cases = 0, total_cases = 0, error_message = NULL, judged_at = NULL WHERE id = ?`,
    [id],
  );
  res.json({ ok: true, id });
}));

adminRouter.post("/submissions/rejudge-batch", wrap(async (req, res) => {
  const { problemId, status, language, contestId } = req.body as {
    problemId?: number;
    status?: string;
    language?: string;
    contestId?: number;
  };
  const where: string[] = [];
  const params: unknown[] = [];
  if (problemId) { where.push("problem_id = ?"); params.push(problemId); }
  if (status) { where.push("status = ?"); params.push(status); }
  if (language) { where.push("language = ?"); params.push(language); }
  if (contestId) { where.push("contest_id = ?"); params.push(contestId); }
  const whereSql = where.length > 0 ? "WHERE " + where.join(" AND ") : "";

  // 安全上限：一次最多重测 1000 条
  const result = await execute(
    `UPDATE submissions SET status = 'Pending', time = 0, memory = 0, passed_cases = 0, total_cases = 0, error_message = NULL, judged_at = NULL ${whereSql} LIMIT 1000`,
    params,
  );
  res.json({ ok: true, affected: result.affectedRows });
}));

// ============ helpers ============
type ContestRow = Contest & Record<string, unknown>;

// 根据起止时间自动计算比赛状态
function computeContestStatus(startTime: number, endTime: number): "upcoming" | "ongoing" | "ended" {
  const now = Date.now();
  if (now < startTime) return "upcoming";
  if (now > endTime) return "ended";
  return "ongoing";
}

function mapContestRow(row: ContestRow, problemIds: number[] = []): Contest {
  const c: Contest = {
    id: Number(row.id),
    title: String(row.title),
    description: String(row.description ?? ""),
    startTime: Number(row.start_time),
    endTime: Number(row.end_time),
    status: row.status as "upcoming" | "ongoing" | "ended",
    problemIds,
    participants: Number(row.participants ?? 0),
    organizer: String(row.organizer ?? ""),
    type: (row.type as "Rated" | "Unrated" | "Practice") ?? "Rated",
    accentColor: (row.accent_color as "lime" | "magenta" | "flame" | "aqua") ?? "lime",
    scoringMode: (row.scoring_mode as Contest["scoringMode"]) ?? "ICPC",
    penaltyPerWrong: Number(row.penalty_per_wrong ?? 20),
    isFrozen: Number(row.is_frozen ?? 0) === 1,
    frozenAt: row.frozen_at ? Number(row.frozen_at) : null,
    freezeMinutesBeforeEnd: Number(row.freeze_minutes_before_end ?? 0),
    allowVirtual: Number(row.allow_virtual ?? 1) === 1,
    // ============ Rating 结算策略（管理员配置） ============
    ratingEnabled: Number(row.rating_enabled ?? 0) === 1,
    ratingKFactor: Number(row.rating_k_factor ?? 32),
    ratingAllowLoss: Number(row.rating_allow_loss ?? 1) === 1,
    ratingMinGain: Number(row.rating_min_gain ?? 0),
    ratingMaxGain: Number(row.rating_max_gain ?? 200),
    ratingMaxLoss: Number(row.rating_max_loss ?? 100),
    ratingSettled: Number(row.rating_settled ?? 0) === 1,
    ratingSettledAt: row.rating_settled_at ? Number(row.rating_settled_at) : null,
  };
  // 团队归属字段
  const teamId = (row as any).team_id;
  if (teamId != null) {
    (c as any).teamId = Number(teamId);
    (c as any).teamVisibility = (row as any).team_visibility ?? "public";
  }
  // 防作弊开关（默认开启）
  (c as any).anticheatEnabled = Number((row as any).anticheat_enabled ?? 1) === 1;
  return c;
}

// ============ 比赛 CRUD ============
// 仿洛谷：标题、描述、起止时间、类型、强调色、组织者、题目列表

// 创建比赛
adminRouter.post("/contests", wrap(async (req, res) => {
  const body = req.body as Partial<Contest> & { problemIds?: number[] };
  if (!body.title || !body.startTime || !body.endTime) {
    res.status(400).json({ ok: false, error: "缺少必填字段：title/startTime/endTime" });
    return;
  }
  if (body.endTime <= body.startTime) {
    res.status(400).json({ ok: false, error: "结束时间必须晚于开始时间" });
    return;
  }

  // 生成自增 ID
  const maxRow = await query<{ max_id: number }>("SELECT MAX(id) AS max_id FROM contests");
  const newId = Number(maxRow[0]?.max_id ?? 0) + 1;

  const status = computeContestStatus(body.startTime, body.endTime);
  const validColors = new Set(["lime", "magenta", "flame", "aqua"]);
  const accentColor = body.accentColor && validColors.has(body.accentColor) ? body.accentColor : "lime";
  const type = body.type ?? "Rated";
  const organizer = body.organizer ?? (req as any).adminUser?.username ?? "admin";
  const scoringMode = (body.scoringMode ?? "ICPC") as "ICPC" | "OI" | "IOI" | "CF";
  const penaltyPerWrong = Number(body.penaltyPerWrong ?? 20);
  const freezeMinutesBeforeEnd = Number(body.freezeMinutesBeforeEnd ?? 0);
  const allowVirtual = body.allowVirtual === false ? 0 : 1;
  // Rating 结算策略（管理员可配置）
  const ratingEnabled = body.ratingEnabled === true ? 1 : 0;
  const ratingKFactor = Math.max(1, Math.min(256, Number(body.ratingKFactor ?? 32)));
  const ratingAllowLoss = body.ratingAllowLoss === false ? 0 : 1;
  const ratingMinGain = Math.max(0, Math.min(500, Number(body.ratingMinGain ?? 0)));
  const ratingMaxGain = Math.max(1, Math.min(1000, Number(body.ratingMaxGain ?? 200)));
  const ratingMaxLoss = Math.max(0, Math.min(1000, Number(body.ratingMaxLoss ?? 100)));
  // 团队归属（可选）
  const teamId = body.teamId ? Number(body.teamId) : null;
  const teamVisibility = body.teamVisibility === "team_only" ? "team_only" : "public";
  // 防作弊开关（默认开启）
  const anticheatEnabled = body.anticheatEnabled === false ? 0 : 1;

  await query(
    `INSERT INTO contests (id, title, description, start_time, end_time, status, type, accent_color, organizer, participants,
        scoring_mode, penalty_per_wrong, is_frozen, freeze_minutes_before_end, allow_virtual,
        rating_enabled, rating_k_factor, rating_allow_loss, rating_min_gain, rating_max_gain, rating_max_loss,
        team_id, team_visibility, anticheat_enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId,
      body.title,
      body.description ?? "",
      body.startTime,
      body.endTime,
      status,
      type,
      accentColor,
      organizer,
      scoringMode,
      penaltyPerWrong,
      freezeMinutesBeforeEnd,
      allowVirtual,
      ratingEnabled,
      ratingKFactor,
      ratingAllowLoss,
      ratingMinGain,
      ratingMaxGain,
      ratingMaxLoss,
      teamId,
      teamVisibility,
      anticheatEnabled,
    ],
  );

  // 写入比赛题目关联
  const pids = Array.from(new Set(body.problemIds ?? []));
  for (let i = 0; i < pids.length; i++) {
    const pid = pids[i];
    // 校验题目存在
    const exists = await query<{ id: number }>("SELECT id FROM problems WHERE id = ?", [pid]);
    if (exists.length === 0) continue;
    await query(
      "INSERT IGNORE INTO contest_problems (contest_id, problem_id, display_index) VALUES (?, ?, ?)",
      [newId, pid, i],
    );
  }

  const rows = await query<ContestRow>("SELECT * FROM contests WHERE id = ?", [newId]);
  const problemRows = await query<{ problem_id: number }>(
    "SELECT problem_id FROM contest_problems WHERE contest_id = ? ORDER BY display_index ASC",
    [newId],
  );
  res.status(201).json({
    ok: true,
    contest: mapContestRow(rows[0], problemRows.map((r) => r.problem_id)),
  });
}));

// 列出全部比赛（管理视图，包括所有状态，支持分页）
adminRouter.get("/contests", wrap(async (req, res) => {
  const isPaged = req.query.page !== undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const whereClause = search ? "WHERE title LIKE ? OR organizer LIKE ?" : "";
  const params = search ? [`%${search}%`, `%${search}%`] : [];
  const rows = await query<ContestRow>(
    `SELECT * FROM contests ${whereClause} ORDER BY start_time DESC`,
    params,
  );
  const result: Contest[] = [];
  for (const row of rows) {
    const problemRows = await query<{ problem_id: number }>(
      "SELECT problem_id FROM contest_problems WHERE contest_id = ? ORDER BY display_index ASC",
      [row.id],
    );
    result.push(mapContestRow(row, problemRows.map((r) => r.problem_id)));
  }
  if (!isPaged) {
    res.json(result);
    return;
  }
  const p = parsePaging(req, 15);
  res.json(paginate(result, p) as PaginatedResult<Contest>);
}));

// 单个比赛详情（含题目列表）
adminRouter.get("/contests/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query<ContestRow>("SELECT * FROM contests WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "比赛不存在" });
    return;
  }
  const problemRows = await query<{ problem_id: number }>(
    "SELECT problem_id FROM contest_problems WHERE contest_id = ? ORDER BY display_index ASC",
    [id],
  );
  res.json(mapContestRow(rows[0], problemRows.map((r) => r.problem_id)));
}));

// 更新比赛
adminRouter.put("/contests/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const body = req.body as Partial<Contest> & { problemIds?: number[] };
  const existing = await query<ContestRow>("SELECT * FROM contests WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "比赛不存在" });
    return;
  }
  const cur = existing[0];
  const startTime = body.startTime ?? Number(cur.start_time);
  const endTime = body.endTime ?? Number(cur.end_time);
  if (endTime <= startTime) {
    res.status(400).json({ ok: false, error: "结束时间必须晚于开始时间" });
    return;
  }
  const status = computeContestStatus(startTime, endTime);
  const validColors = new Set(["lime", "magenta", "flame", "aqua"]);
  const accentColor = body.accentColor && validColors.has(body.accentColor)
    ? body.accentColor
    : (cur.accent_color as string) ?? "lime";

  // Rating 结算策略：仅在未结算前允许修改；已结算后忽略策略改动避免数据不一致
  const alreadySettled = Number((cur as any).rating_settled ?? 0) === 1;
  const ratingEnabled = alreadySettled
    ? Number((cur as any).rating_enabled ?? 0)
    : (body.ratingEnabled === true ? 1 : body.ratingEnabled === false ? 0 : Number((cur as any).rating_enabled ?? 0));
  const ratingKFactor = alreadySettled
    ? Number((cur as any).rating_k_factor ?? 32)
    : Math.max(1, Math.min(256, Number(body.ratingKFactor ?? (cur as any).rating_k_factor ?? 32)));
  const ratingAllowLoss = alreadySettled
    ? Number((cur as any).rating_allow_loss ?? 1)
    : (body.ratingAllowLoss === false ? 0 : body.ratingAllowLoss === true ? 1 : Number((cur as any).rating_allow_loss ?? 1));
  const ratingMinGain = alreadySettled
    ? Number((cur as any).rating_min_gain ?? 0)
    : Math.max(0, Math.min(500, Number(body.ratingMinGain ?? (cur as any).rating_min_gain ?? 0)));
  const ratingMaxGain = alreadySettled
    ? Number((cur as any).rating_max_gain ?? 200)
    : Math.max(1, Math.min(1000, Number(body.ratingMaxGain ?? (cur as any).rating_max_gain ?? 200)));
  const ratingMaxLoss = alreadySettled
    ? Number((cur as any).rating_max_loss ?? 100)
    : Math.max(0, Math.min(1000, Number(body.ratingMaxLoss ?? (cur as any).rating_max_loss ?? 100)));

  await query(
    `UPDATE contests SET
       title = ?, description = ?, start_time = ?, end_time = ?,
       status = ?, type = ?, accent_color = ?, organizer = ?,
       scoring_mode = ?, penalty_per_wrong = ?, freeze_minutes_before_end = ?, allow_virtual = ?,
       rating_enabled = ?, rating_k_factor = ?, rating_allow_loss = ?,
       rating_min_gain = ?, rating_max_gain = ?, rating_max_loss = ?,
       team_id = ?, team_visibility = ?, anticheat_enabled = ?
     WHERE id = ?`,
    [
      body.title ?? cur.title,
      body.description ?? cur.description,
      startTime,
      endTime,
      status,
      body.type ?? cur.type,
      accentColor,
      body.organizer ?? cur.organizer,
      (body.scoringMode ?? cur.scoring_mode ?? "ICPC") as "ICPC" | "OI" | "IOI" | "CF",
      Number(body.penaltyPerWrong ?? cur.penalty_per_wrong ?? 20),
      Number(body.freezeMinutesBeforeEnd ?? cur.freeze_minutes_before_end ?? 0),
      body.allowVirtual === false ? 0 : (body.allowVirtual === true ? 1 : Number(cur.allow_virtual ?? 1)),
      ratingEnabled,
      ratingKFactor,
      ratingAllowLoss,
      ratingMinGain,
      ratingMaxGain,
      ratingMaxLoss,
      body.teamId !== undefined ? (body.teamId ? Number(body.teamId) : null) : (cur.team_id ?? null),
      body.teamVisibility === "team_only" ? "team_only" : (body.teamVisibility === "public" ? "public" : (cur.team_visibility ?? "public")),
      body.anticheatEnabled === false ? 0 : (body.anticheatEnabled === true ? 1 : Number((cur as any).anticheat_enabled ?? 1)),
      id,
    ],
  );

  // 如果传了 problemIds，则替换全部题目关联
  if (body.problemIds !== undefined) {
    await query("DELETE FROM contest_problems WHERE contest_id = ?", [id]);
    const pids = Array.from(new Set(body.problemIds));
    for (let i = 0; i < pids.length; i++) {
      const pid = pids[i];
      const exists = await query<{ id: number }>("SELECT id FROM problems WHERE id = ?", [pid]);
      if (exists.length === 0) continue;
      await query(
        "INSERT IGNORE INTO contest_problems (contest_id, problem_id, display_index) VALUES (?, ?, ?)",
        [id, pid, i],
      );
    }
  }

  const rows = await query<ContestRow>("SELECT * FROM contests WHERE id = ?", [id]);
  const problemRows = await query<{ problem_id: number }>(
    "SELECT problem_id FROM contest_problems WHERE contest_id = ? ORDER BY display_index ASC",
    [id],
  );
  res.json({ ok: true, contest: mapContestRow(rows[0], problemRows.map((r) => r.problem_id)) });
}));

// 删除比赛
adminRouter.delete("/contests/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query<ContestRow>("SELECT id FROM contests WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "比赛不存在" });
    return;
  }
  await query("DELETE FROM contests WHERE id = ?", [id]);
  // contest_problems / contest_registrations 通过外键 CASCADE 自动删除
  res.json({ ok: true });
}));

// ============ 手动结算比赛 Rating ============
// 管理员可强制重新结算（force=true 会重置 rating_settled 后重新计算）
// 用于：比赛结束后自动结算失败、或调整策略后重新结算
// 注意：强制重新结算不会回滚之前的 Rating 变化，而是基于当前 Rating 重新计算 Delta
adminRouter.post("/contests/:id/settle", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const force = req.query.force === "1" || req.query.force === "true" || req.body?.force === true;
  const result = await settleContest(id, force);
  res.json({ ok: true, ...result, contestId: id });
}));

// 重新计算所有比赛状态（可选工具：每分钟调用一次同步状态）
adminRouter.post("/contests/sync-status", wrap(async (_req, res) => {
  const rows = await query<{ id: number; start_time: number; end_time: number }>(
    "SELECT id, start_time, end_time FROM contests",
  );
  const now = Date.now();
  for (const r of rows) {
    const status = computeContestStatus(Number(r.start_time), Number(r.end_time));
    await query("UPDATE contests SET status = ? WHERE id = ?", [status, r.id]);
  }
  res.json({ ok: true, synced: rows.length, at: now });
}));

// ============ 封榜 / 滚榜 ============
// 封榜：将 is_frozen=1，frozen_at=当前时间
// 普通用户在封榜后只能看到冻结时刻前的提交
adminRouter.post("/contests/:id/freeze", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query<ContestRow>("SELECT id, is_frozen FROM contests WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "比赛不存在" });
    return;
  }
  if (Number(existing[0].is_frozen) === 1) {
    res.json({ ok: true, alreadyFrozen: true });
    return;
  }
  await execute(
    "UPDATE contests SET is_frozen = 1, frozen_at = ? WHERE id = ?",
    [Date.now(), id],
  );
  res.json({ ok: true, frozenAt: Date.now() });
}));

// 滚榜（解除封榜）：仅当比赛结束后允许
// 比赛结束后，所有人可见全部提交；提前滚榜（即比赛中解除）需要管理员手动调用
adminRouter.post("/contests/:id/unfreeze", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query<ContestRow>("SELECT id, is_frozen, end_time FROM contests WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "比赛不存在" });
    return;
  }
  await execute(
    "UPDATE contests SET is_frozen = 0, frozen_at = NULL WHERE id = ?",
    [id],
  );
  res.json({ ok: true });
}));

// ============ 每日打卡题管理 ============
// 设置某天的每日打卡题
adminRouter.post("/daily/set", wrap(async (req, res) => {
  const { date, problemId } = req.body as { date?: string; problemId?: number };
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ ok: false, error: "date 必须为 YYYY-MM-DD" });
    return;
  }
  if (!Number.isInteger(problemId) || problemId <= 0) {
    res.status(400).json({ ok: false, error: "problemId 必须为正整数" });
    return;
  }
  const probRows = await query<{ id: number }>("SELECT id FROM problems WHERE id = ?", [problemId]);
  if (probRows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }
  await execute(
    `INSERT INTO daily_challenges (date, problem_id, created_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE problem_id = VALUES(problem_id)`,
    [date, problemId, Date.now()],
  );
  res.json({ ok: true, date, problemId });
}));

// 列出最近 N 天的每日打卡配置
adminRouter.get("/daily/list", wrap(async (req, res) => {
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
  const rows = await query<{ date: string; problem_id: number; created_at: number }>(
    "SELECT date, problem_id, created_at FROM daily_challenges ORDER BY date DESC LIMIT ?",
    [days],
  );
  res.json(rows.map((r) => ({
    date: r.date,
    problemId: Number(r.problem_id),
    createdAt: Number(r.created_at),
  })));
}));

// 删除某天的每日打卡配置
adminRouter.delete("/daily/:date", wrap(async (req, res) => {
  const date = req.params.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ ok: false, error: "date 必须为 YYYY-MM-DD" });
    return;
  }
  await execute("DELETE FROM daily_challenges WHERE date = ?", [date]);
  res.json({ ok: true });
}));

// ============ 管理员题解管理 ============
// 标记 / 取消标记官方题解
adminRouter.post("/solutions/:id/official", wrap(async (req, res) => {
  const id = req.params.id;
  const rows = await query<{ id: string }>("SELECT id FROM solutions WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题解不存在" });
    return;
  }
  await execute("UPDATE solutions SET is_official = 1 WHERE id = ?", [id]);
  res.json({ ok: true });
}));

adminRouter.post("/solutions/:id/unofficial", wrap(async (req, res) => {
  const id = req.params.id;
  await execute("UPDATE solutions SET is_official = 0 WHERE id = ?", [id]);
  res.json({ ok: true });
}));

// 隐藏 / 显示题解
adminRouter.post("/solutions/:id/hide", wrap(async (req, res) => {
  const id = req.params.id;
  await execute("UPDATE solutions SET is_hidden = 1 WHERE id = ?", [id]);
  res.json({ ok: true });
}));

adminRouter.post("/solutions/:id/show", wrap(async (req, res) => {
  const id = req.params.id;
  await execute("UPDATE solutions SET is_hidden = 0 WHERE id = ?", [id]);
  res.json({ ok: true });
}));

// ============ 管理员讨论区管理 ============
adminRouter.post("/discussions/:id/hide", wrap(async (req, res) => {
  const id = req.params.id;
  await execute("UPDATE discussions SET is_hidden = 1 WHERE id = ?", [id]);
  res.json({ ok: true });
}));

adminRouter.post("/discussions/:id/show", wrap(async (req, res) => {
  const id = req.params.id;
  await execute("UPDATE discussions SET is_hidden = 0 WHERE id = ?", [id]);
  res.json({ ok: true });
}));

// 列出所有题解（管理视图）
adminRouter.get("/solutions", wrap(async (req, res) => {
  const isPaged = req.query.page !== undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const whereClause = search ? "WHERE s.title LIKE ? OR s.content LIKE ?" : "";
  const params = search ? [`%${search}%`, `%${search}%`] : [];
  const rows = await query<{
    id: string; problem_id: number; author_id: string; title: string; is_official: number; is_hidden: number;
    like_count: number; view_count: number; created_at: number;
    author_name: string; problem_title: string;
  }>(
    `SELECT s.id, s.problem_id, s.author_id, s.title, s.is_official, s.is_hidden,
            s.like_count, s.view_count, s.created_at,
            u.username AS author_name, p.title AS problem_title
     FROM solutions s
     JOIN users u ON u.id = s.author_id
     JOIN problems p ON p.id = s.problem_id
     ${whereClause}
     ORDER BY s.created_at DESC`,
    params,
  );
  const result = rows.map((r) => ({
    id: r.id,
    problemId: Number(r.problem_id),
    problemTitle: r.problem_title,
    authorId: r.author_id,
    authorName: r.author_name,
    title: r.title,
    isOfficial: Number(r.is_official) === 1,
    isHidden: Number(r.is_hidden) === 1,
    likeCount: Number(r.like_count),
    viewCount: Number(r.view_count),
    createdAt: Number(r.created_at),
  }));
  if (!isPaged) {
    res.json(result);
    return;
  }
  const p = parsePaging(req, 20);
  res.json(paginate(result, p) as PaginatedResult<typeof result[number]>);
}));

// ============ 题目 helpers ============
function mapProblemRow(row: ProblemRow): Problem {
  const samples = typeof row.samples === "string" ? JSON.parse(row.samples) : row.samples;
  const testCases = typeof row.test_cases === "string" ? JSON.parse(row.test_cases) : row.test_cases;
  const p: Problem = {
    id: Number(row.id),
    title: String(row.title),
    titleEn: String(row.title_en ?? row.title),
    difficulty: row.difficulty as Problem["difficulty"],
    description: String(row.description ?? ""),
    inputFormat: String(row.input_format ?? ""),
    outputFormat: String(row.output_format ?? ""),
    samples: Array.isArray(samples) ? samples : [],
    testCases: Array.isArray(testCases) ? testCases : [],
    hint: row.hint ? String(row.hint) : undefined,
    timeLimit: Number(row.time_limit ?? 1000),
    memoryLimit: Number(row.memory_limit ?? 256),
    totalSubmissions: Number(row.total_submissions ?? 0),
    acSubmissions: Number(row.ac_submissions ?? 0),
    acceptance: Number(row.acceptance ?? 0),
    isHidden: Number(row.is_hidden ?? 0) === 1,
    tags: [],
  };
  // 团队归属字段
  const teamId = (row as any).team_id;
  if (teamId != null) {
    (p as any).teamId = Number(teamId);
    (p as any).teamVisibility = (row as any).team_visibility ?? "public";
  }
  // SPJ 字段
  (p as any).spjEnabled = Number((row as any).spj_enabled ?? 0) === 1;
  if ((row as any).spj_checker) {
    (p as any).spjChecker = String((row as any).spj_checker);
  }
  // 判题引擎字段
  (p as any).judgeEngine = String((row as any).judge_engine ?? "docker");
  return p;
}

// ============ AI 代码检测测试 ============
// 管理员提交一段代码，返回启发式分数 + DeepSeek LLM 判断结果
// 用于调优检测规则、验证 API Key 是否生效
adminRouter.post("/test-ai-detection", wrap(async (req, res) => {
  const { code, language, forceLlm } = req.body as {
    code?: string;
    language?: string;
    forceLlm?: boolean;
  };

  if (!code || typeof code !== "string" || code.trim().length === 0) {
    res.status(400).json({ ok: false, error: "代码不能为空" });
    return;
  }
  if (code.length > 32 * 1024) {
    res.status(400).json({ ok: false, error: "代码过长（限制 32KB）" });
    return;
  }

  const lang = (typeof language === "string" && language.trim().length > 0)
    ? language.trim().slice(0, 32)
    : "cpp";

  const force = forceLlm === true;

  const result = await analyzeCodeForAdmin(code, lang, force);
  res.json({ ok: true, result });
}));

// ============ AI 检测配置管理 ============
// 配置存储在 site_config 表：
//   deepseek_api_key         - API 密钥
//   deepseek_model           - 模型名称（deepseek-v4-flash / deepseek-v4-pro）
//   deepseek_enable_thinking - "1" 或 "0"
// 修改后立即生效（30 秒缓存被主动清除）

// 对 API Key 做掩码处理，仅返回前 6 位 + ... + 后 4 位
function maskApiKey(key: string): string {
  if (!key) return "";
  if (key.length <= 12) return "****";
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

// 判断字符串是否为掩码格式（包含 "..."）
function isMasked(s: string): boolean {
  return s.includes("...") && s.length < 20;
}

// 获取 AI 检测配置（API Key 掩码处理）
adminRouter.get("/ai-detection/config", wrap(async (_req, res) => {
  const rows = await query<{ key: string; value: string }>(
    "SELECT `key`, `value` FROM site_config WHERE `key` IN (?, ?, ?)",
    ["deepseek_api_key", "deepseek_model", "deepseek_enable_thinking"],
  );
  let apiKey = "";
  let model = "deepseek-v4-flash";
  let enableThinking = false;
  for (const r of rows) {
    if (r.key === "deepseek_api_key") apiKey = r.value;
    else if (r.key === "deepseek_model") model = r.value || "deepseek-v4-flash";
    else if (r.key === "deepseek_enable_thinking") enableThinking = r.value === "1";
  }
  // 兜底 .env
  if (!apiKey && process.env.DEEPSEEK_API_KEY) {
    apiKey = process.env.DEEPSEEK_API_KEY;
  }
  res.json({
    ok: true,
    apiKey: maskApiKey(apiKey),
    apiKeyConfigured: Boolean(apiKey),
    model,
    enableThinking,
    endpoint: "https://api.deepseek.com/v1/chat/completions",
  });
}));

// 保存 AI 检测配置
adminRouter.put("/ai-detection/config", wrap(async (req, res) => {
  const adminUser = (req as any).adminUser;
  const { apiKey, model, enableThinking } = req.body as {
    apiKey?: string;
    model?: string;
    enableThinking?: boolean;
  };
  const now = Date.now();
  const updater = adminUser?.username ?? "admin";

  // API Key：掩码格式不更新（前端回显的就是掩码，用户没改动）
  if (typeof apiKey === "string" && !isMasked(apiKey)) {
    const trimmed = apiKey.trim();
    await query(
      `INSERT INTO site_config (\`key\`, \`value\`, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), updated_at = VALUES(updated_at), updated_by = VALUES(updated_by)`,
      ["deepseek_api_key", trimmed, now, updater],
    );
  }
  // 允许清空 API Key（传入空字符串）
  if (typeof apiKey === "string" && apiKey === "") {
    await query(
      `INSERT INTO site_config (\`key\`, \`value\`, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), updated_at = VALUES(updated_at), updated_by = VALUES(updated_by)`,
      ["deepseek_api_key", "", now, updater],
    );
  }

  if (typeof model === "string") {
    const m = model.trim().slice(0, 64);
    await query(
      `INSERT INTO site_config (\`key\`, \`value\`, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), updated_at = VALUES(updated_at), updated_by = VALUES(updated_by)`,
      ["deepseek_model", m, now, updater],
    );
  }

  if (typeof enableThinking === "boolean") {
    await query(
      `INSERT INTO site_config (\`key\`, \`value\`, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), updated_at = VALUES(updated_at), updated_by = VALUES(updated_by)`,
      ["deepseek_enable_thinking", enableThinking ? "1" : "0", now, updater],
    );
  }

  // 清除配置缓存，立即生效
  invalidateDeepSeekConfigCache();

  // 重新读取返回（掩码）
  const rows = await query<{ key: string; value: string }>(
    "SELECT `key`, `value` FROM site_config WHERE `key` IN (?, ?, ?)",
    ["deepseek_api_key", "deepseek_model", "deepseek_enable_thinking"],
  );
  let finalApiKey = "";
  let finalModel = "deepseek-v4-flash";
  let finalThinking = false;
  for (const r of rows) {
    if (r.key === "deepseek_api_key") finalApiKey = r.value;
    else if (r.key === "deepseek_model") finalModel = r.value || "deepseek-v4-flash";
    else if (r.key === "deepseek_enable_thinking") finalThinking = r.value === "1";
  }
  if (!finalApiKey && process.env.DEEPSEEK_API_KEY) {
    finalApiKey = process.env.DEEPSEEK_API_KEY;
  }

  res.json({
    ok: true,
    apiKey: maskApiKey(finalApiKey),
    apiKeyConfigured: Boolean(finalApiKey),
    model: finalModel,
    enableThinking: finalThinking,
  });
}));

// 检查 AI 检测是否已配置（状态接口）
adminRouter.get("/ai-detection/status", wrap(async (_req, res) => {
  const rows = await query<{ key: string; value: string }>(
    "SELECT `key`, `value` FROM site_config WHERE `key` = ?",
    ["deepseek_api_key"],
  );
  let apiKey = rows[0]?.value ?? "";
  if (!apiKey && process.env.DEEPSEEK_API_KEY) {
    apiKey = process.env.DEEPSEEK_API_KEY;
  }
  res.json({
    ok: true,
    apiKeyConfigured: Boolean(apiKey),
    endpoint: "https://api.deepseek.com/v1/chat/completions",
  });
}));

// ============ 练习 AI 检测开关 ============
// GET /api/admin/practice-ai-detection  → 读取当前开关状态
// PUT /api/admin/practice-ai-detection  → 设置开关（body: { enabled: boolean }）
// 仅影响非比赛提交；比赛提交仍由 contests.anticheat_enabled 控制
adminRouter.get("/practice-ai-detection", wrap(async (_req, res) => {
  const rows = await query<{ value: string }>(
    "SELECT `value` FROM site_config WHERE `key` = ?",
    ["practice_ai_detection"],
  );
  const enabled = rows.length === 0 ? true : rows[0].value !== "0";
  res.json({ ok: true, enabled });
}));

adminRouter.put("/practice-ai-detection", wrap(async (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const value = enabled ? "1" : "0";
  const now = Date.now();
  const updater = (req as any).adminUser?.username ?? "admin";
  await execute(
    `INSERT INTO site_config (\`key\`, \`value\`, updated_at, updated_by)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), updated_at = VALUES(updated_at), updated_by = VALUES(updated_by)`,
    ["practice_ai_detection", value, now, updater],
  );
  // 立即清缓存让新设置生效
  invalidatePracticeAiDetectionCache();
  res.json({ ok: true, enabled });
}));

// ============ 站点提醒管理（Announcements） ============
// 管理员发布/编辑/删除提醒，用户端首次登录后弹窗显示

// 列出所有提醒（含已停用的，含定向通知的目标用户信息）
adminRouter.get("/announcements", wrap(async (_req, res) => {
  const rows = await query<{ id: number; title: string; content: string; severity: string; is_active: number; created_by: string; created_at: number; updated_at: number; target_user_id: string | null; target_username: string | null }>(
    `SELECT a.id, a.title, a.content, a.severity, a.is_active, a.created_by, a.created_at, a.updated_at,
            a.target_user_id, u.username AS target_username
     FROM announcements a
     LEFT JOIN users u ON u.id = a.target_user_id
     ORDER BY a.created_at DESC LIMIT 100`,
  );
  res.json({
    ok: true,
    announcements: rows.map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      content: String(r.content),
      severity: r.severity,
      isActive: Boolean(r.is_active),
      createdBy: String(r.created_by),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      targetUserId: r.target_user_id ?? null,
      targetUsername: r.target_username ?? null,
    })),
  });
}));

// 创建提醒
adminRouter.post("/announcements", wrap(async (req, res) => {
  const { title, content, severity } = req.body as { title: string; content: string; severity?: string };
  if (!title || !content) {
    res.status(400).json({ ok: false, error: "title 和 content 必填" });
    return;
  }
  const sev = severity === "warning" || severity === "important" ? severity : "info";
  const now = Date.now();
  const createdBy = (req as any).adminUser?.username ?? "admin";
  const result = await execute(
    `INSERT INTO announcements (title, content, severity, is_active, created_by, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?)`,
    [title.slice(0, 200), content, sev, createdBy, now, now],
  );
  res.status(201).json({ ok: true, id: result.insertId });
}));

// 更新提醒
adminRouter.put("/announcements/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ ok: false, error: "无效的 ID" });
    return;
  }
  const { title, content, severity, isActive } = req.body as {
    title?: string; content?: string; severity?: string; isActive?: boolean;
  };
  const existing = await query<{ id: number }>("SELECT id FROM announcements WHERE id = ?", [id]);
  if (existing.length === 0) {
    res.status(404).json({ ok: false, error: "提醒不存在" });
    return;
  }
  const updates: string[] = [];
  const params: any[] = [];
  if (typeof title === "string") { updates.push("title = ?"); params.push(title.slice(0, 200)); }
  if (typeof content === "string") { updates.push("content = ?"); params.push(content); }
  if (severity === "info" || severity === "warning" || severity === "important") {
    updates.push("severity = ?"); params.push(severity);
  }
  if (typeof isActive === "boolean") { updates.push("is_active = ?"); params.push(isActive ? 1 : 0); }
  if (updates.length === 0) {
    res.json({ ok: true });
    return;
  }
  updates.push("updated_at = ?"); params.push(Date.now());
  params.push(id);
  await execute(`UPDATE announcements SET ${updates.join(", ")} WHERE id = ?`, params);
  res.json({ ok: true });
}));

// 删除提醒（同时级联删除已读记录）
adminRouter.delete("/announcements/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ ok: false, error: "无效的 ID" });
    return;
  }
  await execute("DELETE FROM announcements WHERE id = ?", [id]);
  res.json({ ok: true });
}));

// ============ 第四层：综合作弊嫌疑度查询 ============
// 管理员查询指定比赛用户的综合作弊嫌疑度
// 融合 AI 检测 + 代码相似度 + 失焦事件 + IP 异常 + 提交异常
// 返回"建议人工复核"的嫌疑度分级，而非自动定罪
adminRouter.get("/suspicion", wrap(async (req, res) => {
  const contestId = Number(req.query.contestId);
  const userId = typeof req.query.userId === "string" ? String(req.query.userId) : "";
  const submissionId = typeof req.query.submissionId === "string" ? String(req.query.submissionId) : undefined;

  if (!contestId || !userId) {
    res.status(400).json({ ok: false, error: "缺少 contestId 或 userId" });
    return;
  }

  const result = await computeOverallSuspicion(contestId, userId, submissionId);
  res.json({ ok: true, result });
}));

// ============ 题解审核 ============
// 列出待审核 / 已拒绝 / 已通过的题解（支持状态过滤 + 分页）
// query: status=pending|approved|rejected（默认 pending），page, pageSize
adminRouter.get("/solutions/review", wrap(async (req, res) => {
  const status = (req.query.status as string) ?? "pending";
  const validStatus = ["pending", "approved", "rejected", "all"];
  if (!validStatus.includes(status)) {
    res.status(400).json({ ok: false, error: "status 必须是 pending/approved/rejected/all" });
    return;
  }
  const p = parsePaging(req, 20);
  const where = status === "all" ? "" : "WHERE s.review_status = ?";
  const params: unknown[] = status === "all" ? [] : [status];
  const rows = await query<Record<string, unknown>>(
    `SELECT s.id, s.problem_id, s.author_id, s.title, s.content, s.language,
            s.review_status, s.review_reason, s.reviewed_at, s.reviewed_by,
            s.is_hidden, s.like_count, s.view_count, s.created_at,
            u.username AS author_name, u.avatar AS author_avatar,
            p.title AS problem_title
     FROM solutions s
     JOIN users u ON u.id = s.author_id
     JOIN problems p ON p.id = s.problem_id
     ${where}
     ORDER BY s.created_at DESC
     LIMIT ? OFFSET ?`,
    status === "all" ? [p.pageSize, p.offset] : [status, p.pageSize, p.offset],
  );
  const countRows = await query<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM solutions s ${where}`,
    params,
  );
  const total = Number(countRows[0]?.cnt ?? 0);
  const items = rows.map((r) => ({
    id: String(r.id),
    problemId: Number(r.problem_id),
    problemTitle: String(r.problem_title ?? ""),
    authorId: String(r.author_id),
    authorName: String(r.author_name ?? ""),
    authorAvatar: r.author_avatar ? String(r.author_avatar) : null,
    title: String(r.title ?? ""),
    content: String(r.content ?? ""),
    language: r.language ? String(r.language) : null,
    reviewStatus: String(r.review_status ?? "pending"),
    reviewReason: r.review_reason ? String(r.review_reason) : null,
    reviewedAt: r.reviewed_at ? Number(r.reviewed_at) : null,
    isHidden: Number(r.is_hidden ?? 0) === 1,
    likeCount: Number(r.like_count ?? 0),
    viewCount: Number(r.view_count ?? 0),
    createdAt: Number(r.created_at),
  }));
  // SQL 已用 LIMIT/OFFSET 分页，这里直接构造分页结果
  res.json({
    items,
    total,
    totalAll: total,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
  });
}));

// 审核题解：通过或拒绝
// body: { action: "approve"|"reject", reason?: string }
adminRouter.put("/solutions/:id/review", wrap(async (req, res) => {
  const id = req.params.id;
  const adminUser = (req as any).adminUser;
  const action = String(req.body?.action ?? "");
  const reason = req.body?.reason ? String(req.body.reason).slice(0, 500) : null;
  if (action !== "approve" && action !== "reject") {
    res.status(400).json({ ok: false, error: "action 必须是 approve 或 reject" });
    return;
  }
  const newStatus = action === "approve" ? "approved" : "rejected";
  const now = Date.now();
  // 仅 pending 状态可审核；已审核的题解若需重新审核可改回 pending（暂不提供该接口）
  const result = await execute(
    `UPDATE solutions SET review_status = ?, review_reason = ?, reviewed_at = ?, reviewed_by = ?
     WHERE id = ? AND review_status = 'pending'`,
    [newStatus, reason, now, adminUser?.id ?? null, id],
  );
  const affected = result.affectedRows;
  if (affected === 0) {
    // 检查题解是否存在
    const exist = await query<{ id: string; review_status: string }>(
      "SELECT id, review_status FROM solutions WHERE id = ?",
      [id],
    );
    if (exist.length === 0) {
      res.status(404).json({ ok: false, error: "题解不存在" });
      return;
    }
    res.status(409).json({
      ok: false,
      error: `题解当前状态为 ${exist[0].review_status}，无法审核（仅 pending 可审核）`,
    });
    return;
  }
  res.json({ ok: true, reviewStatus: newStatus, reviewedAt: now });
}));

// 重置题解为待审核（用于已审核后重新审核的场景）
// body: {}
adminRouter.put("/solutions/:id/review/reset", wrap(async (req, res) => {
  const id = req.params.id;
  const adminUser = (req as any).adminUser;
  const now = Date.now();
  const result = await execute(
    `UPDATE solutions SET review_status = 'pending', review_reason = NULL, reviewed_at = ?, reviewed_by = ?
     WHERE id = ?`,
    [now, adminUser?.id ?? null, id],
  );
  const affected = result.affectedRows;
  if (affected === 0) {
    const exist = await query<{ id: string }>("SELECT id FROM solutions WHERE id = ?", [id]);
    if (exist.length === 0) {
      res.status(404).json({ ok: false, error: "题解不存在" });
      return;
    }
  }
  res.json({ ok: true });
}));
