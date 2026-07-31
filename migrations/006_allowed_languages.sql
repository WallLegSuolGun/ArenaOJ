-- 006_allowed_languages.sql
-- 管理员控制允许的提交语言（不影响自由编辑区 Playground）
-- 值为逗号分隔的语言名，例如 "C++,Python,Java,JavaScript"

INSERT INTO `site_config` (`key`, `value`, `updated_at`, `updated_by`)
VALUES ('allowed_languages', 'C++,Python,Java,JavaScript', UNIX_TIMESTAMP() * 1000, 'system')
ON DUPLICATE KEY UPDATE `value` = `value`;
