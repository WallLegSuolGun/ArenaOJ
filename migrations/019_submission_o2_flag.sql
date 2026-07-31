-- ============ C++ O2 优化开关 ============
-- 让用户在提交 C++ 程序时选择是否开启 -O2 优化
-- 默认 0（关闭，使用 -O0 编译更快），1 表示开启 -O2
-- 仅对 C++ 提交生效；其他语言忽略此字段

USE codearena;

ALTER TABLE `submissions`
  ADD COLUMN `o2_enabled` TINYINT NOT NULL DEFAULT 0 AFTER `language`;
