import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(process.cwd(), ".env") });

/**
 * 设置 Archer 账户为管理员
 * - 若 Archer 不存在：创建（rating=3500, role=admin, password=admin123）
 * - 若 Archer 已存在：升级为 admin，重置密码为 admin123
 */
async function setupAdmin() {
  const host = process.env.DB_HOST || "localhost";
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME || "codearena";
  const adminUsername = "Archer";
  const adminPassword = "admin123";

  console.log(`[setup-admin] 连接 ${user}@${host}:${port}/${database} ...`);
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    connectTimeout: 30000,
  });

  const hash = await bcrypt.hash(adminPassword, 10);
  const now = Date.now();
  const id = "admin_archer_root";

  // 检查是否已存在
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT id, username, role FROM users WHERE username = ?",
    [adminUsername],
  );

  if (rows.length === 0) {
    console.log(`[setup-admin] Archer 不存在，正在创建...`);
    await conn.query(
      `INSERT INTO users (id, username, email, password_hash, avatar, bio,
        rating, max_rating, title, role,
        solved_count, submission_count, ac_rate, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', 0, 0, 0, ?)`,
      [
        id,
        adminUsername,
        "archer@codearena.admin",
        hash,
        "AR",
        "CodeArena 站长 // 系统架构师",
        3500,
        3500,
        "Grandmaster",
        now,
      ],
    );
    console.log(`[setup-admin] ✓ Archer 已创建为管理员`);
  } else {
    console.log(`[setup-admin] Archer 已存在（role=${rows[0].role}），正在升级...`);
    await conn.query(
      `UPDATE users SET role='admin', password_hash=?, title='Grandmaster',
        rating=GREATEST(rating, 3500), max_rating=GREATEST(max_rating, 3500)
       WHERE username=?`,
      [hash, adminUsername],
    );
    console.log(`[setup-admin] ✓ Archer 已升级为管理员`);
  }

  console.log(`[setup-admin] === 登录凭据 ===`);
  console.log(`  用户名: ${adminUsername}`);
  console.log(`  密码:   ${adminPassword}`);
  console.log(`  角色:   admin`);
  await conn.end();
}

setupAdmin().catch((err) => {
  console.error("[setup-admin] 失败:", err);
  process.exit(1);
});
