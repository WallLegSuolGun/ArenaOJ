-- 007_judge_cpu_cores.sql
-- 判题容器 CPU 核心数配置（支持小数，如 0.5 = 半核，2 = 双核）
-- 存储在 site_config 表中，judge.ts 在创建预热容器时读取
-- Docker CpuQuota 单位为微秒，1 核 = 100000，0.5 核 = 50000
-- 修改后需调用 POST /api/admin/rebuild-warm-pool 触发容器重建

INSERT INTO `site_config` (`key`, `value`, `updated_at`, `updated_by`)
VALUES ('judge_cpu_cores', '1.00', UNIX_TIMESTAMP() * 1000, 'system')
ON DUPLICATE KEY UPDATE `value` = `value`;
