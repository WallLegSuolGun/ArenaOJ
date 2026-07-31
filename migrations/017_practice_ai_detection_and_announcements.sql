-- 017: 练习 AI 检测开关 + 站点提醒系统
--
-- 1) site_config 增加 practice_ai_detection 开关（'1'=开启，'0'=关闭，默认 '1'）
--    仅影响"非比赛提交"的 AI 检测；比赛提交仍由 contests.anticheat_enabled 控制
-- 2) 新建 announcements 表：管理员发布的提醒
-- 3) 新建 announcement_reads 表：用户已读记录（首次登录弹窗后标记）

INSERT IGNORE INTO site_config (`key`, `value`) VALUES ('practice_ai_detection', '1');

CREATE TABLE IF NOT EXISTS announcements (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  title         VARCHAR(200) NOT NULL,
  content       TEXT NOT NULL,
  severity      ENUM('info','warning','important') NOT NULL DEFAULT 'info',
  is_active     TINYINT NOT NULL DEFAULT 1,
  created_by    VARCHAR(64) NOT NULL,
  created_at    BIGINT NOT NULL,
  updated_at    BIGINT NOT NULL,
  INDEX idx_active_created (is_active, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id INT NOT NULL,
  user_id         VARCHAR(64) NOT NULL,
  read_at         BIGINT NOT NULL,
  PRIMARY KEY (announcement_id, user_id),
  INDEX idx_user (user_id),
  CONSTRAINT fk_ar_announcement FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
