import { Router } from "express";
import { query, execute } from "../db.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { recordActivity } from "../services/activity.js";
import type { Contest, ContestStanding, ContestScoringMode } from "../../../src/types/index.js";
import { parsePaging, paginate, type PaginatedResult } from "../lib/pagination.js";
import { buildTeamVisibilityClause, canAccessResource } from "../lib/team-access.js";

export const contestsRouter = Router();

// ============ 计算比赛实时状态（避免 status 字段过期） ============
function getLiveStatus(start: number, end: number): "upcoming" | "ongoing" | "ended" {
  const now = Date.now();
  if (now < start) return "upcoming";
  if (now > end) return "ended";
  return "ongoing";
}

// ============ 比赛列表 ============
contestsRouter.get("/", optionalAuth, async (req, res) => {
  const status = req.query.status as string | undefined;
  const isPaged = req.query.page !== undefined;
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  const teamIdFilter = req.query.teamId ? Number(req.query.teamId) : null;

  let sql = "SELECT * FROM contests WHERE 1=1";
  const params: unknown[] = [];
  if (status) {
    sql += " AND status = ?";
    params.push(status);
  }
  if (teamIdFilter != null) {
    // 显式按团队筛选（团队详情页用）
    sql += " AND team_id = ?";
    params.push(teamIdFilter);
  } else {
    // 默认按团队可见性过滤
    const teamClause = buildTeamVisibilityClause("", { userId: userId ?? null, role: role ?? null });
    sql += teamClause.clause;
    params.push(...teamClause.params);
  }
  sql += " ORDER BY start_time ASC";
  const rows = await query<Contest & Record<string, unknown>>(sql, params);
  const result: Contest[] = [];
  for (const row of rows) {
    const contest = mapContestRow(row);
    const problemRows = await query<{ problem_id: number }>(
      "SELECT problem_id FROM contest_problems WHERE contest_id = ? ORDER BY display_index ASC",
      [contest.id],
    );
    contest.problemIds = problemRows.map((r) => r.problem_id);
    result.push(contest);
  }
  if (!isPaged) {
    res.json(result);
    return;
  }
  const p = parsePaging(req, 12);
  res.json(paginate(result, p) as PaginatedResult<Contest>);
});

// ============ 比赛详情 ============
contestsRouter.get("/:id", optionalAuth, async (req, res) => {
  const id = Number(req.params.id);
  const rows = await query<Contest & Record<string, unknown>>("SELECT * FROM contests WHERE id = ?", [id]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "Contest not found" });
    return;
  }

  // 自动结算：比赛已结束 + 启用 Rating + 未结算 → 触发结算（best-effort，失败不影响详情返回）
  // 注意：这是兜底机制，主流程是 judge-worker 每 60 秒轮询
  const row = rows[0];
  const endTime = Number(row.end_time);
  const ratingEnabled = Number((row as any).rating_enabled ?? 0) === 1;
  const ratingSettled = Number((row as any).rating_settled ?? 0) === 1;
  if (Date.now() > endTime && ratingEnabled && !ratingSettled) {
    try {
      const { settleContest } = await import("../services/contest-rating.js");
      await settleContest(id, false);
    } catch (err) {
      console.warn(`[contests] 自动结算比赛 ${id} 失败:`, (err as Error).message);
    }
    // 重新拉取最新数据以反映结算后的 rating_settled 状态
    const freshRows = await query<Contest & Record<string, unknown>>("SELECT * FROM contests WHERE id = ?", [id]);
    if (freshRows.length > 0) {
      rows[0] = freshRows[0];
    }
  }

  const contest = mapContestRow(rows[0]) as Contest & {
    isRegistered?: boolean;
    virtualStartedAt?: number | null;
  };

  // 附加当前用户的报名状态（含虚拟参与）
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;

  // 团队可见性检查：team_only 比赛仅团队成员/管理员可见
  const teamIdRaw = (rows[0] as any).team_id;
  const teamVisibilityRaw = (rows[0] as any).team_visibility as "public" | "team_only" | undefined;
  if (teamIdRaw != null) {
    const teamId = Number(teamIdRaw);
    const teamVisibility = teamVisibilityRaw ?? "public";
    const canAccess = await canAccessResource(
      { team_id: teamId, team_visibility: teamVisibility },
      { userId: userId ?? null, role: role ?? null },
    );
    if (!canAccess) {
      res.status(403).json({ ok: false, error: "该比赛仅团队成员可访问", code: "TEAM_ONLY" });
      return;
    }
    (contest as any).teamId = teamId;
    (contest as any).teamVisibility = teamVisibility;
  }

  const problemRows = await query<{ problem_id: number }>(
    "SELECT problem_id FROM contest_problems WHERE contest_id = ? ORDER BY display_index ASC",
    [id],
  );
  contest.problemIds = problemRows.map((r) => r.problem_id);

  if (userId) {
    const regRows = await query<{ user_id: string; is_virtual: number; virtual_started_at: number | null }>(
      "SELECT user_id, is_virtual, virtual_started_at FROM contest_registrations WHERE user_id = ? AND contest_id = ?",
      [userId, id],
    );
    contest.isRegistered = regRows.length > 0;
    if (regRows.length > 0) {
      contest.virtualStartedAt = regRows[0].virtual_started_at ?? null;
    } else {
      contest.virtualStartedAt = null;
    }
  } else {
    contest.isRegistered = false;
    contest.virtualStartedAt = null;
  }
  res.json(contest);
});

// ============ 比赛排行榜（真实计算） ============
// 支持 4 种评分模式：ICPC / OI / IOI / CF
// 支持封榜：管理员手动封榜或比赛结束前自动封榜
contestsRouter.get("/:id/standings", optionalAuth, async (req, res) => {
  const id = Number(req.params.id);
  const isPaged = req.query.page !== undefined;
  const isAdmin = (req as any).user?.role === "admin";

  const contestRows = await query<Contest & Record<string, unknown>>("SELECT * FROM contests WHERE id = ?", [id]);
  if (contestRows.length === 0) {
    res.status(404).json({ ok: false, error: "Contest not found" });
    return;
  }
  const contest = mapContestRow(contestRows[0]);
  const startTime = contest.startTime;
  const endTime = contest.endTime;
  const scoringMode = contest.scoringMode ?? "ICPC";
  const penaltyPerWrong = contest.penaltyPerWrong ?? 20;

  // 封榜判断：
  //   1. 手动封榜：is_frozen=1
  //   2. 自动封榜：freeze_minutes_before_end > 0 且当前距结束不足该分钟数
  // 普通用户封榜后只能看到冻结前的提交；管理员可看到全部
  const now = Date.now();
  const freezeMin = contest.freezeMinutesBeforeEnd ?? 0;
  let frozenAt: number | null = null;
  if (Number(contestRows[0].is_frozen) === 1) {
    frozenAt = contestRows[0].frozen_at ? Number(contestRows[0].frozen_at) : now;
  } else if (freezeMin > 0 && now > endTime - freezeMin * 60_000 && now < endTime) {
    frozenAt = endTime - freezeMin * 60_000;
  }
  // 比赛结束后封榜解除（所有人可见最终结果）
  if (now > endTime) {
    frozenAt = null;
  }
  // 管理员永远看到全部
  if (isAdmin) {
    frozenAt = null;
  }

  const problemRows = await query<{ problem_id: number; display_index: number }>(
    "SELECT problem_id, display_index FROM contest_problems WHERE contest_id = ? ORDER BY display_index ASC",
    [id],
  );
  const problemIds = problemRows.map((r) => r.problem_id);
  if (problemIds.length === 0) {
    res.json([]);
    return;
  }

  // 查询所有报名用户（正式 + 虚拟）
  const registrations = await query<{ user_id: string; is_virtual: number; virtual_started_at: number | null }>(
    "SELECT user_id, is_virtual, virtual_started_at FROM contest_registrations WHERE contest_id = ?",
    [id],
  );
  const userIds = registrations.map((r) => r.user_id);
  if (userIds.length === 0) {
    res.json([]);
    return;
  }
  // 用户信息
  const userInfos = await query<{ id: string; username: string; avatar: string; rating: number }>(
    `SELECT id, username, avatar, rating FROM users WHERE id IN (${userIds.map(() => "?").join(",")})`,
    userIds,
  );
  const userInfoMap = new Map(userInfos.map((u) => [u.id, u]));

  // 查询比赛期间所有提交
  // 注意：submissions 的 created_at 应在 [比赛开始, 比赛结束] 区间内
  // 虚拟参与用户使用 virtual_started_at 替代 startTime
  const submissions = await query<{
    id: string; user_id: string; problem_id: number; status: string; created_at: number; passed_cases: number; total_cases: number; score: number;
  }>(
    `SELECT id, user_id, problem_id, status, created_at, passed_cases, total_cases, score
     FROM submissions
     WHERE contest_id = ? AND created_at >= ? AND created_at <= ?
     ORDER BY created_at ASC`,
    [id, startTime, endTime + 24 * 3600 * 1000], // 含一天的缓冲，避免虚拟参与用户越界
  );

  // 按用户分组：每题的提交历史
  type SubRow = { id: string; status: string; created_at: number; passed_cases: number; total_cases: number; score: number; problem_id: number };
  const userProblemSubs = new Map<string, Map<number, SubRow[]>>(); // userId -> (problemId -> submissions[])
  for (const s of submissions) {
    if (!userInfoMap.has(s.user_id)) continue; // 跳过未报名用户
    // 过滤封榜后的提交（仅对非管理员）
    if (frozenAt !== null && Number(s.created_at) > frozenAt) continue;
    // 虚拟用户：只统计其 virtual_started_at 之后的提交
    const reg = registrations.find((r) => r.user_id === s.user_id);
    if (reg && Number(reg.is_virtual) === 1 && reg.virtual_started_at) {
      if (Number(s.created_at) < Number(reg.virtual_started_at)) continue;
    }
    if (!userProblemSubs.has(s.user_id)) {
      userProblemSubs.set(s.user_id, new Map());
    }
    const pmap = userProblemSubs.get(s.user_id)!;
    if (!pmap.has(s.problem_id)) {
      pmap.set(s.problem_id, []);
    }
    pmap.get(s.problem_id)!.push({
      id: s.id,
      status: s.status,
      created_at: Number(s.created_at),
      passed_cases: Number(s.passed_cases),
      total_cases: Number(s.total_cases),
      score: Number(s.score ?? 0),
      problem_id: s.problem_id,
    });
  }

  // 计算每个用户的题目状态
  const standingsRaw = registrations.map((reg): ContestStanding | null => {
    const info = userInfoMap.get(reg.user_id);
    if (!info) return null;
    const isVirtual = Number(reg.is_virtual) === 1;
    // 虚拟用户的有效开始时间
    const effStart = isVirtual && reg.virtual_started_at ? Number(reg.virtual_started_at) : startTime;
    const pmap = userProblemSubs.get(reg.user_id) ?? new Map<number, SubRow[]>();
    const problems = problemIds.map((pid) => {
      const subs = pmap.get(pid) ?? [];
      return computeProblemState(pid, subs, effStart, scoringMode);
    });
    // 计算总分
    let solved = 0;
    let penalty = 0;
    let totalScore = 0;
    for (const p of problems) {
      if (p.status === "AC") solved++;
      if (p.acTime !== undefined) {
        penalty += p.acTime * 60; // 分钟 → 秒
        penalty += (p.attempts - 1) * penaltyPerWrong * 60;
      }
      if (p.score !== undefined) totalScore += p.score;
    }
    return {
      rank: 0,
      username: info.username,
      avatar: info.avatar,
      rating: Number(info.rating),
      solved,
      penalty,
      score: totalScore,
      isVirtual,
      problems,
    };
  });
  const standings: ContestStanding[] = standingsRaw.filter((s): s is ContestStanding => s !== null);

  // 排序
  if (scoringMode === "ICPC") {
    standings.sort((a, b) => {
      if (a.solved !== b.solved) return b.solved - a.solved;
      return a.penalty - b.penalty;
    });
  } else {
    // OI / IOI / CF：按总分降序，同分按 penalty（最大耗时）升序
    standings.sort((a, b) => {
      if ((b.score ?? 0) !== (a.score ?? 0)) return (b.score ?? 0) - (a.score ?? 0);
      return a.penalty - b.penalty;
    });
  }
  // 排名（虚拟用户单独排名，不挤占正式用户名次）
  let formalRank = 0;
  let virtualRank = 0;
  for (const s of standings) {
    if (s.isVirtual) {
      virtualRank++;
      s.rank = virtualRank;
    } else {
      formalRank++;
      s.rank = formalRank;
    }
  }

  // First blood 标记（每题最快 AC 的用户）
  for (const pid of problemIds) {
    let earliest: { user_id: string; acTime: number } | null = null;
    for (const [userId, pmap] of userProblemSubs.entries()) {
      const subs = pmap.get(pid) ?? [];
      const ac = subs.find((s) => s.status === "AC");
      if (ac) {
        const reg = registrations.find((r) => r.user_id === userId);
        const effStart = reg && Number(reg.is_virtual) === 1 && reg.virtual_started_at
          ? Number(reg.virtual_started_at)
          : startTime;
        const acTimeMin = Math.floor((ac.created_at - effStart) / 60000);
        if (earliest === null || acTimeMin < earliest.acTime) {
          earliest = { user_id: userId, acTime: acTimeMin };
        }
      }
    }
    if (earliest) {
      const s = standings.find((x) => x.username === userInfoMap.get(earliest!.user_id)?.username);
      const p = s?.problems.find((x) => x.problemId === pid);
      if (p) p.isFirstBlood = true;
    }
  }

  if (!isPaged) {
    res.json(standings);
    return;
  }
  const p = parsePaging(req, 50);
  res.json(paginate(standings, p) as PaginatedResult<ContestStanding>);
});

// 计算单题在指定评分模式下的状态
function computeProblemState(
  problemId: number,
  subs: { id: string; status: string; created_at: number; passed_cases: number; total_cases: number; score: number }[],
  effStart: number,
  scoringMode: ContestScoringMode,
): ContestStanding["problems"][number] {
  if (subs.length === 0) {
    return {
      problemId,
      status: "Untouched",
      attempts: 0,
    };
  }
  const attempts = subs.length;
  // ICPC 模式：以第一次 AC 为准，AC 后续提交不计
  if (scoringMode === "ICPC") {
    const firstAc = subs.find((s) => s.status === "AC");
    if (firstAc) {
      const acTime = Math.floor((firstAc.created_at - effStart) / 60000);
      return {
        problemId,
        status: "AC",
        attempts,
        acTime,
        isFirstBlood: false,
      };
    }
    return { problemId, status: "WA", attempts };
  }
  // OI 模式：取最高分
  if (scoringMode === "OI") {
    let bestScore = 0;
    let bestAcTime: number | undefined;
    for (const s of subs) {
      const sc = s.score || (s.status === "AC" ? 100 : (s.total_cases > 0 ? Math.round((s.passed_cases / s.total_cases) * 100) : 0));
      if (sc > bestScore) {
        bestScore = sc;
        bestAcTime = Math.floor((s.created_at - effStart) / 60000);
      }
    }
    return {
      problemId,
      status: bestScore >= 100 ? "AC" : bestScore > 0 ? "WA" : "WA",
      attempts,
      acTime: bestAcTime,
      score: bestScore,
    };
  }
  // IOI 模式：取最后一次提交的分数
  if (scoringMode === "IOI") {
    const last = subs[subs.length - 1];
    const sc = last.score || (last.status === "AC" ? 100 : (last.total_cases > 0 ? Math.round((last.passed_cases / last.total_cases) * 100) : 0));
    return {
      problemId,
      status: sc >= 100 ? "AC" : "WA",
      attempts,
      acTime: Math.floor((last.created_at - effStart) / 60000),
      score: sc,
    };
  }
  // CF 模式：按 AC 时间衰减，错误扣分
  if (scoringMode === "CF") {
    const firstAc = subs.find((s) => s.status === "AC");
    if (firstAc) {
      const acTime = Math.floor((firstAc.created_at - effStart) / 60000);
      // CF 公式：max(0.3 *满分, 满分 - 满分 * acTime / (比赛总分钟数))
      // 简化：直接按 acTime 衰减，每分钟扣 1 分
      const contestTotalMin = 180; // 默认 180 分钟，由前端覆盖
      const maxScore = 100;
      const score = Math.max(30, Math.round(maxScore - (acTime / contestTotalMin) * maxScore));
      // 错误提交扣分：每次 -10 分
      const wrongCount = subs.filter((s) => s.status !== "AC").length;
      const finalScore = Math.max(0, score - wrongCount * 10);
      return {
        problemId,
        status: "AC",
        attempts,
        acTime,
        score: finalScore,
      };
    }
    return { problemId, status: "WA", attempts };
  }
  // 默认（不应到达）
  return { problemId, status: "Untouched", attempts };
}

// ============ 比赛报名 ============
// 业务规则：
//   - upcoming / ongoing 可报名；ended 禁止报名
//   - 重复报名视为成功（幂等）
//   - team_only 比赛仅团队成员可报名
contestsRouter.post("/:id/register", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const userId = (req as any).user?.id as string | undefined;
  const role = (req as any).user?.role as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const contestRows = await query<{ start_time: number; end_time: number; status: string; allow_virtual: number; team_id: number | null; team_visibility: string }>(
    "SELECT start_time, end_time, status, allow_virtual, team_id, team_visibility FROM contests WHERE id = ?",
    [id],
  );
  if (contestRows.length === 0) {
    res.status(404).json({ ok: false, error: "比赛不存在" });
    return;
  }
  const contest = contestRows[0];
  // 团队可见性检查
  if (contest.team_id != null) {
    const canAccess = await canAccessResource(
      { team_id: Number(contest.team_id), team_visibility: contest.team_visibility as "public" | "team_only" },
      { userId, role: role ?? null },
    );
    if (!canAccess) {
      res.status(403).json({ ok: false, error: "该比赛仅团队成员可报名", code: "TEAM_ONLY" });
      return;
    }
  }
  const now = Date.now();
  const liveStatus = getLiveStatus(Number(contest.start_time), Number(contest.end_time));
  if (liveStatus === "ended") {
    res.status(403).json({
      ok: false,
      error: "比赛已结束，无法报名",
      liveStatus,
    });
    return;
  }
  // 已报名则幂等返回
  const existing = await query<{ user_id: string; is_virtual: number }>(
    "SELECT user_id, is_virtual FROM contest_registrations WHERE user_id = ? AND contest_id = ?",
    [userId, id],
  );
  if (existing.length > 0) {
    res.json({ ok: true, isRegistered: true, alreadyRegistered: true, liveStatus, isVirtual: Number(existing[0].is_virtual) === 1 });
    return;
  }
  await execute(
    "INSERT INTO contest_registrations (user_id, contest_id, registered_at, is_virtual, virtual_started_at) VALUES (?, ?, ?, 0, NULL)",
    [userId, id, now],
  );
  await execute("UPDATE contests SET participants = participants + 1 WHERE id = ?", [id]);
  await recordActivity(userId, "REGISTER_CONTEST", String(id));
  res.json({ ok: true, isRegistered: true, liveStatus, isVirtual: false });
});

// ============ 虚拟参与 ============
// 仅当比赛 allow_virtual=1 且已结束时可发起虚拟参与
contestsRouter.post("/:id/virtual", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const userId = (req as any).user?.id as string | undefined;
  if (!userId) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  const contestRows = await query<{ start_time: number; end_time: number; allow_virtual: number; status: string }>(
    "SELECT start_time, end_time, allow_virtual, status FROM contests WHERE id = ?",
    [id],
  );
  if (contestRows.length === 0) {
    res.status(404).json({ ok: false, error: "比赛不存在" });
    return;
  }
  const c = contestRows[0];
  if (Number(c.allow_virtual) !== 1) {
    res.status(403).json({ ok: false, error: "该比赛不允许虚拟参与" });
    return;
  }
  const liveStatus = getLiveStatus(Number(c.start_time), Number(c.end_time));
  if (liveStatus !== "ended") {
    res.status(403).json({ ok: false, error: "比赛未结束，无法虚拟参与（请正常报名）", liveStatus });
    return;
  }
  // 检查是否已报名（正式或虚拟）
  const existing = await query<{ user_id: string; is_virtual: number; virtual_started_at: number | null }>(
    "SELECT user_id, is_virtual, virtual_started_at FROM contest_registrations WHERE user_id = ? AND contest_id = ?",
    [userId, id],
  );
  if (existing.length > 0) {
    if (Number(existing[0].is_virtual) === 1 && existing[0].virtual_started_at) {
      // 已开始虚拟参与
      res.json({ ok: true, virtualStartedAt: Number(existing[0].virtual_started_at), alreadyStarted: true });
      return;
    }
    // 已正式报名
    res.status(400).json({ ok: false, error: "您已正式报名该比赛，无需虚拟参与" });
    return;
  }
  // 创建虚拟参与记录
  const now = Date.now();
  await execute(
    "INSERT INTO contest_registrations (user_id, contest_id, registered_at, is_virtual, virtual_started_at) VALUES (?, ?, ?, 1, ?)",
    [userId, id, now, now],
  );
  await execute("UPDATE contests SET participants = participants + 1 WHERE id = ?", [id]);
  res.json({ ok: true, virtualStartedAt: now });
});

function mapContestRow(row: Contest & Record<string, unknown>): Contest {
  const startTime = Number(row.start_time);
  const endTime = Number(row.end_time);
  const liveStatus = getLiveStatus(startTime, endTime);
  return {
    id: Number(row.id),
    title: String(row.title),
    description: String(row.description ?? ""),
    startTime,
    endTime,
    status: liveStatus,
    problemIds: [],
    participants: Number(row.participants),
    organizer: String(row.organizer),
    type: row.type as "Rated" | "Unrated" | "Practice",
    accentColor: (row.accent_color as "lime" | "magenta" | "flame" | "aqua") ?? "lime",
    scoringMode: (row.scoring_mode as ContestScoringMode) ?? "ICPC",
    penaltyPerWrong: Number(row.penalty_per_wrong ?? 20),
    isFrozen: Number(row.is_frozen ?? 0) === 1,
    frozenAt: row.frozen_at ? Number(row.frozen_at) : null,
    freezeMinutesBeforeEnd: Number(row.freeze_minutes_before_end ?? 0),
    allowVirtual: Number(row.allow_virtual ?? 1) === 1,
    // Rating 结算策略（管理员配置）
    ratingEnabled: Number(row.rating_enabled ?? 0) === 1,
    ratingKFactor: Number(row.rating_k_factor ?? 32),
    ratingAllowLoss: Number(row.rating_allow_loss ?? 1) === 1,
    ratingMinGain: Number(row.rating_min_gain ?? 0),
    ratingMaxGain: Number(row.rating_max_gain ?? 200),
    ratingMaxLoss: Number(row.rating_max_loss ?? 100),
    ratingSettled: Number(row.rating_settled ?? 0) === 1,
    ratingSettledAt: row.rating_settled_at ? Number(row.rating_settled_at) : null,
    // 防作弊开关（默认开启）
    anticheatEnabled: Number(row.anticheat_enabled ?? 1) === 1,
  };
}
