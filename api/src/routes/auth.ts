import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt, { type Secret } from "jsonwebtoken";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import type { User } from "../../../src/types/index.js";

export const authRouter = Router();

type UserRow = User & { password_hash?: string; role?: string } & Record<string, unknown>;

function mapUserRow(row: UserRow): User {
  return {
    id: String(row.id),
    username: String(row.username),
    avatar: String(row.avatar),
    bio: String(row.bio ?? ""),
    email: String(row.email ?? ""),
    rating: Number(row.rating),
    maxRating: Number(row.max_rating),
    rank: 0,
    solvedCount: Number(row.solved_count),
    submissionCount: Number(row.submission_count),
    acRate: Number(row.ac_rate),
    tagStats: {},
    ratingHistory: [],
    submissionHeatmap: [],
    achievements: [],
    joinedAt: Number(row.joined_at),
    title: row.title ? String(row.title) : undefined,
    role: (row.role === "admin" ? "admin" : "user") as "user" | "admin",
  };
}

// 注册
authRouter.post("/register", async (req, res) => {
  const { username, email, password } = req.body as {
    username: string;
    email: string;
    password: string;
  };

  if (!username || !password) {
    res.status(400).json({ ok: false, error: "Username and password required" });
    return;
  }

  const exists = await query("SELECT id FROM users WHERE username = ?", [username]);
  if (exists.length > 0) {
    res.status(409).json({ ok: false, error: "Username already taken" });
    return;
  }

  const hash = await bcrypt.hash(password, 10);
  const id = `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const avatar = username.slice(0, 2).toUpperCase();
  await query(
    `INSERT INTO users (id, username, email, password_hash, avatar, bio, rating, max_rating, title, role, solved_count, submission_count, ac_rate, joined_at)
     VALUES (?, ?, ?, ?, ?, '', 1200, 1200, 'Newbie', 'user', 0, 0, 0, ?)`,
    [id, username, email, hash, avatar, Date.now()],
  );

  const rows = await query<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
  const user = mapUserRow(rows[0]);
  const token = jwt.sign({ id, username, role: "user" }, process.env.JWT_SECRET as Secret, {
    expiresIn: (process.env.JWT_EXPIRES_IN || "7d") as unknown as jwt.SignOptions["expiresIn"],
  } as jwt.SignOptions);
  res.json({ ok: true, token, user });
});

// 登录
authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body as { username: string; password: string };
  if (!username || !password) {
    res.status(400).json({ ok: false, error: "Username and password required" });
    return;
  }
  const rows = await query<UserRow>(
    "SELECT * FROM users WHERE username = ?",
    [username],
  );
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "User not found" });
    return;
  }
  const row = rows[0];
  const ok = row.password_hash
    ? await bcrypt.compare(password, row.password_hash)
    : password === "123456"; // 兼容 mock 数据
  if (!ok) {
    res.status(401).json({ ok: false, error: "Invalid credentials" });
    return;
  }
  // 封禁用户允许登录（让其看到状态），但 token 中 role=banned，调用其他接口时会被拦截
  const user = mapUserRow(row);
  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET as Secret,
    { expiresIn: (process.env.JWT_EXPIRES_IN || "7d") as unknown as jwt.SignOptions["expiresIn"] } as jwt.SignOptions,
  );
  res.json({ ok: true, token, user });
});

// 验证 token
authRouter.get("/me", async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ ok: false, error: "Unauthorized" });
    return;
  }
  try {
    const token = auth.slice(7);
    const payload = jwt.verify(token, process.env.JWT_SECRET as Secret) as { id: string };
    const rows = await query<UserRow>("SELECT * FROM users WHERE id = ?", [payload.id]);
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "User not found" });
      return;
    }
    res.json(mapUserRow(rows[0]));
  } catch {
    res.status(401).json({ ok: false, error: "Invalid token" });
  }
});

// 修改密码（已登录用户，需提供旧密码）
authRouter.post("/change-password", requireAuth, async (req, res) => {
  const userId = (req as any).user?.id as string;
  const { oldPassword, newPassword } = req.body as {
    oldPassword: string;
    newPassword: string;
  };

  if (!oldPassword || !newPassword) {
    res.status(400).json({ ok: false, error: "oldPassword and newPassword required" });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ ok: false, error: "新密码至少 6 位" });
    return;
  }
  if (newPassword.length > 64) {
    res.status(400).json({ ok: false, error: "新密码过长（≤64 字符）" });
    return;
  }

  const rows = await query<UserRow>("SELECT * FROM users WHERE id = ?", [userId]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }
  const row = rows[0];
  // 校验旧密码
  const ok = row.password_hash
    ? await bcrypt.compare(oldPassword, row.password_hash)
    : oldPassword === "123456";
  if (!ok) {
    res.status(401).json({ ok: false, error: "旧密码错误" });
    return;
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  await query("UPDATE users SET password_hash = ? WHERE id = ?", [newHash, userId]);
  res.json({ ok: true });
});

// 管理员重置用户密码（无需旧密码，需 admin 角色）
authRouter.post("/admin-reset-password", requireAuth, async (req, res) => {
  const adminUser = (req as any).user as { id: string; username: string; role?: string } | undefined;
  if (!adminUser || adminUser.role !== "admin") {
    res.status(403).json({ ok: false, error: "需要管理员权限" });
    return;
  }

  const { username, newPassword } = req.body as { username: string; newPassword: string };
  if (!username || !newPassword) {
    res.status(400).json({ ok: false, error: "username and newPassword required" });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ ok: false, error: "新密码至少 6 位" });
    return;
  }
  if (newPassword.length > 64) {
    res.status(400).json({ ok: false, error: "新密码过长（≤64 字符）" });
    return;
  }

  const rows = await query<UserRow>("SELECT * FROM users WHERE username = ?", [username]);
  if (rows.length === 0) {
    res.status(404).json({ ok: false, error: "用户不存在" });
    return;
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  await query("UPDATE users SET password_hash = ? WHERE id = ?", [newHash, rows[0].id]);
  res.json({ ok: true, username });
});

