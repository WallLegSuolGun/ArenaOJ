-- 026: 站点配置新增全局判题引擎开关
-- judge_engine: docker | local_sandbox | wasm
-- 默认 "docker"（Docker 容器隔离判题）
-- 管理员可在站点设置中全局切换判题引擎
INSERT INTO site_config (`key`, `value`, updated_at, updated_by)
SELECT 'judge_engine', 'docker', UNIX_TIMESTAMP() * 1000, 'system'
FROM dual
WHERE NOT EXISTS (
  SELECT 1 FROM site_config WHERE `key` = 'judge_engine'
);
