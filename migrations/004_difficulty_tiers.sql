-- 004_difficulty_tiers.sql
-- 将 problems.difficulty 从 3 档（Easy/Medium/Hard）细化为 7 档洛谷风：
--   入门(Beginner) / 普及-(EasyMinus) / 普及(Easy) / 提高-(MediumMinus) / 提高(Medium) / 省选(Hard) / NOI(Expert)
-- 原有的 Easy/Medium/Hard 值保留不动，仅在 ENUM 中新增 4 个可选值。

USE codearena;

ALTER TABLE problems
  MODIFY COLUMN difficulty ENUM(
    'Beginner',     -- 入门
    'EasyMinus',    -- 普及-
    'Easy',         -- 普及
    'MediumMinus',  -- 提高-
    'Medium',       -- 提高
    'Hard',         -- 省选
    'Expert'        -- NOI
  ) NOT NULL;
