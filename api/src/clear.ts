import mysql from "mysql2/promise";
import dotenv from "dotenv";
import { resolve } from "path";

// 当从 api/ 目录运行时，.env 在当前目录；从根目录运行时在 api/.env
dotenv.config({ path: resolve(process.cwd(), ".env") });

async function clearAll() {
  const host = process.env.DB_HOST || "localhost";
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME || "codearena";

  console.log(`[clear] 连接 ${user}@${host}:${port}/${database} ...`);
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    connectTimeout: 30000,
    multipleStatements: false,
  });

  // 关闭外键检查，避免受外键约束顺序影响
  await conn.query("SET FOREIGN_KEY_CHECKS = 0");

  // 获取所有业务表（排除系统表）
  const [tables] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = ?",
    [database],
  );

  const tableNames = tables
    .map((r) => r.TABLE_NAME || r.table_name)
    .filter(Boolean) as string[];

  console.log(`[clear] 共 ${tableNames.length} 张表：${tableNames.join(", ")}`);

  for (const t of tableNames) {
    await conn.query(`TRUNCATE TABLE \`${t}\``);
    console.log(`  ✓ TRUNCATE \`${t}\``);
  }

  // 重置自增 ID
  for (const t of tableNames) {
    await conn.query(`ALTER TABLE \`${t}\` AUTO_INCREMENT = 1`);
  }

  await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  console.log("[clear] 全部数据已清空，自增 ID 已重置。");
  await conn.end();
}

clearAll().catch((err) => {
  console.error("[clear] 失败:", err);
  process.exit(1);
});
