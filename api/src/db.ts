import mysql, { type ResultSetHeader } from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

export const dbConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "root",
  database: process.env.DB_NAME || "codearena",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4",
  connectTimeout: 20000,
  namedPlaceholders: false,
};

let pool: mysql.Pool | null = null;
let available = false;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool(dbConfig);
  }
  return pool;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await getPool().query(sql, params as any);
  return rows as T[];
}

// 返回完整的 ResultSetHeader，包含 affectedRows 和 insertId
// 调用方按需读取 result.affectedRows 或 result.insertId
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function execute(sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await getPool().execute(sql, params as any);
  return result as ResultSetHeader;
}

export async function testConnection(): Promise<boolean> {
  try {
    const conn = await Promise.race([
      getPool().getConnection(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
    ]);
    if (!conn) {
      available = false;
      return false;
    }
    await conn.ping();
    conn.release();
    available = true;
    return true;
  } catch {
    available = false;
    return false;
  }
}

export function isAvailable(): boolean {
  return available;
}
