-- 022_judge_memory_mode.sql
-- 判题内存采集模式配置（三种模式，管理员在控制台选择）
-- 存储在 site_config 表中，judge.ts 在 execInContainer 时读取
-- 三种模式：
--   none         - 不采集内存，直接 docker exec（最快，~30ms/5测试点）
--   cgroup_delta - cgroup v2 memory.peak 差值（快，但 warm pool 复用后差值为 0）
--   vmhwm        - shell wrapper 轮询 /proc/<pid>/status VmHWM（准确，~50ms）
-- 默认 none（优先判题速度）
-- 修改后无需重建容器，下次判题自动生效（30 秒缓存过期或手动刷新）

INSERT INTO `site_config` (`key`, `value`, updated_at, updated_by)
VALUES ('judge_memory_mode', 'none', UNIX_TIMESTAMP() * 1000, 'system')
ON DUPLICATE KEY UPDATE `value` = `value`;
