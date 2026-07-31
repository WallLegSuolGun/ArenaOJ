// ============ 题目 ============
// 7 档难度（洛谷风）：入门 / 普及- / 普及 / 提高- / 提高 / 省选 / NOI
export type Difficulty =
  | "Beginner"     // 入门
  | "EasyMinus"    // 普及-
  | "Easy"         // 普及
  | "MediumMinus"  // 提高-
  | "Medium"       // 提高
  | "Hard"         // 省选
  | "Expert";      // NOI

export interface Sample {
  input: string;
  output: string;
}

export interface TestCase {
  input: string;
  expected: string;
}

export interface Problem {
  id: number;
  title: string;
  titleEn: string;
  difficulty: Difficulty;
  tags: string[];
  description: string;
  inputFormat: string;
  outputFormat: string;
  samples: Sample[];
  timeLimit: number; // ms
  memoryLimit: number; // MB
  acceptance: number; // %
  totalSubmissions: number;
  acSubmissions: number;
  testCases: TestCase[];
  hint?: string;
  isHidden?: boolean; // 隐藏题目：仅管理员和参加包含该题目的进行中比赛的普通用户可见和提交
  // 当前用户在此题的状态（仅列表 API 在用户已登录时返回）
  userStatus?: "AC" | "Tried" | "Untouched";
  // 当前用户是否已收藏此题
  isFavorited?: boolean;
  // 难度评分（用户打分聚合 1-5 星）
  avgRating?: number;
  ratingCount?: number;
  // 当前用户对此题的评分（1-5，未评分为 0）
  myRating?: number;
  // ============ 团队归属（团队功能） ============
  /** 所属团队 ID（NULL=全局题目） */
  teamId?: number | null;
  /** 团队可见性：public=全网可见 / team_only=仅团队成员可见 */
  teamVisibility?: "public" | "team_only";
  // ============ SPJ（Special Judge） ============
  /** 是否启用 SPJ 自定义校验器 */
  spjEnabled?: boolean;
  /** SPJ 校验器 C++ 源代码 */
  spjChecker?: string;
  // ============ 判题引擎 ============
  /** 判题引擎：docker（容器隔离）| local_sandbox（本地沙箱）| wasm（WebAssembly 运行时） */
  judgeEngine?: "docker" | "local_sandbox" | "wasm";
}

// ============ 提交 ============
export type SubmissionStatus =
  | "AC"
  | "WA"
  | "TLE"
  | "MLE"
  | "RE"
  | "CE"
  | "Pending"
  | "Judging";

export type Language = "C++" | "Python" | "Java" | "JavaScript";

// 单个测试点的判题详情（耗时/内存/状态）
export interface JudgeCaseDetail {
  index: number;
  status: "AC" | "WA" | "TLE" | "MLE" | "RE" | "SKIPPED";
  time: number; // ms
  memory: number; // KB
}

export interface Submission {
  id: string;
  problemId: number;
  userId: string;
  username: string;
  language: Language;
  code: string;
  status: SubmissionStatus;
  time: number; // ms
  memory: number; // KB
  createdAt: number;
  contestId?: number;
  passedCases: number;
  totalCases: number;
  errorMessage?: string;
  isPublic?: boolean; // 是否公开（他人可查看代码）
  score?: number; // OI/IOI 模式下的得分（0-100）
  // 每个测试点的详细数据（耗时/内存/状态）
  casesDetail?: JudgeCaseDetail[];
}

// ============ 比赛 ============
export type ContestStatus = "upcoming" | "ongoing" | "ended";
export type ContestType = "Rated" | "Unrated" | "Practice";
// 比赛评分模式：
//   ICPC - AC 题数排名，罚时 = 解题时长 + 错误提交次数 * penalty_per_wrong
//   OI   - 总分排名（每题得分 = 最高分），同分按最大耗时
//   IOI  - 总分排名（每题取最近一次提交得分），同分按最大耗时
//   CF   - 类似 CF 积分赛，AC 越早得分越高，错误扣分
export type ContestScoringMode = "ICPC" | "OI" | "IOI" | "CF";

export interface Contest {
  id: number;
  title: string;
  description: string;
  startTime: number;
  endTime: number;
  status: ContestStatus;
  problemIds: number[];
  participants: number;
  organizer: string;
  type: ContestType;
  accentColor: "lime" | "magenta" | "flame" | "aqua";
  isRegistered?: boolean;
  // 评分模式
  scoringMode?: ContestScoringMode;
  penaltyPerWrong?: number; // ICPC 罚时（分钟）
  // 封榜
  isFrozen?: boolean;
  frozenAt?: number | null;
  freezeMinutesBeforeEnd?: number;
  // 虚拟参与
  allowVirtual?: boolean;
  // 虚拟参与信息（当前用户）
  virtualStartedAt?: number | null;
  // ============ Rating 结算策略（管理员配置） ============
  /** 是否启用 Rating 结算（false=练习赛，不结算） */
  ratingEnabled?: boolean;
  /** K 因子：影响 Rating 变化幅度，参考 Elo 默认 32 */
  ratingKFactor?: number;
  /** 是否允许 Rating 扣减（false=友好模式只奖不罚，true=竞技模式） */
  ratingAllowLoss?: boolean;
  /** 最小奖励：表现差也至少加这么多（仅当 allowLoss=false 时生效） */
  ratingMinGain?: number;
  /** 单次最大奖励上限 */
  ratingMaxGain?: number;
  /** 单次最大扣减上限 */
  ratingMaxLoss?: number;
  /** 是否已结算（比赛结束后由系统自动结算或管理员手动触发） */
  ratingSettled?: boolean;
  /** 结算完成时间戳 */
  ratingSettledAt?: number | null;
  // ============ 团队归属（团队私有比赛） ============
  /** 所属团队 ID（NULL=全局公开比赛） */
  teamId?: number | null;
  /** 团队可见性：public=全网可见 / team_only=仅团队成员可见 */
  teamVisibility?: "public" | "team_only";
  // ============ 防作弊（管理员开关） ============
  /** 是否启用防作弊检测（默认 true）。关闭后：不记录失焦事件、不进行代码相似度/IP 异常等检测 */
  anticheatEnabled?: boolean;
}

export interface ContestStanding {
  rank: number;
  username: string;
  avatar: string;
  rating: number;
  solved: number;
  penalty: number; // 罚时（秒）或 OI 模式下不使用
  score?: number; // OI/IOI/CF 模式下的总分
  isVirtual?: boolean;
  problems: {
    problemId: number;
    status: "AC" | "WA" | "Untouched";
    attempts: number;
    acTime?: number; // 比赛开始后多少分钟
    isFirstBlood?: boolean;
    score?: number; // OI/IOI/CF 模式下该题得分
  }[];
}

// ============ 用户 ============
export interface RatingHistoryItem {
  contestId: number;
  contestName: string;
  rating: number;
  date: number;
  rank: number;
}

export interface HeatmapCell {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlockedAt: number;
  color: "lime" | "magenta" | "flame" | "aqua";
}

export interface User {
  id: string;
  username: string;
  avatar: string;
  bio: string;
  email?: string;
  rating: number;
  maxRating: number;
  rank: number;
  solvedCount: number;
  submissionCount: number;
  acRate: number;
  tagStats: Record<string, number>;
  ratingHistory: RatingHistoryItem[];
  submissionHeatmap: HeatmapCell[];
  achievements: Achievement[];
  joinedAt: number;
  title?: string;
  role?: "user" | "admin" | "banned" | "problem_setter";
  // 关注 / 粉丝
  followingCount?: number;
  followerCount?: number;
  isFollowing?: boolean; // 当前登录用户是否已关注此人
  // 每日打卡
  streakDays?: number;
  totalCheckins?: number;
  todayCheckin?: boolean; // 今日是否已打卡
}

// ============ 题目讨论区 ============
export interface Discussion {
  id: string;
  problemId: number;
  parentId?: string | null;
  userId: string;
  username: string;
  avatar: string;
  content: string;
  isSpoiler?: boolean;
  isHidden?: boolean;
  likeCount: number;
  replyCount: number;
  liked?: boolean; // 当前用户是否已点赞
  createdAt: number;
  updatedAt: number;
  replies?: Discussion[];
  // 团队归属
  teamId?: number | null;
  teamVisibility?: ResourceTeamVisibility;
  teamName?: string | null;
}

// ============ 题解 ============
export type SolutionReviewStatus = "pending" | "approved" | "rejected";

export interface Solution {
  id: string;
  problemId: number;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  title: string;
  content: string;
  language?: Language | null;
  isOfficial?: boolean;
  isHidden?: boolean;
  // 审核状态：pending（待审核）/ approved（已通过）/ rejected（已拒绝）
  reviewStatus?: SolutionReviewStatus;
  // 拒绝原因（仅 rejected 时有值，给作者展示）
  reviewReason?: string | null;
  likeCount: number;
  viewCount: number;
  liked?: boolean;
  createdAt: number;
  updatedAt: number;
  // 团队归属
  teamId?: number | null;
  teamVisibility?: ResourceTeamVisibility;
  teamName?: string | null;
}

// ============ 动态 ============
export type ActivityType =
  | "AC_PROBLEM"
  | "SOLVE_DAILY"
  | "WRITE_SOLUTION"
  | "UNLOCK_ACHIEVEMENT"
  | "REGISTER_CONTEST"
  | "FOLLOW_USER";

export interface Activity {
  id: string;
  userId: string;
  username: string;
  avatar: string;
  type: ActivityType;
  targetId?: string;
  extra?: Record<string, unknown>;
  createdAt: number;
}

// ============ 每日打卡 ============
export interface DailyChallenge {
  date: string; // YYYY-MM-DD
  problemId: number;
  problem?: Problem;
  checkedIn?: boolean; // 当前用户是否已打卡
}

// ============ 站点配置 ============
export interface SiteConfig {
  site_name: string;
  site_tagline: string;
  default_time_limit: string;
  default_memory_limit: string;
  enable_registration: string;
  maintenance_mode: string;
  allow_user_create_team: string;
  [key: string]: string;
}

// ============ 排行榜 ============
export interface LeaderboardEntry {
  rank: number;
  username: string;
  avatar: string;
  rating: number;
  maxRating: number;
  solved: number;
  acRate: number;
  trend: "up" | "down" | "same";
  trendValue: number;
  title?: string;
}

// ============ 首页统计 ============
export interface HomeStats {
  totalProblems: number;
  totalSubmissions: number;
  todaySubmissions: number;
  totalUsers: number;
  ongoingContests: number;
  upcomingContests: number;
  acSubmissions: number;
}

// ============ 分页 ============
export interface Paginated<T> {
  items: T[];
  total: number;       // 跳过 skip 后的可分页总数
  totalAll: number;    // 原始总数（含 skip 的项）
  page: number;
  pageSize: number;
  totalPages: number;
}

// ============ 团队 ============
export type TeamVisibility = "public" | "private" | "hidden";
export type TeamMemberRole = "owner" | "admin" | "member";
export type TeamMemberStatus = "active" | "invited" | "requested" | "left" | "kicked";
export type ResourceTeamVisibility = "public" | "team_only";

export interface Team {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  avatar: string;
  ownerId: string;
  ownerUsername?: string;
  visibility: TeamVisibility;
  memberCount: number;
  createdAt: number;
  updatedAt: number;
  // 当前用户相关
  myRole?: TeamMemberRole | null;
  myStatus?: TeamMemberStatus | null;
}

export interface TeamMember {
  userId: string;
  username: string;
  avatar: string;
  rating: number;
  role: TeamMemberRole;
  joinedAt: number;
  status?: TeamMemberStatus;
}

export interface TeamResources {
  problems: Array<{ id: number; title: string; difficulty: string; teamVisibility: ResourceTeamVisibility }>;
  contests: Array<{ id: number; title: string; status: string; startTime: number; teamVisibility: ResourceTeamVisibility }>;
  solutions: Array<{ id: string; problem_id: number; title: string; author_id: string; teamVisibility: ResourceTeamVisibility }>;
  discussions: Array<{ id: string; problem_id: number; content: string; user_id: string; teamVisibility: ResourceTeamVisibility }>;
}

// 团队题目管理
export interface TeamProblemItem {
  id: number;
  title: string;
  titleEn: string;
  difficulty: string;
  teamVisibility: "public" | "team_only";
  isHidden: boolean;
}

// 团队题单
export interface TeamProblemList {
  id: number;
  name: string;
  description: string | null;
  creatorId: string;
  creatorUsername: string;
  isHidden: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  itemCount: number;
}

export interface TeamProblemListDetail extends TeamProblemList {
  problems: Array<{
    problemId: number;
    sortOrder: number;
    addedAt: number;
    title: string;
    titleEn: string;
    difficulty: string;
    isHidden: boolean;
    acceptance: number;
  }>;
}

// ============ 防作弊 ============
export type CheatingAlertType =
  | "same_ip"
  | "multi_device"
  | "code_similarity"
  | "focus_loss"
  | "abnormal_pattern"
  | "ai_detected";

export type CheatingSeverity = "info" | "warning" | "serious" | "critical";
export type CheatingAlertStatus = "pending" | "reviewing" | "confirmed" | "dismissed";

export interface CheatingAlert {
  id: number;
  contestId: number;
  userId: string;
  username?: string;
  contestTitle?: string;
  type: CheatingAlertType;
  severity: CheatingSeverity;
  message: string;
  evidence: any;
  submissionId: string | null;
  status: CheatingAlertStatus;
  reviewerId: string | null;
  reviewNote: string | null;
  reviewedAt: number | null;
  createdAt: number;
}

export interface FocusEvent {
  id: number;
  eventType: "blur" | "focus";
  durationMs: number | null;
  problemId: number | null;
  createdAt: number;
}

export interface FocusEventSummary {
  blurCount: number;
  totalBlurMs: number;
}

export interface CheatingStats {
  total: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  bySeverity: Record<string, number>;
}
