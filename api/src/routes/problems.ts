import { Router } from "express";
import { query, execute } from "../db.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import type { Problem, Discussion, Solution, Language } from "../../../src/types/index.js";
import { parsePaging, paginate, type PaginatedResult } from "../lib/pagination.js";
import { recordActivity } from "../services/activity.js";
import { buildTeamVisibilityClause, canAccessResource } from "../lib/team-access.js";

type ProblemRow = Problem & Record<string, unknown>;

export const problemsRouter = Router();

// ============ 工具函数：检查用户是否可访问隐藏题目 ============
// 规则：管理员/出题人 → 可访问所有隐藏题目
//       普通用户 → 仅当已报名包含该题目的进行中比赛时才可访问
async function canAccessHiddenProblem(
  userId: string | null | undefined,
  role: string | undefined,
  problemId: number,
): Promise<boolean> {
  if (role === "admin" || role === "problem_setter") return true;
  if (!userId) return false;

  // 查询包含该题目的进行中比赛，且用户已报名
  const rows = await query<{ id: number }>(
    `SELECT DISTINCT c.id FROM contests c
     JOIN contest_problems cp ON cp.contest_id = c.id
     JOIN contest_registrations cr ON cr.contest_id = c.id AND cr.user_id = ?
     WHERE cp.problem_id = ? AND c.status = 'ongoing'`,
    [userId, problemId],
  );
  return rows.length > 0;
}

// 列表（支持筛选 + 分页 + 用户状态/收藏）
problemsRouter.get("/", optionalAuth, async (req, res) => {
  const difficulty = req.query.difficulty as string | undefined;
  const tag = req.query.tag as string | undefined;
  const search = req.query.search as string | undefined;
  const isPaged = req.query.page !== undefined;
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  const isAdmin = role === "admin" || role === "problem_setter";
  // 仅收藏筛选（仅登录用户）
  const favoritesOnly = req.query.favorites === "1" || req.query.favorites === "true";
  // 管理员：仅查看隐藏题目（便于管理隐藏题目）
  const hiddenOnly = isAdmin && (req.query.hiddenOnly === "1" || req.query.hiddenOnly === "true");

  let sql = "SELECT * FROM problems WHERE 1=1";
  const params: unknown[] = [];
  if (hiddenOnly) {
    // 管理员筛选仅隐藏题目
    sql += " AND is_hidden = 1";
  } else if (!isAdmin) {
    // 非管理员过滤隐藏题目
    sql += " AND is_hidden = 0";
  }
  if (difficulty) {
    sql += " AND difficulty = ?";
    params.push(difficulty);
  }
  if (search) {
    sql += " AND (title LIKE ? OR title_en LIKE ?)";
    params.push(`%${search}%`, `%${search}%`);
  }
  // 仅收藏筛选：通过子查询过滤
  if (favoritesOnly && userId) {
    sql += " AND id IN (SELECT problem_id FROM user_favorites WHERE user_id = ?)";
    params.push(userId);
  }
  // 团队可见性过滤：team_only 资源仅团队成员可见
  if (!req.query.teamId) {
    // 未指定 teamId 时按全局规则过滤（除非显式按团队筛选）
    const teamClause = buildTeamVisibilityClause("", { userId: userId ?? null, role: role ?? null });
    sql += teamClause.clause;
    params.push(...teamClause.params);
  } else {
    // 指定 teamId 筛选某团队资源（前端团队详情页用）
    sql += " AND team_id = ?";
    params.push(Number(req.query.teamId));
  }
  sql += " ORDER BY id ASC";
  const rows = await query<ProblemRow>(sql, params);

  // 应用标签筛选
  let result = rows.map((r) => mapProblemRow(r));
  if (tag) {
    const tagRows = await query<{ problem_id: number }>(
      `SELECT pt.problem_id FROM problem_tags pt
       JOIN tags t ON t.id = pt.tag_id
       WHERE t.name = ?`,
      [tag],
    );
    const ids = new Set(tagRows.map((r) => r.problem_id));
    result = result.filter((p) => ids.has(p.id));
  }

  // 批量填充标签：一次性查询所有题目的标签，避免 N+1 查询
  if (result.length > 0) {
    const problemIds = result.map((p) => p.id);
    const tagRows = await query<{ problem_id: number; tag_name: string }>(
      `SELECT pt.problem_id, t.name AS tag_name FROM problem_tags pt
       JOIN tags t ON t.id = pt.tag_id
       WHERE pt.problem_id IN (${problemIds.map(() => "?").join(",")})`,
      problemIds,
    );
    const tagMap = new Map<number, string[]>();
    for (const tr of tagRows) {
      if (!tagMap.has(tr.problem_id)) tagMap.set(tr.problem_id, []);
      tagMap.get(tr.problem_id)!.push(tr.tag_name);
    }
    result = result.map((p) => ({ ...p, tags: tagMap.get(p.id) ?? [] }));
  }

  // 已登录用户：附加 userStatus（AC/Tried/Untouched）+ isFavorited
  if (userId) {
    // 一次性查询用户在所有这些题上的状态（AC / Tried）
    const problemIds = result.map((p) => p.id);
    if (problemIds.length > 0) {
      // AC 题集合
      const acRows = await query<{ problem_id: number }>(
        `SELECT DISTINCT problem_id FROM submissions
         WHERE user_id = ? AND status = 'AC'
         AND problem_id IN (${problemIds.map(() => "?").join(",")})`,
        [userId, ...problemIds],
      );
      const acSet = new Set(acRows.map((r) => r.problem_id));
      // 尝试过但未 AC 题集合（曾提交但未 AC）
      const triedRows = await query<{ problem_id: number }>(
        `SELECT DISTINCT problem_id FROM submissions
         WHERE user_id = ? AND status != 'AC'
         AND problem_id IN (${problemIds.map(() => "?").join(",")})`,
        [userId, ...problemIds],
      );
      const triedSet = new Set(triedRows.map((r) => r.problem_id));
      // 收藏集合
      const favRows = await query<{ problem_id: number }>(
        `SELECT problem_id FROM user_favorites WHERE user_id = ?`,
        [userId],
      );
      const favSet = new Set(favRows.map((r) => r.problem_id));

      result = result.map((p) => ({
        ...p,
        userStatus: acSet.has(p.id) ? "AC" : triedSet.has(p.id) ? "Tried" : "Untouched",
        isFavorited: favSet.has(p.id),
      }));
    }
  }

  if (!isPaged) {
    res.json(result);
    return;
  }
  const p = parsePaging(req);
  res.json(paginate(result, p) as PaginatedResult<Problem>);
});

// 各难度题目数量统计
// 用于题目列表页难度筛选器显示 count
// 忽略 difficulty 筛选条件（这样切换难度时其他难度的 count 不变），
// 但尊重 search/favorites 筛选条件
// 注意：此路由必须定义在 /:id 之前，否则会被 /:id 捕获
problemsRouter.get("/difficulty-counts", async (req, res) => {
  const search = req.query.search as string | undefined;
  const favoritesOnly = req.query.favorites === "1" || req.query.favorites === "true";
  const userId = req.query.userId as string | undefined;

  const where: string[] = ["is_hidden = 0"];
  const params: unknown[] = [];
  if (search) {
    where.push("(title LIKE ? OR title_en LIKE ?)");
    const kw = `%${search}%`;
    params.push(kw, kw);
  }
  if (favoritesOnly && userId) {
    where.push("id IN (SELECT problem_id FROM user_favorites WHERE user_id = ?)");
    params.push(userId);
  }
  const whereSql = where.join(" AND ");

  const rows = await query<{ difficulty: string; cnt: number }>(
    `SELECT difficulty, COUNT(*) AS cnt FROM problems WHERE ${whereSql} GROUP BY difficulty`,
    params,
  );
  const counts: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    counts[String(r.difficulty)] = Number(r.cnt);
    total += Number(r.cnt);
  }
  res.json({ counts, total });
});

// 单个题目详情
problemsRouter.get("/:id", optionalAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(404).json({ ok: false, error: "Problem not found" });
    return;
  }
  const rows = await query<ProblemRow>("SELECT * FROM problems WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "Problem not found" });
    return;
  }
  const row = rows[0];
  const isHidden = Number(row.is_hidden) === 1;
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;

  // 隐藏题目权限检查
  if (isHidden) {
    const canAccess = await canAccessHiddenProblem(userId, role, id);
    if (!canAccess) {
      res.status(403).json({ ok: false, error: "题目不可访问", code: "HIDDEN" });
      return;
    }
  }

  // 团队可见性检查：team_only 资源仅团队成员/管理员可见
  const teamId = (row as any).team_id != null ? Number((row as any).team_id) : null;
  const teamVisibility = ((row as any).team_visibility as "public" | "team_only") ?? "public";
  const canAccess = await canAccessResource(
    { team_id: teamId, team_visibility: teamVisibility },
    { userId: userId ?? null, role: role ?? null },
  );
  if (!canAccess) {
    res.status(403).json({ ok: false, error: "该题目仅团队成员可访问", code: "TEAM_ONLY" });
    return;
  }

  const tagRows = await query<{ name: string }>(
    `SELECT t.name FROM problem_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.problem_id = ?`,
    [id],
  );
  const problem = mapProblemRow(row);
  problem.tags = tagRows.map((r) => r.name);

  // 已登录用户附加 userStatus / isFavorited / myRating
  if (userId) {
    // userStatus: 查询用户在此题的提交记录
    const acRows = await query<{ id: string }>(
      "SELECT id FROM submissions WHERE user_id = ? AND problem_id = ? AND status = 'AC' LIMIT 1",
      [userId, id],
    );
    if (acRows.length > 0) {
      problem.userStatus = "AC";
    } else {
      const triedRows = await query<{ id: string }>(
        "SELECT id FROM submissions WHERE user_id = ? AND problem_id = ? LIMIT 1",
        [userId, id],
      );
      problem.userStatus = triedRows.length > 0 ? "Tried" : "Untouched";
    }
    const favRows = await query<{ problem_id: number }>(
      "SELECT problem_id FROM user_favorites WHERE user_id = ? AND problem_id = ?",
      [userId, id],
    );
    problem.isFavorited = favRows.length > 0;
    const ratingRows = await query<{ rating: number }>(
      "SELECT rating FROM problem_ratings WHERE user_id = ? AND problem_id = ?",
      [userId, id],
    );
    problem.myRating = ratingRows.length > 0 ? Number(ratingRows[0].rating) : 0;
  }

  res.json(problem);
});

// ============ 题目收藏 ============
// 收藏题目（需登录）
problemsRouter.post("/:id/favorite", optionalAuth, async (req, res) => {
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const id = Number(req.params.id);
  // 检查题目存在
  const rows = await query<{ id: number; is_hidden: number }>(
    "SELECT id, is_hidden FROM problems WHERE id = ?",
    [id],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "题目不存在" });
    return;
  }
  // 隐藏题目不可被未授权用户收藏
  if (Number(rows[0].is_hidden) === 1) {
    const role = (req as any).user?.role as string | undefined;
    const canAccess = await canAccessHiddenProblem(userId, role, id);
    if (!canAccess) {
      res.status(403).json({ ok: false, error: "题目不可访问", code: "HIDDEN" });
      return;
    }
  }
  await query(
    "INSERT IGNORE INTO user_favorites (user_id, problem_id, created_at) VALUES (?, ?, ?)",
    [userId, id, Date.now()],
  );
  res.json({ ok: true, isFavorited: true });
});

// 取消收藏
problemsRouter.delete("/:id/favorite", optionalAuth, async (req, res) => {
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const id = Number(req.params.id);
  await query("DELETE FROM user_favorites WHERE user_id = ? AND problem_id = ?", [userId, id]);
  res.json({ ok: true, isFavorited: false });
});

// 每日一题
problemsRouter.get("/daily/featured", async (_req, res) => {
  const day = Math.floor(Date.now() / 86400000);
  const rows = await query<ProblemRow>("SELECT * FROM problems WHERE is_hidden = 0 ORDER BY id ASC");
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "No problems" });
    return;
  }
  const daily = rows[day % rows.length];
  res.json(mapProblemRow(daily));
});

// 所有可用标签（仅返回在已发布题目中实际使用的标签，避免孤立标签污染筛选器）
// 用于题目列表页 TAGS 筛选器动态拉取
// 支持可选 difficulty/search 参数：返回筛选后题目中各标签的题目数，使前端 count 随筛选条件更新
problemsRouter.get("/tags/list", async (req, res) => {
  const difficulty = req.query.difficulty as string | undefined;
  const search = req.query.search as string | undefined;

  // 构建筛选条件：已发布题目 + 可选难度/搜索
  const where: string[] = ["p.is_hidden = 0"];
  const params: unknown[] = [];
  if (difficulty) {
    where.push("p.difficulty = ?");
    params.push(difficulty);
  }
  if (search) {
    where.push("(p.title LIKE ? OR p.title_en LIKE ?)");
    const kw = `%${search}%`;
    params.push(kw, kw);
  }
  const whereSql = where.join(" AND ");

  const rows = await query<{ name: string; problem_count: number }>(
    `SELECT t.name, COUNT(DISTINCT p.id) AS problem_count
     FROM tags t
     JOIN problem_tags pt ON pt.tag_id = t.id
     JOIN problems p ON p.id = pt.problem_id
     WHERE ${whereSql}
     GROUP BY t.id, t.name
     HAVING problem_count > 0
     ORDER BY problem_count DESC, t.name ASC`,
    params,
  );
  res.json(rows.map((r) => ({ name: String(r.name), count: Number(r.problem_count) })));
});

// 类型映射：数据库行 -> Problem
function mapProblemRow(row: ProblemRow): Problem {
  const p: Problem = {
    id: Number(row.id),
    title: String(row.title),
    titleEn: String(row.title_en),
    difficulty: row.difficulty as Problem["difficulty"],
    tags: [],
    description: String(row.description),
    inputFormat: String(row.input_format ?? ""),
    outputFormat: String(row.output_format ?? ""),
    samples: typeof row.samples === "string" ? JSON.parse(row.samples as string) : row.samples,
    testCases: typeof row.test_cases === "string" ? JSON.parse(row.test_cases as string) : row.test_cases,
    timeLimit: Number(row.time_limit),
    memoryLimit: Number(row.memory_limit),
    acceptance: Number(row.acceptance),
    totalSubmissions: Number(row.total_submissions),
    acSubmissions: Number(row.ac_submissions),
    hint: row.hint ? String(row.hint) : undefined,
    isHidden: Number(row.is_hidden) === 1,
    avgRating: row.avg_rating !== undefined ? Number(row.avg_rating) : 0,
    ratingCount: row.rating_count !== undefined ? Number(row.rating_count) : 0,
  };
  // 团队归属字段（可选）
  const teamId = (row as any).team_id;
  if (teamId != null) {
    (p as any).teamId = Number(teamId);
    (p as any).teamVisibility = (row as any).team_visibility ?? "public";
  }
  return p;
}
