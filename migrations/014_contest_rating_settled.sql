-- 014_contest_rating_settled.sql
-- 为 contests 表添加 Rating 结算相关列，结算策略由管理员在创建/编辑比赛时配置
--
-- 设计原则：
--   1. 管理员可关闭某场比赛的 Rating 结算（如练习赛）
--   2. 管理员可控制变化幅度（K 因子）
--   3. 管理员可禁止扣减（友好模式：只奖不罚）
--   4. 管理员可设最小奖励（鼓励积极参与）
--   5. 管理员可设最大奖励/扣减上限（防异常值）

-- 是否启用 Rating 结算：0=禁用（默认），1=启用
ALTER TABLE contests ADD COLUMN rating_enabled TINYINT NOT NULL DEFAULT 0
  COMMENT '是否启用 Rating 结算：0 禁用 / 1 启用';

-- K 因子：影响 Rating 变化幅度，默认 32
-- 低 K = 平稳变化（适合高段位赛），高 K = 激烈变化（适合娱乐赛）
ALTER TABLE contests ADD COLUMN rating_k_factor INT NOT NULL DEFAULT 32
  COMMENT 'K 因子：变化幅度，参考 Elo 默认 32';

-- 是否允许 Rating 扣减：0=只奖不罚（友好模式），1=允许扣减（竞技模式，默认）
ALTER TABLE contests ADD COLUMN rating_allow_loss TINYINT NOT NULL DEFAULT 1
  COMMENT '是否允许 Rating 扣减：0 友好模式 / 1 竞技模式';

-- 最小奖励：即使表现极差，也至少加这么多 Rating（仅当允许扣减=0 时生效）
-- 默认 0
ALTER TABLE contests ADD COLUMN rating_min_gain INT NOT NULL DEFAULT 0
  COMMENT '最小奖励（仅当 rating_allow_loss=0 时生效）';

-- 单次最大奖励上限：防异常值，默认 200
ALTER TABLE contests ADD COLUMN rating_max_gain INT NOT NULL DEFAULT 200
  COMMENT '单次结算最大奖励上限';

-- 单次最大扣减上限：防异常值，默认 100
ALTER TABLE contests ADD COLUMN rating_max_loss INT NOT NULL DEFAULT 100
  COMMENT '单次结算最大扣减上限';

-- 是否已结算：0=未结算（默认），1=已结算
-- 防止比赛结束后重复结算导致 Rating 翻倍
ALTER TABLE contests ADD COLUMN rating_settled TINYINT NOT NULL DEFAULT 0
  COMMENT 'Rating 是否已结算：0 未结算 / 1 已结算';

-- 结算时间戳：记录结算完成的时间，便于审计
ALTER TABLE contests ADD COLUMN rating_settled_at BIGINT NULL
  COMMENT '结算完成的时间戳';

-- 为方便查询未结算的已结束比赛，添加复合索引
CREATE INDEX idx_contests_settle_pending ON contests (rating_enabled, rating_settled, end_time);
