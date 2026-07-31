-- ============ 一次性同步历史用户的 ac_rate ============
-- 修复：judge-worker 之前没有更新 ac_rate 字段，导致所有历史用户的 ac_rate 一直停留在 0 或初始值
-- 本脚本根据 submissions 表实际统计一次性重算 ac_rate
UPDATE users u
SET u.ac_rate = IFNULL(
  ROUND(
    (SELECT COUNT(*) FROM submissions s WHERE s.user_id = u.id AND s.status = 'AC') /
    NULLIF((SELECT COUNT(*) FROM submissions s WHERE s.user_id = u.id), 0) * 100, 0
  ),
  0
);
