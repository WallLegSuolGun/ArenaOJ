-- 013_fix_user_files_size.sql
-- 修复：历史 user_files.size 字段可能为 0（早期版本未正确写入 size）
-- 导致存储统计永远显示 0.00MB（admin 面板和 Playground 配额栏）
-- 通过 LENGTH(content) 重新计算字节数，覆盖所有 size = 0 的记录
-- 注意：MySQL 的 LENGTH() 返回字节数（不是字符数），与 Buffer.byteLength 一致

-- 修复 size = 0 的记录：用 content 的实际字节数回填
UPDATE `user_files`
SET `size` = LENGTH(`content`)
WHERE `size` IS NULL OR `size` = 0;

-- 防御性：再次确保所有用户的 storage_quota 至少为 10MB
UPDATE `users`
SET `storage_quota` = 10485760
WHERE `storage_quota` IS NULL OR `storage_quota` = 0;
