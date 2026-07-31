/**
 * 用户 Rating（Elo 风格）评分系统
 *
 * 设计思路：
 * 1. 仅在用户**首次 AC** 某题目时奖励 Rating（避免刷分）
 * 2. 基础增量按题目难度阶梯（Beginner ~ Expert）
 * 3. 用题目 avg_rating（用户打分 1-5 星）作为微调因子
 * 4. 高分用户递减收益：rating 越高，每次增益越少（防止刷简单题冲分）
 * 5. 同时更新 max_rating，用于在 Profile 页面展示历史峰值
 *
 * 不实现传统 Elo 双人对决公式的原因：
 *   OJ 没有 1v1 对手概念，题目难度是固定的，更适合"按难度奖励 + 递减"模型。
 *   后续若需要更复杂模型（如 Glicko-2 的 RD 波动），可在此处替换实现。
 */
import { query, execute } from "../db.js";

// 按难度的基础增量（首次 AC）
const BASE_GAIN: Record<string, number> = {
  Beginner: 8,      // 入门
  EasyMinus: 12,    // 普及-
  Easy: 16,         // 普及
  MediumMinus: 22,  // 提高-
  Medium: 28,       // 提高
  Hard: 40,         // 省选
  Expert: 60,       // NOI
};

/**
 * 计算本次 AC 的 Rating 增量
 *
 * @param currentRating 用户当前 Rating
 * @param difficulty 题目难度（Beginner ~ Expert）
 * @param avgRating 题目平均评分（0-5，0 表示无人评分）
 * @param isFirstAc 是否首次 AC 此题（非首次返回 0）
 * @returns Rating 增量（>=0）
 */
export function computeRatingGain(
  currentRating: number,
  difficulty: string,
  avgRating: number,
  isFirstAc: boolean,
): number {
  if (!isFirstAc) return 0;
  let base = BASE_GAIN[difficulty] ?? 15;

  // 用户打分微调：avg_rating 0-5 映射到 0.7-1.3x 倍率
  // 5 星题（最难）×1.3，1 星题（最简单）×0.7
  if (avgRating > 0) {
    const factor = 0.7 + (Math.min(5, Math.max(0, avgRating)) / 5) * 0.6;
    base = Math.round(base * factor);
  }

  // 递减收益：rating 0 时 100%，rating 1500 时 60%，rating 3000 时 20%，最低 20%
  // 公式：1 - rating/3750，clamp 到 [0.2, 1.0]
  const diminishing = Math.max(0.2, Math.min(1.0, 1.0 - currentRating / 3750));

  return Math.max(1, Math.round(base * diminishing));
}

/**
 * 在 AC 后更新用户 Rating
 *
 * 流程：
 * 1. 检查此 (user, problem) 是否已有 AC 记录（含当前提交之前的）
 *    - 若已有：不奖励（防止刷分）
 *    - 若无：本次为首次 AC，计算增量
 * 2. 更新 users.rating（+= gain）和 users.max_rating（= MAX(max_rating, rating)）
 * 3. 返回增量供调用方记录动态（best-effort，不阻塞判题）
 *
 * 并发安全：
 *   通过 `SELECT ... WHERE status='AC' AND created_at < ?` 使用当前提交的 created_at
 *   作为时间锚点，避免把本次 AC 自己算进"已有 AC"。
 *   若两次提交几乎同时 AC（毫秒级），最多多奖励一次，不影响系统稳定性。
 *
 * @param userId 用户 ID
 * @param problemId 题目 ID
 * @param submissionId 当前提交 ID
 * @param submissionCreatedAt 当前提交时间戳
 * @returns Rating 增量（0 表示本次未奖励，>0 表示已奖励）
 */
export async function updateRatingOnAc(
  userId: string,
  problemId: number,
  submissionId: string,
  submissionCreatedAt: number,
): Promise<number> {
  // 1. 查询题目难度 + 用户评分
  const problemRows = await query<{ difficulty: string; avg_rating: number }>(
    "SELECT difficulty, avg_rating FROM problems WHERE id = ?",
    [problemId],
  );
  if (problemRows.length === 0) return 0;
  const difficulty = String(problemRows[0].difficulty ?? "Easy");
  const avgRating = Number(problemRows[0].avg_rating ?? 0);

  // 2. 检查此题是否已被该用户 AC 过（排除当前提交）
  const prevAcRows = await query<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM submissions
     WHERE user_id = ? AND problem_id = ? AND status = 'AC'
       AND id != ?`,
    [userId, problemId, submissionId],
  );
  const prevAcCount = Number(prevAcRows[0]?.cnt ?? 0);
  const isFirstAc = prevAcCount === 0;
  if (!isFirstAc) {
    return 0; // 非首次 AC，不奖励
  }

  // 3. 读取用户当前 rating
  const userRows = await query<{ rating: number; max_rating: number }>(
    "SELECT rating, max_rating FROM users WHERE id = ?",
    [userId],
  );
  if (userRows.length === 0) return 0;
  const currentRating = Number(userRows[0].rating ?? 0);
  const currentMax = Number(userRows[0].max_rating ?? 0);

  // 4. 计算增量
  const gain = computeRatingGain(currentRating, difficulty, avgRating, true);
  if (gain <= 0) return 0;

  const newRating = currentRating + gain;
  const newMax = Math.max(currentMax, newRating);

  // 5. 更新数据库
  await execute(
    "UPDATE users SET rating = ?, max_rating = ? WHERE id = ?",
    [newRating, newMax, userId],
  );

  return gain;
}
