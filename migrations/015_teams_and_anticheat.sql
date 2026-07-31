-- 015_teams_and_anticheat.sql
-- 团队功能 + 比赛防作弊
--
-- 团队设计：
--   1. 混合模式：团队创建题目/讨论/题解/比赛时可选择"仅团队可见"或"公开"
--   2. 三级角色：owner（拥有者）/ admin（管理员）/ member（成员）
--   3. 资源归属：problems/discussions/solutions/contests 增加 team_id + team_visibility 字段
--   4. 团队私有比赛：contests.team_id 不为 NULL 时仅团队成员可见/报名
--
-- 防作弊设计：
--   1. IP + 设备指纹：提交时记录，同 IP 多账号/同账号多设备标记
--   2. 代码相似度：基于 token 序列 + winnowing 算法，高相似度标记
--   3. 窗口失焦：比赛页面 JS 监听 visibilitychange，前端上报
--   4. 异常规则引擎：秒切多题/提交间隔过短/AC 耗时异常
--   5. AI 检测：调用外部 API 检测 AI 生成代码（预留字段，后续接入）

-- ============ 团队表 ============
CREATE TABLE IF NOT EXISTS teams (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL COMMENT '团队名称',
  slug VARCHAR(64) NOT NULL COMMENT '团队短标识（URL 用）',
  description TEXT COMMENT '团队介绍',
  avatar VARCHAR(8) NOT NULL DEFAULT 'T' COMMENT '团队头像首字母',
  owner_id VARCHAR(32) NOT NULL COMMENT '拥有者用户 ID',
  visibility ENUM('public','private','hidden') NOT NULL DEFAULT 'public'
    COMMENT 'public=公开可加入 / private=需审批 / hidden=不公开列表',
  member_count INT NOT NULL DEFAULT 1 COMMENT '成员数（冗余）',
  created_at BIGINT NOT NULL COMMENT '创建时间（毫秒）',
  updated_at BIGINT NOT NULL COMMENT '更新时间（毫秒）',
  PRIMARY KEY (id),
  UNIQUE KEY uk_slug (slug),
  KEY idx_owner (owner_id),
  KEY idx_visibility (visibility)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='团队';

-- ============ 团队成员表 ============
CREATE TABLE IF NOT EXISTS team_members (
  team_id INT NOT NULL,
  user_id VARCHAR(32) NOT NULL,
  role ENUM('owner','admin','member') NOT NULL DEFAULT 'member'
    COMMENT 'owner=拥有者 / admin=管理员 / member=普通成员',
  joined_at BIGINT NOT NULL COMMENT '加入时间（毫秒）',
  -- 邀请审批流程：private 团队需 owner/admin 审批
  status ENUM('active','invited','requested','left','kicked') NOT NULL DEFAULT 'active'
    COMMENT 'active=正式 / invited=已邀请 / requested=申请中 / left=主动退出 / kicked=被踢',
  PRIMARY KEY (team_id, user_id),
  KEY idx_user (user_id),
  KEY idx_team_role (team_id, role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='团队成员';

-- ============ 资源归属字段 ============
-- 题目：team_id 不为 NULL 表示团队私有题目
ALTER TABLE problems ADD COLUMN team_id INT NULL DEFAULT NULL COMMENT '所属团队 ID（NULL=全局）';
ALTER TABLE problems ADD COLUMN team_visibility ENUM('public','team_only') NOT NULL DEFAULT 'public'
  COMMENT 'public=全网可见 / team_only=仅团队成员可见';
ALTER TABLE problems ADD KEY idx_team (team_id);

-- 讨论：team_id 不为 NULL 表示团队内讨论
ALTER TABLE discussions ADD COLUMN team_id INT NULL DEFAULT NULL COMMENT '所属团队 ID';
ALTER TABLE discussions ADD COLUMN team_visibility ENUM('public','team_only') NOT NULL DEFAULT 'public';
ALTER TABLE discussions ADD KEY idx_team (team_id);

-- 题解：team_id 不为 NULL 表示团队内题解
ALTER TABLE solutions ADD COLUMN team_id INT NULL DEFAULT NULL COMMENT '所属团队 ID';
ALTER TABLE solutions ADD COLUMN team_visibility ENUM('public','team_only') NOT NULL DEFAULT 'public';
ALTER TABLE solutions ADD KEY idx_team (team_id);

-- 比赛：team_id 不为 NULL 表示团队私有比赛
ALTER TABLE contests ADD COLUMN team_id INT NULL DEFAULT NULL COMMENT '所属团队 ID（NULL=全局公开比赛）';
ALTER TABLE contests ADD COLUMN team_visibility ENUM('public','team_only') NOT NULL DEFAULT 'public';
ALTER TABLE contests ADD KEY idx_team (team_id);

-- ============ 防作弊：提交 IP + 设备指纹 ============
ALTER TABLE submissions ADD COLUMN ip_address VARCHAR(64) NULL DEFAULT NULL COMMENT '提交者 IP（含端口可能截断）';
ALTER TABLE submissions ADD COLUMN device_fingerprint VARCHAR(128) NULL DEFAULT NULL COMMENT '设备指纹（浏览器 canvas/webgl hash）';
ALTER TABLE submissions ADD KEY idx_ip (ip_address);
ALTER TABLE submissions ADD KEY idx_fp (device_fingerprint);

-- ============ 防作弊：比赛作弊警报 ============
CREATE TABLE IF NOT EXISTS contest_cheating_logs (
  id BIGINT NOT NULL AUTO_INCREMENT,
  contest_id INT NOT NULL COMMENT '比赛 ID',
  user_id VARCHAR(32) NOT NULL COMMENT '被标记用户 ID',
  -- 检测类型
  type ENUM('same_ip','multi_device','code_similarity','focus_loss','abnormal_pattern','ai_detected') NOT NULL
    COMMENT 'same_ip=同IP多账号 / multi_device=同账号多设备 / code_similarity=代码相似 / focus_loss=窗口失焦 / abnormal_pattern=异常模式 / ai_detected=AI生成',
  severity ENUM('info','warning','serious','critical') NOT NULL DEFAULT 'warning'
    COMMENT 'info=提示 / warning=警告 / serious=严重 / critical=致命',
  -- 详细信息
  message VARCHAR(512) NOT NULL COMMENT '人类可读描述',
  evidence JSON NULL COMMENT '证据数据（如相似度对比、IP 列表、失焦时间轴等）',
  -- 关联对象
  submission_id VARCHAR(48) NULL DEFAULT NULL COMMENT '关联提交 ID（如有）',
  -- 审核状态
  status ENUM('pending','reviewing','confirmed','dismissed') NOT NULL DEFAULT 'pending'
    COMMENT 'pending=待审 / reviewing=审核中 / confirmed=确认作弊 / dismissed=误报',
  reviewer_id VARCHAR(32) NULL DEFAULT NULL COMMENT '审核管理员 ID',
  review_note VARCHAR(512) NULL DEFAULT NULL COMMENT '审核备注',
  reviewed_at BIGINT NULL DEFAULT NULL COMMENT '审核时间',
  created_at BIGINT NOT NULL COMMENT '记录时间（毫秒）',
  PRIMARY KEY (id),
  KEY idx_contest (contest_id, status),
  KEY idx_user (user_id),
  KEY idx_type (type, severity),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='比赛作弊警报';

-- ============ 防作弊：代码相似度快照 ============
-- 为已判题的提交生成 token 序列指纹，用于相似度比对
CREATE TABLE IF NOT EXISTS submission_fingerprints (
  submission_id VARCHAR(48) NOT NULL,
  language VARCHAR(16) NOT NULL,
  -- winnowing 算法生成的指纹哈希（多个哈希拼接，用于快速比对）
  fingerprint_hash VARCHAR(128) NOT NULL COMMENT '整体哈希',
  -- token 序列的 winnowing 指纹集合（JSON 数组，每个元素为 4-gram 的哈希）
  winnowing_hashes JSON NOT NULL COMMENT 'winnowing 4-gram 哈希数组',
  code_length INT NOT NULL COMMENT '代码长度（字符数）',
  token_count INT NOT NULL COMMENT 'token 数量',
  created_at BIGINT NOT NULL,
  PRIMARY KEY (submission_id),
  KEY idx_language (language),
  KEY idx_hash (fingerprint_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='提交代码指纹（相似度检测用）';

-- ============ 防作弊：比赛失焦事件 ============
-- 前端比赛页面监听 visibilitychange，上报失焦/获焦事件
CREATE TABLE IF NOT EXISTS contest_focus_events (
  id BIGINT NOT NULL AUTO_INCREMENT,
  contest_id INT NOT NULL,
  user_id VARCHAR(32) NOT NULL,
  event_type ENUM('blur','focus') NOT NULL COMMENT 'blur=失焦 / focus=获焦',
  -- 失焦累计时长（毫秒，仅 focus 事件有效，表示本次失焦持续时长）
  duration_ms INT NULL DEFAULT NULL,
  -- 失焦时所在题目（可选）
  problem_id INT NULL DEFAULT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_contest_user (contest_id, user_id),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='比赛失焦事件';

-- ============ AI 检测结果预留表 ============
-- 为后续接入 AI 检测 API 预留
CREATE TABLE IF NOT EXISTS submission_ai_scores (
  submission_id VARCHAR(48) NOT NULL,
  -- AI 生成概率 0-100
  ai_probability INT NOT NULL DEFAULT 0 COMMENT 'AI 生成概率（0-100）',
  -- 检测服务标识（如 'gptzero'/'originality'/'internal'）
  detector VARCHAR(32) NOT NULL DEFAULT 'internal',
  -- 详细指标
  perplexity DECIMAL(10,2) NULL DEFAULT NULL COMMENT '困惑度',
  burstiness DECIMAL(10,2) NULL DEFAULT NULL COMMENT '突发性',
  detail JSON NULL COMMENT '详细检测数据',
  created_at BIGINT NOT NULL,
  PRIMARY KEY (submission_id),
  KEY idx_probability (ai_probability)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='提交 AI 检测结果';
