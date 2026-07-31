-- SPJ (Special Judge) 支持
-- 为 problems 表添加 SPJ 相关字段：
--   spj_enabled: 是否启用 SPJ（1=启用自定义校验器，0=普通文本比对）
--   spj_checker: SPJ 校验器源代码（C++，使用 testlib 风格）
-- 校验器编译后在判题容器内运行，接收 3 个参数：
--   <input_file> <user_output_file> <expected_answer_file>
-- 退出码 0 = AC，非 0 = WA
ALTER TABLE `problems`
  ADD COLUMN `spj_enabled` TINYINT NOT NULL DEFAULT 0 COMMENT '是否启用 SPJ 自定义校验器' AFTER `is_hidden`,
  ADD COLUMN `spj_checker` MEDIUMTEXT NULL COMMENT 'SPJ 校验器 C++ 源代码' AFTER `spj_enabled`;
