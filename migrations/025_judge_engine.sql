-- 025: 题目新增判题引擎字段
-- judge_engine: docker | local_sandbox | wasm
--   docker        - 使用 Docker 容器隔离判题（默认，最强隔离）
--   local_sandbox - 本地沙箱模式（cgroups/rlimit + 进程降权，无需 Docker）
--   wasm          - WebAssembly 运行时（默认禁用系统调用，最轻量）
-- 所有现有题目默认 'docker'，行为不变
ALTER TABLE `problems`
  ADD COLUMN `judge_engine` VARCHAR(20) NOT NULL DEFAULT 'docker'
  COMMENT '判题引擎: docker|local_sandbox|wasm' AFTER `spj_checker`;
