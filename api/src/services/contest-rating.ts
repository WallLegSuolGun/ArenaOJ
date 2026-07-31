/**
 * 比赛 Rating 结算服务
 *
 * 设计思路：
 *   OJ 比赛是多人在同一题集上竞技，没有 1v1 对手概念。
 *   采用 Elo 多人扩展模型：
 *     1. 用参赛者现有 Rating 计算预期胜场（sum of 1/(1+10^((other-mine)/400)))
 *     2. 实际胜场 = N - rank（第 1 名胜过其他所有人）
 *     3. Delta = K * (actualWins - expectedWins)
 *
 * 结算策略由管理员在比赛创建/编辑时配置：
 *   - ratingEnabled: 是否启用结算（练习赛可关闭）
 *   - ratingKFactor: K 因子（变化幅度，默认 32）
 *   - ratingAllowLoss: 是否允许扣减（友好模式只奖不罚）
 *   - ratingMinGain: 最小奖励（友好模式下保底）
 *   - ratingMaxGain / ratingMaxLoss: 单次上下限
 *
 * 触发时机：
 *   1. GET /api/contests/:id 返回时，若比赛已结束且未结算 → 自动结算
 *   2. judge-worker 每 60 秒轮询一次 ended 未结算比赛
 *   3. 管理员可手动触发 POST /api/admin/contests/:id/settle
 *
 * 防重复结算：
 *   contests.rating_settled 列，0 = 未结算，1 = 已结算
 *   结算成功后置 1，再次调用 settleContest 会直接返回 skip
 */
import { query, execute } from "../db.js";
import { recordActivity } from "./activity.js";

// 管理员配置的结算策略（从 contests 表读取）
interface RatingPolicy {
  ratingEnabled: boolean;
  kFactor: number;
  allowLoss: boolean;
  minGain: number;
  maxGain: number;
  maxLoss: number;
}

const DEFAULT_POLICY: RatingPolicy = {
  ratingEnabled: false,
  kFactor: 32,
  allowLoss: true,
  minGain: 0,
  maxGain: 200,
  maxLoss: 100,
};

/**
 * 计算单人 Rating 变化（Elo 多人扩展 + 管理员策略）
 *
 * @param userRating 当前用户 Rating
 * @param allRatings 所有正式参赛者的当前 Rating（含自己）
 * @param actualRank 实际名次（1-indexed）
 * @param policy 管理员配置的结算策略
 * @returns Delta（可正可负）
 */
export function computeContestRatingDelta(
  userRating: number,
  allRatings: number[],
  actualRank: number,
  policy: RatingPolicy,
): number {
  const total = allRatings.length;
  if (total <= 1) {
    // 只有 1 人：按"完成比赛"奖励最小增益
    return policy.allowLoss ? 0 : Math.max(0, policy.minGain);
  }

  // 预期胜场：对每个其他参赛者，计算胜率之和
  // 胜率公式：1 / (1 + 10^((other - mine) / 400))
  let expectedWins = 0;
  for (const other of allRatings) {
    if (other === userRating) continue; // 跳过自己（仅当 Rating 完全相同时）
    expectedWins += 1 / (1 + Math.pow(10, (other - userRating) / 400));
  }

  // 实际胜场：第 1 名胜过 N-1 人，第 R 名胜过 N-R 人
  const actualWins = total - actualRank;

  // Delta = K * (actual - expected)
  const K = policy.kFactor;
  let delta = Math.round(K * (actualWins - expectedWins));

  // 应用管理员策略
  if (!policy.allowLoss && delta < 0) {
    // 友好模式：表现差也不扣，至少给最小奖励
    delta = Math.max(0, policy.minGain);
  }

  // 上下限
  if (delta > policy.maxGain) delta = policy.maxGain;
  if (delta < -policy.maxLoss) delta = -policy.maxLoss;

  return delta;
}

/**
 * 结算单场比赛的 Rating
 *
 * 流程：
 *   1. 检查比赛是否已结束（end_time < now）
 *   2. 检查是否启用结算（rating_enabled = 1）
 *   3. 检查是否已结算过（rating_settled = 1 → skip）
 *   4. 拉取所有正式（非虚拟）参赛者及其当前 Rating
 *   5. 计算比赛排名（按 ICPC/OI/IOI/CF 排序）
 *   6. 对每个参赛者按策略计算 Delta，更新 rating 和 max_rating
 *   7. 记录 REGISTER_CONTEST 动态（含 rank、delta、solved）
 *   8. 标记 rating_settled = 1，记录结算时间
 *
 * @param contestId 比赛 ID
 * @param force 是否强制重新结算（管理员手动触发时为 true）
 * @returns { settled: boolean; participants: number; skipped?: string }
 */
export async function settleContest(
  contestId: number,
  force = false,
): Promise<{ settled: boolean; participants: number; skipped?: string }> {
  // 1. 读取比赛信息 + 结算策略
  const contestRows = await query<{
    id: number;
    end_time: number;
    status: string;
    scoring_mode: string;
    penalty_per_wrong: number;
    rating_enabled: number;
    rating_k_factor: number;
    rating_allow_loss: number;
    rating_min_gain: number;
    rating_max_gain: number;
    rating_max_loss: number;
    rating_settled: number;
  }>(
    `SELECT id, end_time, status, scoring_mode, penalty_per_wrong,
            rating_enabled, rating_k_factor, rating_allow_loss, rating_min_gain,
            rating_max_gain, rating_max_loss, rating_settled
     FROM contests WHERE id = ?`,
    [contestId],
  );
  if (contestRows.length === 0) {
    return { settled: false, participants: 0, skipped: "contest_not_found" };
  }
  const contest = contestRows[0];
  const endTime = Number(contest.end_time);
  const now = Date.now();

  // 2. 检查比赛是否已结束
  if (now < endTime) {
    return { settled: false, participants: 0, skipped: "contest_not_ended" };
  }

  // 3. 检查是否启用结算
  if (Number(contest.rating_enabled) !== 1) {
    return { settled: false, participants: 0, skipped: "rating_disabled" };
  }

  // 4. 检查是否已结算过
  if (Number(contest.rating_settled) === 1 && !force) {
    return { settled: false, participants: 0, skipped: "already_settled" };
  }

  // 组装策略对象
  const policy: RatingPolicy = {
    ratingEnabled: Number(contest.rating_enabled) === 1,
    kFactor: Number(contest.rating_k_factor ?? DEFAULT_POLICY.kFactor),
    allowLoss: Number(contest.rating_allow_loss ?? 1) === 1,
    minGain: Number(contest.rating_min_gain ?? DEFAULT_POLICY.minGain),
    maxGain: Number(contest.rating_max_gain ?? DEFAULT_POLICY.maxGain),
    maxLoss: Number(contest.rating_max_loss ?? DEFAULT_POLICY.maxLoss),
  };

  const scoringMode = String(contest.scoring_mode || "ICPC");
  const penaltyPerWrong = Number(contest.penalty_per_wrong ?? 20) * 60 * 1000; // 分钟 → 毫秒

  // 5. 拉取所有正式参赛者（非虚拟）
  const registrations = await query<{ user_id: string }>(
    `SELECT user_id FROM contest_registrations WHERE contest_id = ? AND is_virtual = 0`,
    [contestId],
  );
  if (registrations.length === 0) {
    // 没人参加，直接标记已结算
    await execute(
      "UPDATE contests SET rating_settled = 1, rating_settled_at = ? WHERE id = ?",
      [now, contestId],
    );
    return { settled: true, participants: 0 };
  }

  const userIds = registrations.map((r) => r.user_id);

  // 6. 拉取参赛者当前 Rating
  const userRows = await query<{ id: string; username: string; rating: number; max_rating: number }>(
    `SELECT id, username, rating, max_rating FROM users WHERE id IN (${userIds.map(() => "?").join(",")})`,
    userIds,
  );
  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const allRatings = userRows.map((u) => Number(u.rating ?? 0));

  // 7. 拉取比赛期间的提交记录
  const contestTimeRows = await query<{ start_time: number }>(
    "SELECT start_time FROM contests WHERE id = ?",
    [contestId],
  );
  const startTime = Number(contestTimeRows[0]?.start_time ?? 0);

  const submissions = await query<{
    user_id: string;
    problem_id: number;
    status: string;
    created_at: number;
  }>(
    `SELECT user_id, problem_id, status, created_at FROM submissions
     WHERE contest_id = ? AND user_id IN (${userIds.map(() => "?").join(",")})
       AND created_at >= ? AND created_at <= ?
     ORDER BY created_at ASC`,
    [contestId, ...userIds, startTime, endTime],
  );

  // 8. 按用户分组提交，计算每人每题的状态
  type ProblemState = {
    solved: boolean;
    attempts: number;
    acTime: number | null;
    score: number;
  };

  const userSubsMap = new Map<string, Map<number, typeof submissions>>();
  for (const s of submissions) {
    if (!userSubsMap.has(s.user_id)) userSubsMap.set(s.user_id, new Map());
    const pm = userSubsMap.get(s.user_id)!;
    if (!pm.has(s.problem_id)) pm.set(s.problem_id, []);
    pm.get(s.problem_id)!.push(s);
  }

  function computeProblemState(
    subs: typeof submissions,
    scoringMode: string,
  ): ProblemState {
    if (subs.length === 0) {
      return { solved: false, attempts: 0, acTime: null, score: 0 };
    }

    let attempts = subs.length;
    let acTime: number | null = null;
    let solved = false;
    let bestScore = 0;
    let lastScore = 0;

    for (const s of subs) {
      if (s.status === "AC" && !solved) {
        solved = true;
        acTime = Number(s.created_at);
      }
      const subScore = s.status === "AC" ? 100 : 0;
      if (subScore > bestScore) bestScore = subScore;
      lastScore = subScore;
    }

    let score = 0;
    if (scoringMode === "OI") score = bestScore;
    else if (scoringMode === "IOI") score = lastScore;
    else if (scoringMode === "CF") {
      if (solved && acTime !== null) {
        const elapsedMin = (acTime - startTime) / 60000;
        score = Math.max(0, Math.round(100 - elapsedMin * 0.5));
      }
    } else if (scoringMode === "ICPC") {
      score = solved ? 1 : 0;
    }

    return { solved, attempts, acTime, score };
  }

  // 9. 计算每个参赛者的总成绩
  type ParticipantScore = {
    userId: string;
    solved: number;
    penalty: number;
    score: number;
  };
  const scores: ParticipantScore[] = [];
  for (const userId of userIds) {
    const pm = userSubsMap.get(userId) ?? new Map();
    let solvedCount = 0;
    let penalty = 0;
    let totalScore = 0;
    for (const [, subs] of pm) {
      const ps = computeProblemState(subs, scoringMode);
      if (ps.solved) {
        solvedCount++;
        if (ps.acTime !== null) {
          penalty += (ps.acTime - startTime) + (ps.attempts - 1) * penaltyPerWrong;
        }
      }
      totalScore += ps.score;
    }
    scores.push({ userId, solved: solvedCount, penalty, score: totalScore });
  }

  // 10. 排序计算排名
  if (scoringMode === "ICPC") {
    scores.sort((a, b) => {
      if (a.solved !== b.solved) return b.solved - a.solved;
      return a.penalty - b.penalty;
    });
  } else {
    scores.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.penalty - b.penalty;
    });
  }

  // 11. 计算每个参赛者的 Delta 并更新 Rating
  let settledCount = 0;
  for (let i = 0; i < scores.length; i++) {
    const score = scores[i];
    const user = userMap.get(score.userId);
    if (!user) continue;

    const rank = i + 1;
    const currentRating = Number(user.rating ?? 0);
    const currentMax = Number(user.max_rating ?? 0);

    const delta = computeContestRatingDelta(currentRating, allRatings, rank, policy);
    const newRating = Math.max(0, currentRating + delta); // Rating 不能为负
    const newMax = Math.max(currentMax, newRating);

    await execute(
      "UPDATE users SET rating = ?, max_rating = ? WHERE id = ?",
      [newRating, newMax, score.userId],
    );

    // 记录结算动态（best-effort）
    try {
      await recordActivity(score.userId, "REGISTER_CONTEST", String(contestId), {
        contestId,
        rank,
        totalParticipants: scores.length,
        solved: score.solved,
        score: score.score,
        ratingDelta: delta,
        newRating,
        settled: true,
      });
    } catch (err) {
      console.warn(`[contest-rating] 记录结算动态失败 user=${score.userId}:`, (err as Error).message);
    }

    settledCount++;
  }

  // 12. 标记比赛已结算
  await execute(
    "UPDATE contests SET rating_settled = 1, rating_settled_at = ? WHERE id = ?",
    [now, contestId],
  );

  console.log(
    `[contest-rating] 比赛 ${contestId} 结算完成：${settledCount}/${scores.length} 人，` +
    `策略：K=${policy.kFactor} allowLoss=${policy.allowLoss} minGain=${policy.minGain} ` +
    `maxGain=${policy.maxGain} maxLoss=${policy.maxLoss}`,
  );

  return { settled: true, participants: settledCount };
}

/**
 * 扫描所有已结束但未结算的比赛（仅 rating_enabled=1），逐个结算
 * 用于 judge-worker 轮询调用
 *
 * @returns 结算的比赛数量
 */
export async function settleEndedContests(): Promise<number> {
  const now = Date.now();
  const pendingContests = await query<{ id: number }>(
    `SELECT id FROM contests
     WHERE end_time < ? AND rating_enabled = 1 AND rating_settled = 0
     ORDER BY end_time ASC
     LIMIT 50`,
    [now],
  );

  let count = 0;
  for (const c of pendingContests) {
    try {
      const result = await settleContest(Number(c.id));
      if (result.settled) count++;
    } catch (err) {
      console.error(`[contest-rating] 结算比赛 ${c.id} 失败:`, (err as Error).message);
    }
  }
  return count;
}
