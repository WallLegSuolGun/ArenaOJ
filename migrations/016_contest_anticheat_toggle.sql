-- 016_contest_anticheat_toggle.sql
-- 为 contests 表添加 anticheat_enabled 字段，让管理员可以决定是否开启反作弊
-- 默认 1（开启）：保持现有行为；管理员可手动关闭某些练习赛/友好赛的防作弊

ALTER TABLE contests
  ADD COLUMN anticheat_enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用防作弊检测（1=开启，0=关闭）';
