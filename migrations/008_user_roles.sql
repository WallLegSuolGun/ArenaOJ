-- ============ 用户角色扩展 ============
-- 将 role 字段从 ENUM('user','admin') 扩展为：
--   - user:            普通用户，可做题
--   - admin:           管理员，全部权限
--   - banned:          被封禁，禁止登录和提交
--   - problem_setter:  出题人，可创建/编辑自己的题目与测试数据
ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('user', 'admin', 'banned', 'problem_setter') NOT NULL DEFAULT 'user';
