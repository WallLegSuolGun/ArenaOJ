-- ============ 测试点详情 ============
-- 存储每个测试点的判题结果（耗时、内存、状态），供前端展示
-- JSON 格式：[{ "index": 1, "status": "AC", "time": 12, "memory": 1234 }, ...]
-- status 取值：AC / WA / TLE / MLE / RE / SKIPPED（之前测试点失败被跳过）

USE codearena;

ALTER TABLE `submissions`
  ADD COLUMN `cases_detail` JSON NULL DEFAULT NULL AFTER `total_cases`;
