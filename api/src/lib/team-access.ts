/**
 * 团队访问控制工具
 *
 * 提供资源（题目/讨论/题解/比赛）的团队可见性检查
 * 所有资源共用同一套规则：
 *   - team_visibility = 'public'：所有用户可见（仍受原 is_hidden 规则约束）
 *   - team_visibility = 'team_only'：仅团队成员（active）和管理员可见
 *   - team_id 为 NULL：全局资源，不受团队权限约束
 */
import { query } from "../db.js";

export interface ResourceTeamInfo {
  team_id: number | null;
  team_visibility: "public" | "team_only";
}

export interface UserContext {
  userId: string | null;
  role: string | null;
}

/**
 * 判断用户是否为指定团队的 active 成员
 */
export async function isTeamMemberActive(teamId: number, userId: string): Promise<boolean> {
  const rows = await query<{ status: string }>(
    "SELECT status FROM team_members WHERE team_id = ? AND user_id = ?",
    [teamId, userId],
  );
  return rows[0]?.status === "active";
}

/**
 * 判断用户是否为团队管理员（owner 或 admin）
 */
export async function isTeamManagerActive(teamId: number, userId: string): Promise<boolean> {
  const rows = await query<{ status: string; role: string }>(
    "SELECT status, role FROM team_members WHERE team_id = ? AND user_id = ?",
    [teamId, userId],
  );
  const r = rows[0];
  return r?.status === "active" && (r.role === "owner" || r.role === "admin");
}

/**
 * 通用资源访问权限检查
 * 返回 true 表示用户可以访问该资源
 *
 * 规则：
 *   1. 管理员（admin/problem_setter）可访问所有资源
 *   2. team_id 为 NULL → 全局资源，所有人可见
 *   3. team_visibility = 'public' → 所有人可见
 *   4. team_visibility = 'team_only' → 仅 active 团队成员可见
 */
export async function canAccessResource(
  resource: ResourceTeamInfo,
  user: UserContext,
): Promise<boolean> {
  // 管理员可访问所有资源
  if (user.role === "admin" || user.role === "problem_setter") return true;
  // 全局资源
  if (resource.team_id == null) return true;
  // 公开资源
  if (resource.team_visibility === "public") return true;
  // 仅团队可见：必须登录且为团队成员
  if (!user.userId) return false;
  return isTeamMemberActive(resource.team_id, user.userId);
}

/**
 * 批量过滤：从资源列表中筛选出用户可访问的资源
 * 用于列表查询避免 N+1 查询
 */
export async function filterAccessibleResources<
  T extends ResourceTeamInfo,
>(resources: T[], user: UserContext): Promise<T[]> {
  // 收集需要检查的 team_id（仅 team_only 资源需要检查）
  const teamIdsToCheck = new Set<number>();
  for (const r of resources) {
    if (r.team_id != null && r.team_visibility === "team_only") {
      teamIdsToCheck.add(r.team_id);
    }
  }

  // 用户加入的团队集合（active）
  let userTeams = new Set<number>();
  if (user.userId && teamIdsToCheck.size > 0) {
    const memberRows = await query<{ team_id: number }>(
      `SELECT team_id FROM team_members
       WHERE user_id = ? AND status = 'active'
       AND team_id IN (${[...teamIdsToCheck].map(() => "?").join(",")})`,
      [user.userId, ...teamIdsToCheck],
    );
    userTeams = new Set(memberRows.map((r) => r.team_id));
  }

  const isAdmin = user.role === "admin" || user.role === "problem_setter";
  return resources.filter((r) => {
    if (isAdmin) return true;
    if (r.team_id == null) return true;
    if (r.team_visibility === "public") return true;
    return userTeams.has(r.team_id);
  });
}

/**
 * 构造列表查询的团队过滤 SQL 片段
 *
 * 用于在 SQL 层直接过滤掉用户无权访问的团队私有资源
 * 返回 { clause, params }，clause 为追加到 WHERE 的 AND 条件
 *
 * 规则：
 *   - 管理员：无过滤（返回空 clause）
 *   - 未登录用户：仅看 team_visibility='public' 或 team_id IS NULL
 *   - 登录用户：以上 + 自己加入的团队内的资源
 */
export function buildTeamVisibilityClause(
  tableAlias: string,
  user: UserContext,
): { clause: string; params: unknown[] } {
  const isAdmin = user.role === "admin" || user.role === "problem_setter";
  if (isAdmin) {
    return { clause: "", params: [] };
  }

  const col = tableAlias ? `${tableAlias}.` : "";
  // 公开资源 OR 全局资源
  let clause = ` AND (${col}team_id IS NULL OR ${col}team_visibility = 'public'`;
  const params: unknown[] = [];

  if (user.userId) {
    // 登录用户：加上自己加入的团队
    clause += ` OR ${col}team_id IN (SELECT team_id FROM team_members WHERE user_id = ? AND status = 'active')`;
    params.push(user.userId);
  }
  clause += ")";
  return { clause, params };
}
