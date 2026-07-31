import express from "express";
import cors from "cors";
import morgan from "morgan";
import dotenv from "dotenv";
import path from "path";
import { testConnection, isAvailable } from "./db.js";
import { problemsRouter } from "./routes/problems.js";
import { communityRouter } from "./routes/community.js";
import { contestsRouter } from "./routes/contests.js";
import { usersRouter } from "./routes/users.js";
import { submissionsRouter } from "./routes/submissions.js";
import { authRouter } from "./routes/auth.js";
import { leaderboardRouter } from "./routes/leaderboard.js";
import { statsRouter } from "./routes/stats.js";
import { adminRouter } from "./routes/admin.js";
import { filesRouter } from "./routes/files.js";
import { configRouter } from "./routes/config.js";
import { teamsRouter } from "./routes/teams.js";
import { anticheatRouter } from "./routes/anticheat.js";
import { announcementsRouter } from "./routes/announcements.js";
import { initWarmPool } from "./services/judge.js";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: "5mb" }));
app.use(morgan("dev"));

// 静态文件：Markdown 编辑器上传的图片通过 /uploads/* 访问
app.use("/uploads", express.static(path.resolve(process.cwd(), "data", "uploads"), {
  maxAge: "30d",
  setHeaders: (res) => {
    res.setHeader("Cache-Control", "public, max-age=2592000");
  },
}));

// 健康检查
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    db: isAvailable() ? "online" : "offline",
    timestamp: Date.now(),
  });
});

// DB 离线时返回 503，让客户端回退到 mock 数据
app.use((req, res, next) => {
  if (!req.path.startsWith("/api/")) return next();
  if (!isAvailable()) {
    res.status(503).json({ ok: false, error: "Database offline", db: "offline" });
    return;
  }
  next();
});

// 路由
app.use("/api/auth", authRouter);
app.use("/api/problems", problemsRouter);
app.use("/api/community", communityRouter);
app.use("/api/contests", contestsRouter);
app.use("/api/users", usersRouter);
app.use("/api/submissions", submissionsRouter);
app.use("/api/leaderboard", leaderboardRouter);
app.use("/api/stats", statsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/files", filesRouter);
app.use("/api/config", configRouter);
app.use("/api/teams", teamsRouter);
app.use("/api/anticheat", anticheatRouter);
app.use("/api/announcements", announcementsRouter);

// 错误处理
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[error]", err.message);
  res.status(500).json({ ok: false, error: err.message });
});

// 启动
async function start() {
  await testConnection();
  // 预热 Docker 容器池（不阻塞启动，失败也不影响服务）
  initWarmPool().catch((e) => {
    console.error("[server] 预热容器池初始化失败:", (e as Error).message);
  });
  app.listen(PORT, () => {
    console.log(`[server] CodeArena API running on http://localhost:${PORT}`);
    console.log(`[server] Database: ${isAvailable() ? "online" : "offline (will use mock on client)"}`);
  });
}

start();
