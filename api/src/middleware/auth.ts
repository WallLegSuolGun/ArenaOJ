import jwt, { type Secret } from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { query } from "../db.js";

export interface UserPayload {
  id: string;
  username: string;
  role: string;
}

// ============ 用户角色实时校验（带短缓存） ============
// 解决"封禁不立即生效"问题：JWT 中的 role 是签发时的快照，
// 管理员封禁用户后，用户的旧 JWT 里 role 还是 "user"，中间件不会拦截。
// 这里对每个请求查库验证最新 role（10 秒缓存，平衡性能和实时性）。
// admin 中间件已有类似机制（30 秒缓存），这里独立维护普通用户的缓存。
const userRoleCache = new Map<string, { role: string; expireAt: number }>();
const USER_ROLE_CACHE_TTL_MS = 10_000; // 10 秒缓存

async function fetchRoleFromDb(userId: string): Promise<string> {
  const now = Date.now();
  const cached = userRoleCache.get(userId);
  if (cached && cached.expireAt > now) {
    return cached.role;
  }
  const rows = await query<{ role: string }>("SELECT role FROM users WHERE id = ?", [userId]);
  const role = rows.length > 0 ? String(rows[0].role) : "user";
  userRoleCache.set(userId, { role, expireAt: now + USER_ROLE_CACHE_TTL_MS });
  return role;
}

// 当管理员调整用户角色后调用，立即清除缓存让封禁/解封立即生效
export function invalidateUserRoleCache(userId: string): void {
  userRoleCache.delete(userId);
}

// 普通用户鉴权中间件（必须登录）
// 实时查库验证 role，封禁立即生效（无需用户重新登录）
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ ok: false, error: "未登录" });
    return;
  }
  try {
    const token = auth.slice(7);
    const payload = jwt.verify(token, process.env.JWT_SECRET as Secret) as UserPayload;
    (req as any).user = payload;
    // 实时查库验证最新 role（带 10 秒缓存）
    // 这样管理员封禁用户后，用户即使持有旧 JWT 也会在 10 秒内被拦截
    Promise.resolve(fetchRoleFromDb(payload.id)).then((dbRole) => {
      // 用数据库的最新 role 覆盖 JWT 中的快照
      (req as any).user.role = dbRole;
      // 封禁用户禁止调用任何需要登录的接口（仅允许 /api/auth/me 用于查看状态）
      if (dbRole === "banned" && !req.path.endsWith("/auth/me")) {
        res.status(403).json({ ok: false, error: "账号已被封禁", code: "BANNED" });
        return;
      }
      next();
    }).catch((err) => {
      console.error("[requireAuth] 角色校验失败:", err);
      // 查库失败时降级：信任 JWT 中的 role（避免数据库抖动导致全员无法访问）
      if (payload.role === "banned" && !req.path.endsWith("/auth/me")) {
        res.status(403).json({ ok: false, error: "账号已被封禁", code: "BANNED" });
        return;
      }
      next();
    });
  } catch {
    res.status(401).json({ ok: false, error: "Token 无效" });
  }
}

// 可选鉴权（登录了就附加 user，没登录也放行）
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    next();
    return;
  }
  try {
    const token = auth.slice(7);
    const payload = jwt.verify(token, process.env.JWT_SECRET as Secret) as UserPayload;
    (req as any).user = payload;
  } catch {
    // ignore invalid token
  }
  next();
}

export function getUserId(req: Request): string | null {
  return (req as any).user?.id ?? null;
}
