-- 024: 站点配置新增「允许普通用户创建团队」开关
-- 默认值 "true"（允许），管理员可在站点设置中关闭
-- 管理员/problem_setter 始终可创建，不受此开关限制
INSERT INTO site_config (`key`, `value`, updated_at, updated_by)
SELECT 'allow_user_create_team', 'true', UNIX_TIMESTAMP() * 1000, 'system'
FROM dual
WHERE NOT EXISTS (
  SELECT 1 FROM site_config WHERE `key` = 'allow_user_create_team'
);
