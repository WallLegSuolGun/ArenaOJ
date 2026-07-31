import { Router } from "express";
import { query } from "../db.js";

export const configRouter = Router();

// 公开端点：返回管理员允许的提交语言
// 用于前端在题目提交页过滤可选语言（不影响自由编辑区 Playground）
configRouter.get("/allowed-languages", async (_req, res) => {
  try {
    const rows = await query<{ value: string }>(
      "SELECT value FROM site_config WHERE `key` = 'allowed_languages'",
    );
    const raw = rows[0]?.value || "C++,Python,Java,JavaScript";
    const allowed = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    res.json({ allowedLanguages: allowed });
  } catch {
    res.json({ allowedLanguages: ["C++", "Python", "Java", "JavaScript"] });
  }
});

// 公开端点：返回站点功能开关（用于前端控制 UI 可见性）
// allow_user_create_team: 是否允许普通用户创建团队（管理员始终可创建）
configRouter.get("/feature-flags", async (_req, res) => {
  try {
    const rows = await query<{ key: string; value: string }>(
      "SELECT `key`, `value` FROM site_config WHERE `key` IN ('allow_user_create_team')",
    );
    const flags: Record<string, boolean> = {
      allowUserCreateTeam: true, // 默认允许
    };
    for (const r of rows) {
      if (r.key === "allow_user_create_team") {
        flags.allowUserCreateTeam = r.value === "true";
      }
    }
    res.json(flags);
  } catch {
    res.json({ allowUserCreateTeam: true });
  }
});
