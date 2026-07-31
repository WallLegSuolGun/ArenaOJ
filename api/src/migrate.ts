import { readFile, readdir } from "fs/promises";
import { join, resolve } from "path";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config({ path: resolve(process.cwd(), ".env") });

/**
 * 执行数据库迁移脚本
 */
async function migrate() {
  console.log("[migrate] 开始数据库迁移...");

  const host = process.env.DB_HOST || "localhost";
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER || "root";
  const password = process.env.DB_PASSWORD || "";
  const database = process.env.DB_NAME || "codearena";

  // 1. 不指定 database 连接，确保数据库存在
  console.log(`[migrate] 连接到 MySQL (${user}@${host}:${port})...`);
  const adminConn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    connectTimeout: 30000,
  });

  await adminConn.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_unicode_ci`,
  );
  console.log(`[migrate] 数据库 \`${database}\` 已就绪。`);
  await adminConn.end();

  // 2. 扫描 migrations/ 目录下所有 .sql 文件并按顺序执行
  const migrationsDir = join(process.cwd(), "..", "migrations");
  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  console.log(`[migrate] 发现 ${files.length} 个迁移文件：${files.join(", ")}`);

  const pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: 10,
    charset: "utf8mb4",
    multipleStatements: false,
  });

  let totalSuccess = 0;
  let totalSkipped = 0;

  for (const file of files) {
    console.log(`[migrate] === 执行 ${file} ===`);
    const sqlPath = join(migrationsDir, file);
    const sql = await readFile(sqlPath, "utf-8");
    // 移除注释行和 USE 语句
    const lines = sql
      .split(/\n/)
      .filter((line) => {
        const trimmed = line.trim();
        return !trimmed.startsWith("--") && !/^\s*USE\s+/i.test(trimmed);
      });
    const cleaned = lines.join("\n");

    const statements = cleaned
      .split(/;\s*\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      try {
        await pool.query(stmt);
        totalSuccess++;
      } catch (err) {
        const msg = (err as Error).message;
        // 忽略常见可重入错误
        if (
          msg.includes("already exists") ||
          msg.includes("Duplicate column name") ||
          msg.includes("Duplicate entry")
        ) {
          totalSkipped++;
          continue;
        }
        console.warn(`  [${file}] 语句执行失败: ${msg.slice(0, 120)}`);
      }
    }
  }

  console.log(`[migrate] 迁移完成。累计成功 ${totalSuccess} 条，跳过 ${totalSkipped} 条。`);
  await pool.end();
  process.exit(0);
}

migrate().catch((err) => {
  console.error("[migrate] 致命错误:", err);
  process.exit(1);
});
