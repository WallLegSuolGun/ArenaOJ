import type {
  Problem,
  Contest,
  User,
  Submission,
  LeaderboardEntry,
  ContestStanding,
  Language,
  HomeStats,
  SiteConfig,
  Paginated,
  Team,
  TeamMember,
  TeamResources,
  CheatingAlert,
  FocusEvent,
  FocusEventSummary,
  CheatingStats,
  TeamVisibility,
  TeamMemberRole,
  CheatingAlertStatus,
  Discussion,
  Solution,
  ResourceTeamVisibility,
  TeamProblemItem,
  TeamProblemList,
  TeamProblemListDetail,
} from "@/types";
import {
  PROBLEMS,
  CONTESTS,
  SUBMISSIONS,
  LEADERBOARD,
  TAGS,
  getDailyProblem,
  makeContestStandings,
  getContest,
} from "@/data/mockData";

const API_BASE = "/api";

/**
 * 管理员 fetch 封装：附带 Authorization header，失败时抛错（不回退 mock）
 */
async function adminFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getAdminToken();
  if (!token) throw new Error("未登录");
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

function getAdminToken(): string | null {
  try {
    const raw = localStorage.getItem("codearena-storage");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.state?.token ?? null;
  } catch {
    return null;
  }
}

/**
 * 通用 fetch 封装
 * - 优先调用真实 API
 * - 失败时回退到 mock 数据（fallback 函数）
 */
async function fetchWithFallback<T>(
  path: string,
  fallback: () => T | Promise<T>,
  options?: RequestInit,
): Promise<T> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...options?.headers },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data as T;
  } catch (err) {
    // 静默失败，回退到 mock
    return await fallback();
  }
}

export const api = {
  // ============ 题目 ============
  async getProblems(params?: { difficulty?: string; tag?: string; search?: string }): Promise<Problem[]> {
    const query = new URLSearchParams();
    if (params?.difficulty) query.set("difficulty", params.difficulty);
    if (params?.tag) query.set("tag", params.tag);
    if (params?.search) query.set("search", params.search);
    return fetchWithFallback<Problem[]>(
      `/problems?${query.toString()}`,
      () => {
        let list = [...PROBLEMS];
        if (params?.difficulty) list = list.filter((p) => p.difficulty === params.difficulty);
        if (params?.tag) list = list.filter((p) => p.tags.includes(params.tag!));
        if (params?.search) {
          const s = params.search.toLowerCase();
          list = list.filter((p) => p.title.toLowerCase().includes(s) || p.titleEn.toLowerCase().includes(s));
        }
        return list;
      },
    );
  },

  async getProblem(id: number): Promise<Problem> {
    // 携带 token（如已登录），后端据此返回 userStatus / isFavorited
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      const res = await fetch(`${API_BASE}/problems/${id}`, { headers });
      if (!res.ok) {
        // 后端不可用时回退 mock
        const p = PROBLEMS.find((x) => x.id === id);
        if (!p) throw new Error("Problem not found");
        return p;
      }
      return await res.json();
    } catch (e) {
      // 网络错误时回退 mock
      const p = PROBLEMS.find((x) => x.id === id);
      if (!p) throw e;
      return p;
    }
  },

  // 获取题目列表页 TAGS 筛选器动态数据（仅返回数据库中实际在用的标签）
  // 后端不可用时回退到 mockData 中的 TAGS
  // 可选 difficulty/search 参数：返回筛选后题目中各标签的题目数
  async getProblemTags(params?: {
    difficulty?: string;
    search?: string;
  }): Promise<{ name: string; count: number }[]> {
    const query = new URLSearchParams();
    if (params?.difficulty) query.set("difficulty", params.difficulty);
    if (params?.search) query.set("search", params.search);
    const qs = query.toString();
    const url = qs ? `/problems/tags/list?${qs}` : "/problems/tags/list";
    return fetchWithFallback<{ name: string; count: number }[]>(
      url,
      () => TAGS.map((name) => ({ name, count: 0 })),
    );
  },

  // 各难度题目数量（忽略当前难度筛选，尊重搜索/收藏）
  // 用于侧栏难度筛选器显示正确的 count
  async getDifficultyCounts(params?: {
    search?: string;
    favorites?: boolean;
    userId?: string;
  }): Promise<{ counts: Record<string, number>; total: number }> {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.favorites) query.set("favorites", "1");
    if (params?.userId) query.set("userId", params.userId);
    const qs = query.toString();
    const url = qs ? `/problems/difficulty-counts?${qs}` : "/problems/difficulty-counts";
    try {
      const res = await fetch(`${API_BASE}${url}`);
      if (!res.ok) return { counts: {}, total: 0 };
      return (await res.json()) as { counts: Record<string, number>; total: number };
    } catch {
      return { counts: {}, total: 0 };
    }
  },

  // ============ 题目收藏 ============
  async favoriteProblem(id: number): Promise<{ ok: boolean; isFavorited: boolean }> {
    return userFetch(`/problems/${id}/favorite`, { method: "POST" });
  },

  async unfavoriteProblem(id: number): Promise<{ ok: boolean; isFavorited: boolean }> {
    return userFetch(`/problems/${id}/favorite`, { method: "DELETE" });
  },

  async getDailyProblem(): Promise<Problem | null> {
    try {
      const res = await fetch(`${API_BASE}/problems/daily/featured`, {
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) return null;
      return (await res.json()) as Problem;
    } catch {
      return null;
    }
  },

  // 分页：题目列表（直接走后端，不回退 mock）
  // 已登录用户：附加 userStatus / isFavorited，可通过 favorites=true 仅返回收藏
  // 管理员：可通过 hiddenOnly=true 仅返回隐藏题目
  async getProblemsPaged(params: {
    difficulty?: string; tag?: string; search?: string;
    page: number; pageSize?: number;
    favorites?: boolean;
    hiddenOnly?: boolean;
  }): Promise<Paginated<Problem>> {
    const query = new URLSearchParams();
    if (params.difficulty) query.set("difficulty", params.difficulty);
    if (params.tag) query.set("tag", params.tag);
    if (params.search) query.set("search", params.search);
    if (params.favorites) query.set("favorites", "1");
    if (params.hiddenOnly) query.set("hiddenOnly", "1");
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    // 携带 token（如已登录），后端据此返回 userStatus / isFavorited
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/problems?${query.toString()}`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Paginated<Problem>;
  },

  // ============ 比赛 ============
  async getContests(status?: string): Promise<Contest[]> {
    const query = status ? `?status=${status}` : "";
    return fetchWithFallback<Contest[]>(`/contests${query}`, () => {
      if (!status) return CONTESTS;
      return CONTESTS.filter((c) => c.status === status);
    });
  },

  async getContest(id: number): Promise<Contest> {
    // 携带 token（如已登录），后端据此返回 isRegistered
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      const res = await fetch(`${API_BASE}/contests/${id}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as Contest;
    } catch (e) {
      // 后端不可用时回退 mock
      const c = getContest(id);
      if (!c) throw new Error("Contest not found");
      return c;
    }
  },

  async getContestStandings(id: number): Promise<ContestStanding[]> {
    return fetchWithFallback<ContestStanding[]>(`/contests/${id}/standings`, async () => {
      const c = getContest(id);
      if (!c) return [];
      return makeContestStandings(id, c.problemIds.length);
    });
  },

  // 分页：比赛列表（直接走后端，可选 status 过滤）
  async getContestsPaged(params: { status?: string; page: number; pageSize?: number }): Promise<Paginated<Contest>> {
    const query = new URLSearchParams();
    if (params.status) query.set("status", params.status);
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    const res = await fetch(`${API_BASE}/contests?${query.toString()}`, {
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Paginated<Contest>;
  },

  // 分页：比赛排名榜（直接走后端）
  async getContestStandingsPaged(id: number, params: { page: number; pageSize?: number }): Promise<Paginated<ContestStanding>> {
    const query = new URLSearchParams();
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    const res = await fetch(`${API_BASE}/contests/${id}/standings?${query.toString()}`, {
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Paginated<ContestStanding>;
  },

  async registerContest(contestId: number, userId: string): Promise<{ ok: boolean; isRegistered?: boolean }> {
    // 用 userFetch 携带 Bearer token；后端从 JWT 取 userId，body 中 userId 仅作兼容
    try {
      return await userFetch<{ ok: boolean; isRegistered?: boolean }>(
        `/contests/${contestId}/register`,
        { method: "POST", body: JSON.stringify({ userId }) },
      );
    } catch {
      // 后端不可用时回退 mock
      return { ok: true, isRegistered: true };
    }
  },

  // ============ 用户 ============
  async getUser(username: string): Promise<User> {
    try {
      const res = await fetch(`${API_BASE}/users/${username}`, {
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as User;
    } catch (err) {
      throw new Error(`用户加载失败: ${(err as Error).message}`);
    }
  },

  async getUserSubmissions(username: string, limit = 50): Promise<Submission[]> {
    return fetchWithFallback<Submission[]>(
      `/users/${username}/submissions?limit=${limit}`,
      () => SUBMISSIONS.filter((s) => s.username === username).slice(0, limit),
    );
  },

  // ============ 提交 ============
  async getSubmissions(params?: { problemId?: number; username?: string; limit?: number }): Promise<Submission[]> {
    const query = new URLSearchParams();
    if (params?.problemId) query.set("problemId", String(params.problemId));
    if (params?.username) query.set("username", params.username);
    if (params?.limit) query.set("limit", String(params.limit));
    return fetchWithFallback<Submission[]>(
      `/submissions?${query.toString()}`,
      () => {
        let list = [...SUBMISSIONS];
        if (params?.problemId) list = list.filter((s) => s.problemId === params.problemId);
        if (params?.username) list = list.filter((s) => s.username === params.username);
        return list.slice(0, params?.limit ?? 50);
      },
    );
  },

  // 分页 + 过滤的提交列表（用于全局提交记录页）
  // 携带 Bearer token 以便后端按身份返回可见提交（自己的 + 公开的）
  async getSubmissionsPaged(params: {
    page: number;
    pageSize?: number;
    problemId?: number;
    username?: string;
    status?: string;
    language?: string;
  }): Promise<Paginated<Submission>> {
    const qs = new URLSearchParams();
    qs.set("page", String(params.page));
    if (params.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params.problemId) qs.set("problemId", String(params.problemId));
    if (params.username) qs.set("username", params.username);
    if (params.status) qs.set("status", params.status);
    if (params.language) qs.set("language", params.language);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/submissions?${qs.toString()}`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Paginated<Submission>;
  },

  async submitCode(payload: {
    problemId: number;
    userId: string;
    language: Language;
    code: string;
    contestId?: number;
    isPublic?: boolean;
    o2?: boolean;
  }): Promise<Submission> {
    try {
      const res = await fetch(`${API_BASE}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
      return data as Submission;
    } catch (err) {
      throw new Error(`提交失败: ${(err as Error).message}`);
    }
  },

  // 获取单个提交详情（轮询判题状态时使用）
  // 公开提交：任何人都可查看完整内容
  // 私有提交：仅作者本人或管理员可查看完整内容，他人会得到 403 + 部分元数据
  async getSubmission(id: string): Promise<Submission> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/submissions/${id}`, { headers });
    if (res.status === 403) {
      // 私有提交且无权查看：返回部分元数据（不含代码），不抛错
      const data = await res.json().catch(() => ({}));
      if (data?.submission) {
        return data.submission as Submission;
      }
      throw new Error(data?.error ?? "无权查看该提交");
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Submission;
  },

  // 自定义运行（不判题）：仅编译并用 stdin 跑一次返回输出
  // 需要 token 鉴权（防止匿名滥用），使用 userFetch
  async runCode(payload: {
    language: Language;
    code: string;
    stdin?: string;
    timeLimitMs?: number;
    memoryLimitMB?: number;
  }): Promise<{
    ok: boolean;
    exitCode: number;
    stdout: string;
    stderr: string;
    timeMs: number;
    memoryKB: number;
    timedOut: boolean;
    oomKilled: boolean;
    errorMessage?: string;
  }> {
    return userFetch("/submissions/run", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  // ============ 排行榜 ============
  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    return fetchWithFallback<LeaderboardEntry[]>(`/leaderboard`, () => LEADERBOARD);
  },

  // 分页：排行榜（直接走后端，支持 skip 跳过前 N 项）
  async getLeaderboardPaged(params: { page: number; pageSize?: number; skip?: number }): Promise<Paginated<LeaderboardEntry>> {
    const query = new URLSearchParams();
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    if (params.skip) query.set("skip", String(params.skip));
    const res = await fetch(`${API_BASE}/leaderboard?${query.toString()}`, {
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Paginated<LeaderboardEntry>;
  },

  // ============ 首页统计 ============
  async getStats(): Promise<HomeStats> {
    try {
      const res = await fetch(`${API_BASE}/stats`, {
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as HomeStats;
    } catch {
      // API 不可用时返回全零（真实数据 = 数据库当前状态）
      return {
        totalProblems: 0,
        totalSubmissions: 0,
        todaySubmissions: 0,
        totalUsers: 0,
        ongoingContests: 0,
        upcomingContests: 0,
        acSubmissions: 0,
      };
    }
  },

  // ============ 认证 ============
  // 注意：认证接口不回退到 mock，避免登录失败时变成 neo_coder
  async login(username: string, password: string): Promise<{ ok: boolean; token?: string; user?: User; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error ?? `HTTP ${res.status}` };
      }
      return data as { ok: boolean; token: string; user: User };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  },

  async register(username: string, email: string, password: string): Promise<{ ok: boolean; token?: string; user?: User; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error ?? `HTTP ${res.status}` };
      }
      return data as { ok: boolean; token: string; user: User };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  },

  // ============ Token 验证 ============
  // 用 token 获取当前用户信息（用于启动时刷新）
  async getMe(token: string): Promise<User | null> {
    try {
      const res = await fetch(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return (await res.json()) as User;
    } catch {
      return null;
    }
  },

  // ============ 修改密码（已登录用户） ============
  async changePassword(oldPassword: string, newPassword: string): Promise<{ ok: boolean; error?: string }> {
    try {
      return await userFetch<{ ok: boolean; error?: string }>(`/auth/change-password`, {
        method: "POST",
        body: JSON.stringify({ oldPassword, newPassword }),
      });
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },

  // ============ 管理员重置用户密码 ============
  async adminResetPassword(username: string, newPassword: string): Promise<{ ok: boolean; error?: string }> {
    try {
      return await userFetch<{ ok: boolean; error?: string }>(`/auth/admin-reset-password`, {
        method: "POST",
        body: JSON.stringify({ username, newPassword }),
      });
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },

  // ============ 公共配置：允许的提交语言 ============
  // 用于题目提交页过滤可选语言（不影响自由编辑区 Playground）
  async getAllowedLanguages(): Promise<string[]> {
    try {
      const res = await fetch(`${API_BASE}/config/allowed-languages`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { allowedLanguages: string[] };
      return data.allowedLanguages.length > 0 ? data.allowedLanguages : ["C++", "Python", "Java", "JavaScript"];
    } catch {
      return ["C++", "Python", "Java", "JavaScript"];
    }
  },

  // ============ 健康检查 ============
  async health(): Promise<{ ok: boolean; db: string }> {
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (!res.ok) throw new Error("Health check failed");
      return await res.json();
    } catch {
      return { ok: false, db: "offline" };
    }
  },

  // ============ 管理员 ============
  // 分页：管理员题目列表
  async adminGetProblemsPaged(params: { page: number; pageSize?: number; search?: string }): Promise<Paginated<Problem>> {
    const query = new URLSearchParams();
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    if (params.search) query.set("search", params.search);
    return adminFetch<Paginated<Problem>>(`/admin/problems?${query.toString()}`);
  },

  async adminGetProblem(id: number): Promise<Problem> {
    return adminFetch<Problem>(`/admin/problems/${id}`);
  },

  async adminCreateProblem(payload: Partial<Problem> & { tags?: string[] }): Promise<Problem> {
    const data = await adminFetch<{ ok: boolean; problem: Problem }>(
      "/admin/problems",
      { method: "POST", body: JSON.stringify(payload) },
    );
    return data.problem;
  },

  async adminUpdateProblem(id: number, payload: Partial<Problem> & { tags?: string[] }): Promise<Problem> {
    const data = await adminFetch<{ ok: boolean; problem: Problem }>(
      `/admin/problems/${id}`,
      { method: "PUT", body: JSON.stringify(payload) },
    );
    return data.problem;
  },

  async adminDeleteProblem(id: number): Promise<void> {
    await adminFetch<{ ok: boolean }>(`/admin/problems/${id}`, { method: "DELETE" });
  },

  // ============ 测试数据（zip 上传 + 文件存储） ============
  async adminGetTestcases(problemId: number): Promise<{ ok: boolean; testcases: { index: number; inputSize: number; answerSize: number }[]; count: number }> {
    return adminFetch(`/admin/problems/${problemId}/testcases`);
  },

  async adminUploadTestcases(problemId: number, file: File): Promise<{ ok: boolean; count: number; testcases: { index: number }[] }> {
    const token = getAdminToken();
    if (!token) throw new Error("未登录");
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API_BASE}/admin/problems/${problemId}/testcases`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
    return data;
  },

  async adminDeleteTestcases(problemId: number): Promise<void> {
    await adminFetch<{ ok: boolean }>(`/admin/problems/${problemId}/testcases`, { method: "DELETE" });
  },

  // 上传图片到 Markdown 编辑器（返回 /uploads/... 相对 URL）
  async adminUploadImage(file: File): Promise<{ ok: boolean; url: string; filename: string; size: number }> {
    const token = getAdminToken();
    if (!token) throw new Error("未登录");
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API_BASE}/admin/upload-image`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
    return data;
  },

  adminGetTestcasesDownloadUrl(problemId: number): string {
    return `${API_BASE}/admin/problems/${problemId}/testcases/download`;
  },

  async adminGetTags(): Promise<{ id: number; name: string }[]> {
    return adminFetch<{ id: number; name: string }[]>("/admin/tags");
  },

  async adminCreateTag(name: string): Promise<{ id: number; name: string }> {
    const data = await adminFetch<{ ok: boolean; tag: { id: number; name: string } }>(
      "/admin/tags",
      { method: "POST", body: JSON.stringify({ name }) },
    );
    return data.tag;
  },

  async adminDeleteTag(id: number): Promise<void> {
    await adminFetch<{ ok: boolean }>(`/admin/tags/${id}`, { method: "DELETE" });
  },

  adminGetToken: () => getAdminToken(),

  async adminGetConfig(): Promise<SiteConfig> {
    return adminFetch<SiteConfig>("/admin/config");
  },

  // 公开端点：获取站点功能开关（无需登录）
  async getFeatureFlags(): Promise<{ allowUserCreateTeam: boolean }> {
    try {
      const res = await fetch(`${API_BASE}/config/feature-flags`);
      if (!res.ok) return { allowUserCreateTeam: true };
      return (await res.json()) as { allowUserCreateTeam: boolean };
    } catch {
      return { allowUserCreateTeam: true };
    }
  },

  async adminUpdateConfig(config: Partial<SiteConfig>): Promise<SiteConfig> {
    const data = await adminFetch<{ ok: boolean; config: SiteConfig }>(
      "/admin/config",
      { method: "PUT", body: JSON.stringify(config) },
    );
    return data.config;
  },

  // 重建判题容器预热池（管理员修改 CPU 核心数后调用）
  async adminRebuildWarmPool(): Promise<{
    ok: boolean;
    rebuilt: string[];
    failed: { language: string; error: string }[];
    cpuCores: number;
    message: string;
  }> {
    return adminFetch("/admin/rebuild-warm-pool", { method: "POST" });
  },

  async adminGetUsersPaged(params: { page: number; pageSize?: number; search?: string }): Promise<Paginated<{ id: string; username: string; avatar: string; email: string; bio: string; role: string; rating: number; maxRating: number; title: string; joinedAt: number; storageQuota: number; usedBytes: number; solvedCount: number; submissionCount: number; acRate: number }>> {
    const query = new URLSearchParams();
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    if (params.search) query.set("search", params.search);
    return adminFetch(`/admin/users?${query.toString()}`);
  },

  async adminUpdateUserRole(id: string, role: "user" | "admin" | "banned" | "problem_setter"): Promise<void> {
    await adminFetch<{ ok: boolean }>(`/admin/users/${id}/role`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    });
  },

  // 管理员编辑用户资料：头像 / 标题 / 简介 / 邮箱 / Rating / 最大 Rating
  async adminUpdateUserProfile(
    id: string,
    payload: {
      avatar?: string;
      title?: string;
      bio?: string;
      email?: string;
      rating?: number;
      maxRating?: number;
    },
  ): Promise<{ ok: boolean }> {
    return adminFetch<{ ok: boolean }>(`/admin/users/${id}/profile`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async adminGetDashboard(): Promise<{
    problems: number;
    users: number;
    submissions: number;
    contests: number;
    todaySubmissions: number;
  }> {
    return adminFetch("/admin/dashboard");
  },

  // ============ 管理员：重测提交 ============
  // 单条重测：将提交状态置为 Pending，judge-worker 会自动重新判题
  async adminRejudgeSubmission(id: string): Promise<{ ok: boolean; id: string }> {
    return adminFetch(`/admin/submissions/${id}/rejudge`, { method: "POST" });
  },

  // 批量重测：按 problemId / status / language / contestId 过滤
  async adminRejudgeBatch(params: {
    problemId?: number;
    status?: string;
    language?: string;
    contestId?: number;
  }): Promise<{ ok: boolean; affected: number }> {
    return adminFetch("/admin/submissions/rejudge-batch", {
      method: "POST",
      body: JSON.stringify(params),
    });
  },

  // ============ 管理员-比赛 CRUD ============
  async adminGetContestsPaged(params: { page: number; pageSize?: number; search?: string }): Promise<Paginated<Contest>> {
    const query = new URLSearchParams();
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    if (params.search) query.set("search", params.search);
    return adminFetch<Paginated<Contest>>(`/admin/contests?${query.toString()}`);
  },

  async adminGetContest(id: number): Promise<Contest> {
    return adminFetch<Contest>(`/admin/contests/${id}`);
  },

  async adminCreateContest(payload: Partial<Contest> & { problemIds?: number[] }): Promise<Contest> {
    const data = await adminFetch<{ ok: boolean; contest: Contest }>(
      "/admin/contests",
      { method: "POST", body: JSON.stringify(payload) },
    );
    return data.contest;
  },

  async adminUpdateContest(id: number, payload: Partial<Contest> & { problemIds?: number[] }): Promise<Contest> {
    const data = await adminFetch<{ ok: boolean; contest: Contest }>(
      `/admin/contests/${id}`,
      { method: "PUT", body: JSON.stringify(payload) },
    );
    return data.contest;
  },

  async adminDeleteContest(id: number): Promise<void> {
    await adminFetch<{ ok: boolean }>(`/admin/contests/${id}`, { method: "DELETE" });
  },

  // 手动结算比赛 Rating（force=true 会重置 rating_settled 后重新计算）
  async adminSettleContest(id: number, force = false): Promise<{ settled: boolean; participants: number; skipped?: string }> {
    const data = await adminFetch<{ ok: boolean; settled: boolean; participants: number; skipped?: string }>(
      `/admin/contests/${id}/settle${force ? "?force=true" : ""}`,
      { method: "POST" },
    );
    return { settled: data.settled, participants: data.participants, skipped: data.skipped };
  },

  async adminSyncContestStatus(): Promise<{ ok: boolean; synced: number }> {
    return adminFetch("/admin/contests/sync-status", { method: "POST" });
  },

  // ============ 用户文件管理（多文件存储） ============
  async getQuota(): Promise<{
    ok: boolean;
    used: number;
    quota: number;
    remaining: number;
    usedMB: number;
    quotaMB: number;
  }> {
    return userFetch("/files/quota");
  },

  async listFiles(problemId?: number): Promise<UserFile[]> {
    const qs = problemId ? `?problemId=${problemId}` : "";
    return userFetch(`/files${qs}`);
  },

  async getFile(id: string): Promise<UserFile> {
    return userFetch(`/files/${id}`);
  },

  async createFile(payload: {
    name: string;
    content: string;
    language?: string;
    problemId?: number | null;
  }): Promise<{ ok: boolean; file: UserFile }> {
    return userFetch("/files", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async updateFile(
    id: string,
    payload: { name?: string; content?: string; language?: string },
  ): Promise<{ ok: boolean; file: UserFile }> {
    return userFetch(`/files/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async deleteFile(id: string): Promise<{ ok: boolean }> {
    return userFetch(`/files/${id}`, { method: "DELETE" });
  },

  async deleteFilesByProblem(problemId: number): Promise<{ ok: boolean; deleted: number }> {
    return userFetch(`/files?problemId=${problemId}`, { method: "DELETE" });
  },

  // ============ 管理员：用户配额管理 ============
  async adminUpdateUserQuota(
    id: string,
    quotaBytes: number,
  ): Promise<{ ok: boolean; storageQuota: number; usedBytes: number }> {
    return adminFetch(`/admin/users/${id}/quota`, {
      method: "PUT",
      body: JSON.stringify({ quotaBytes }),
    });
  },

  async adminGetUserStorage(id: string): Promise<{
    ok: boolean;
    id: string;
    username: string;
    storageQuota: number;
    usedBytes: number;
    fileCount: number;
  }> {
    return adminFetch(`/admin/users/${id}/storage`);
  },

  // ============ AI 代码检测测试 ============
  // 管理员提交一段代码，返回四层检测结果：
  //   L1 启发式预筛 + L2 本地 ML 风格分类器 + L3 DeepSeek LLM + 融合分数
  async adminTestAiDetection(params: {
    code: string;
    language?: string;
    forceLlm?: boolean;
  }): Promise<{
    ok: boolean;
    result: {
      heuristic_score: number;
      heuristic_reasons: string[];
      local_ml_score: number;
      local_ml_features: {
        token_entropy: number;
        identifier_diversity: number;
        line_length_stddev: number;
        brace_depth_stddev: number;
        comment_density: number;
        naming_entropy: number;
        avg_token_length: number;
        blank_line_ratio: number;
      };
      local_ml_reasons: string[];
      llm_called: boolean;
      llm_result: {
        ai_probability: number;
        confidence: "high" | "medium" | "low";
        reasons: string[];
        indicators?: {
          comment_density?: string;
          naming_style?: string;
          structure?: string;
          ai_markers?: string[];
        };
      } | null;
      final_score: number;
      detector: string;
      api_key_configured: boolean;
    };
  }> {
    return adminFetch("/admin/test-ai-detection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  },

  // ============ 第四层：综合作弊嫌疑度查询 ============
  // 查询指定比赛用户的综合作弊嫌疑度（融合 AI 检测 + 代码相似度 + 失焦 + IP + 行为异常）
  // 返回"建议人工复核"的嫌疑度分级，而非自动定罪
  async adminGetSuspicion(params: {
    contestId: number;
    userId: string;
    submissionId?: string;
  }): Promise<{
    ok: boolean;
    result: {
      score: number;
      level: "正常" | "可疑" | "高度可疑";
      recommendation: string;
      ai_probability: number;
      local_ml_score: number;
      heuristic_score: number;
      evidence: Array<{
        type: string;
        weight: number;
        description: string;
        detail?: any;
      }>;
    };
  }> {
    const query = new URLSearchParams();
    query.set("contestId", String(params.contestId));
    query.set("userId", params.userId);
    if (params.submissionId) query.set("submissionId", params.submissionId);
    return adminFetch(`/admin/suspicion?${query.toString()}`);
  },

  // 获取 AI 检测配置（API Key 掩码处理）
  async adminGetAiDetectionConfig(): Promise<{
    ok: boolean;
    apiKey: string;          // 掩码格式：sk-xxx...xxxx
    apiKeyConfigured: boolean;
    model: string;
    enableThinking: boolean;
    endpoint: string;
  }> {
    return adminFetch("/admin/ai-detection/config");
  },

  // 保存 AI 检测配置
  // apiKey 为掩码格式时不更新；传空字符串清空；传新值覆盖
  async adminSaveAiDetectionConfig(params: {
    apiKey?: string;
    model?: string;
    enableThinking?: boolean;
  }): Promise<{
    ok: boolean;
    apiKey: string;
    apiKeyConfigured: boolean;
    model: string;
    enableThinking: boolean;
  }> {
    return adminFetch("/admin/ai-detection/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  },

  async adminGetAiDetectionStatus(): Promise<{
    ok: boolean;
    apiKeyConfigured: boolean;
    endpoint: string;
  }> {
    return adminFetch("/admin/ai-detection/status");
  },

  // ============ 练习 AI 检测开关 ============
  // 控制日常做题练习（非比赛提交）是否进行 AI 检测
  async adminGetPracticeAiDetection(): Promise<{ ok: boolean; enabled: boolean }> {
    return adminFetch("/admin/practice-ai-detection");
  },
  async adminSetPracticeAiDetection(enabled: boolean): Promise<{ ok: boolean; enabled: boolean }> {
    return adminFetch("/admin/practice-ai-detection", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
  },

  // ============ 站点提醒管理（管理员） ============
  async adminListAnnouncements(): Promise<{
    ok: boolean;
    announcements: Array<{
      id: number;
      title: string;
      content: string;
      severity: "info" | "warning" | "important";
      isActive: boolean;
      createdBy: string;
      createdAt: number;
      updatedAt: number;
      targetUserId: string | null;
      targetUsername: string | null;
    }>;
  }> {
    return adminFetch("/admin/announcements");
  },
  async adminCreateAnnouncement(params: {
    title: string;
    content: string;
    severity?: "info" | "warning" | "important";
  }): Promise<{ ok: boolean; id: number }> {
    return adminFetch("/admin/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  },
  async adminUpdateAnnouncement(
    id: number,
    params: {
      title?: string;
      content?: string;
      severity?: "info" | "warning" | "important";
      isActive?: boolean;
    },
  ): Promise<{ ok: boolean }> {
    return adminFetch(`/admin/announcements/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  },
  async adminDeleteAnnouncement(id: number): Promise<{ ok: boolean }> {
    return adminFetch(`/admin/announcements/${id}`, { method: "DELETE" });
  },

  // ============ 管理员用户管理 ============
  // 创建用户
  async adminCreateUser(params: {
    username: string;
    email?: string;
    password: string;
    role?: "user" | "admin" | "banned" | "problem_setter";
  }): Promise<{ ok: boolean; id: string; username: string; role: string }> {
    return adminFetch("/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  },
  // 删除用户
  async adminDeleteUser(id: string): Promise<{ ok: boolean }> {
    return adminFetch(`/admin/users/${id}`, { method: "DELETE" });
  },
  // 给用户单独发送通知
  async adminSendUserNotification(
    userId: string,
    params: {
      title: string;
      content: string;
      severity?: "info" | "warning" | "important";
    },
  ): Promise<{ ok: boolean; id: number }> {
    return adminFetch(`/admin/users/${userId}/notification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  },

  // ============ 管理员端：题解审核 ============
  async adminListSolutionsForReview(params: {
    status?: "pending" | "approved" | "rejected" | "all";
    page: number;
    pageSize?: number;
  }): Promise<Paginated<{
    id: string;
    problemId: number;
    problemTitle: string;
    authorId: string;
    authorName: string;
    authorAvatar: string | null;
    title: string;
    content: string;
    language: string | null;
    reviewStatus: "pending" | "approved" | "rejected";
    reviewReason: string | null;
    reviewedAt: number | null;
    isHidden: boolean;
    likeCount: number;
    viewCount: number;
    createdAt: number;
  }>> {
    const query = new URLSearchParams();
    query.set("status", params.status ?? "pending");
    query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    return adminFetch(`/admin/solutions/review?${query.toString()}`);
  },
  async adminReviewSolution(
    id: string,
    action: "approve" | "reject",
    reason?: string,
  ): Promise<{ ok: boolean; reviewStatus: string; reviewedAt: number }> {
    return adminFetch(`/admin/solutions/${id}/review`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason }),
    });
  },
  async adminResetSolutionReview(id: string): Promise<{ ok: boolean }> {
    return adminFetch(`/admin/solutions/${id}/review/reset`, { method: "PUT" });
  },

  // ============ 用户端：站点提醒 ============
  // 查询当前用户未读的提醒（登录后弹窗显示）
  async getPendingAnnouncements(): Promise<{
    ok: boolean;
    announcements: Array<{
      id: number;
      title: string;
      content: string;
      severity: "info" | "warning" | "important";
      isActive: boolean;
      createdAt: number;
      readAt?: number | null;
      targetUserId?: string | null;
    }>;
  }> {
    return userFetch("/announcements/pending");
  },
  // 标记提醒为已读（之后不再弹窗）
  async markAnnouncementRead(id: number): Promise<{ ok: boolean }> {
    return userFetch(`/announcements/${id}/read`, { method: "POST" });
  },

  // ============ 团队 ============
  // 团队列表（带搜索 + 分页）。不传 page 时返回全部（向后兼容）
  async getTeams(params?: { search?: string; page?: number; pageSize?: number }): Promise<Paginated<Team> | { items: Team[] }> {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.page) query.set("page", String(params.page));
    if (params?.pageSize) query.set("pageSize", String(params.pageSize));
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      const res = await fetch(`${API_BASE}/teams?${query.toString()}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as Paginated<Team> | { items: Team[] };
    } catch {
      return { items: [] };
    }
  },

  // 我加入的团队
  async getMyTeams(): Promise<Team[]> {
    try {
      return await userFetch<{ items: Team[] }>(`/teams/my/teams`).then((d) => d.items);
    } catch {
      return [];
    }
  },

  async getTeam(id: number): Promise<Team> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/teams/${id}`, { headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error ?? `HTTP ${res.status}`);
    }
    const data = await res.json();
    return data.team as Team;
  },

  async createTeam(data: {
    name: string;
    description?: string;
    visibility?: TeamVisibility;
  }): Promise<{ ok: boolean; team: { id: number; slug: string } }> {
    return userFetch(`/teams`, { method: "POST", body: JSON.stringify(data) });
  },

  async updateTeam(
    id: number,
    data: { name?: string; description?: string; visibility?: TeamVisibility },
  ): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}`, { method: "PUT", body: JSON.stringify(data) });
  },

  async deleteTeam(id: number): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}`, { method: "DELETE" });
  },

  // 成员列表
  async getTeamMembers(id: number): Promise<TeamMember[]> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      const res = await fetch(`${API_BASE}/teams/${id}/members`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.items as TeamMember[];
    } catch {
      return [];
    }
  },

  async joinTeam(id: number): Promise<{ ok: boolean; status?: string }> {
    return userFetch(`/teams/${id}/join`, { method: "POST" });
  },

  async leaveTeam(id: number): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}/leave`, { method: "POST" });
  },

  async inviteUser(id: number, username: string): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}/invite`, {
      method: "POST",
      body: JSON.stringify({ username }),
    });
  },

  async acceptInvite(id: number): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}/accept-invite`, { method: "POST" });
  },

  async approveRequest(id: number, userId: string): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}/approve/${userId}`, { method: "POST" });
  },

  async rejectRequest(id: number, userId: string): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}/reject/${userId}`, { method: "POST" });
  },

  async updateMemberRole(id: number, userId: string, role: TeamMemberRole): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}/members/${userId}/role`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    });
  },

  async transferOwnership(id: number, userId: string): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${id}/transfer/${userId}`, { method: "POST" });
  },

  // 待审批申请/邀请列表
  async getTeamRequests(id: number): Promise<Array<TeamMember & { status: string }>> {
    return userFetch<{ items: Array<TeamMember & { status: string }> }>(`/teams/${id}/requests`).then((d) => d.items);
  },

  // 团队资源聚合（题目/比赛/题解/讨论）
  async getTeamResources(id: number): Promise<TeamResources> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      const res = await fetch(`${API_BASE}/teams/${id}/resources`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as TeamResources;
    } catch {
      return { problems: [], contests: [], solutions: [], discussions: [] };
    }
  },

  // ============ 团队题目管理 ============
  async getTeamProblems(id: number): Promise<TeamProblemItem[]> {
    const headers: Record<string, string> = {};
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      const res = await fetch(`${API_BASE}/teams/${id}/problems`, { headers });
      if (!res.ok) return [];
      return (await res.json()) as TeamProblemItem[];
    } catch {
      return [];
    }
  },

  async addProblemToTeam(teamId: number, problemId: number, teamVisibility: "public" | "team_only"): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${teamId}/problems/${problemId}`, {
      method: "POST",
      body: JSON.stringify({ teamVisibility }),
    });
  },

  async removeProblemFromTeam(teamId: number, problemId: number): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${teamId}/problems/${problemId}`, { method: "DELETE" });
  },

  async updateTeamProblemVisibility(teamId: number, problemId: number, teamVisibility: "public" | "team_only"): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${teamId}/problems/${problemId}/visibility`, {
      method: "PUT",
      body: JSON.stringify({ teamVisibility }),
    });
  },

  // ============ 团队题单管理 ============
  async getTeamLists(id: number): Promise<TeamProblemList[]> {
    const headers: Record<string, string> = {};
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
      const res = await fetch(`${API_BASE}/teams/${id}/lists`, { headers });
      if (!res.ok) return [];
      return (await res.json()) as TeamProblemList[];
    } catch {
      return [];
    }
  },

  async createTeamList(teamId: number, data: { name: string; description?: string; isHidden?: boolean }): Promise<{ ok: boolean; id: number }> {
    return userFetch(`/teams/${teamId}/lists`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updateTeamList(teamId: number, listId: number, data: { name?: string; description?: string; isHidden?: boolean; sortOrder?: number }): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${teamId}/lists/${listId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  async deleteTeamList(teamId: number, listId: number): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${teamId}/lists/${listId}`, { method: "DELETE" });
  },

  async getTeamListDetail(teamId: number, listId: number): Promise<TeamProblemListDetail> {
    const headers: Record<string, string> = {};
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/teams/${teamId}/lists/${listId}`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as TeamProblemListDetail;
  },

  async addProblemToList(teamId: number, listId: number, problemId: number): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${teamId}/lists/${listId}/problems/${problemId}`, { method: "POST" });
  },

  async removeProblemFromList(teamId: number, listId: number, problemId: number): Promise<{ ok: boolean }> {
    return userFetch(`/teams/${teamId}/lists/${listId}/problems/${problemId}`, { method: "DELETE" });
  },

  // ============ 讨论区 / 题解区 ============
  // 获取题目讨论区列表（顶级评论 + 回复）
  async getDiscussions(problemId: number): Promise<Discussion[]> {
    try {
      const headers: Record<string, string> = {};
      const token = getAdminToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/community/${problemId}/discussions`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as Discussion[];
    } catch {
      return [];
    }
  },

  // 创建评论 / 回复
  async createDiscussion(
    problemId: number,
    data: {
      content: string;
      parentId?: string | null;
      isSpoiler?: boolean;
      teamId?: number | null;
      teamVisibility?: ResourceTeamVisibility;
    },
  ): Promise<Discussion> {
    return userFetch<Discussion>(`/community/${problemId}/discussions`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  // 点赞 / 取消点赞 评论
  async toggleDiscussionLike(id: string): Promise<{ ok: boolean; liked: boolean }> {
    return userFetch(`/community/discussions/${id}/like`, { method: "POST" });
  },

  // 删除评论（作者或管理员）
  async deleteDiscussion(id: string): Promise<{ ok: boolean }> {
    return userFetch(`/community/discussions/${id}`, { method: "DELETE" });
  },

  // 获取题解列表
  async getSolutions(problemId: number): Promise<Solution[]> {
    try {
      const headers: Record<string, string> = {};
      const token = getAdminToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/community/${problemId}/solutions`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as Solution[];
    } catch {
      return [];
    }
  },

  // 获取题解详情
  async getSolution(id: string): Promise<Solution> {
    const headers: Record<string, string> = {};
    const token = getAdminToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/community/solutions/${id}`, { headers });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody?.error ?? `HTTP ${res.status}`);
    }
    return (await res.json()) as Solution;
  },

  // 创建题解（需登录 + 已 AC 此题）
  async createSolution(
    problemId: number,
    data: {
      title: string;
      content: string;
      language?: Language | null;
      teamId?: number | null;
      teamVisibility?: ResourceTeamVisibility;
    },
  ): Promise<{ ok: boolean; id: string }> {
    return userFetch(`/community/${problemId}/solutions`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  // 点赞 / 取消点赞 题解
  async toggleSolutionLike(id: string): Promise<{ ok: boolean; liked: boolean }> {
    return userFetch(`/community/solutions/${id}/like`, { method: "POST" });
  },

  // 删除题解（作者或管理员）
  async deleteSolution(id: string): Promise<{ ok: boolean }> {
    return userFetch(`/community/solutions/${id}`, { method: "DELETE" });
  },

  // ============ 防作弊 ============
  // 上报窗口失焦/获焦事件（比赛页面客户端调用）
  async reportFocusEvent(data: {
    contestId: number;
    eventType: "blur" | "focus";
    durationMs?: number | null;
    problemId?: number | null;
  }): Promise<{ ok: boolean }> {
    try {
      return await userFetch(`/anticheat/focus-event`, {
        method: "POST",
        body: JSON.stringify(data),
      });
    } catch {
      return { ok: false };
    }
  },

  // 当前用户在某场比赛的失焦事件 + 摘要
  async getMyFocusEvents(contestId: number): Promise<{ items: FocusEvent[]; summary: FocusEventSummary }> {
    try {
      const data = await userFetch<{ items: FocusEvent[]; summary: FocusEventSummary }>(
        `/anticheat/contests/${contestId}/my-focus-events`,
      );
      return { items: data.items, summary: data.summary };
    } catch {
      return { items: [], summary: { blurCount: 0, totalBlurMs: 0 } };
    }
  },

  // 某场比赛的作弊警报（管理员/团队管理员）
  async getContestAlerts(
    contestId: number,
    params?: { status?: string; type?: string; severity?: string; page?: number; pageSize?: number },
  ): Promise<CheatingAlert[] | Paginated<CheatingAlert>> {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.type) query.set("type", params.type);
    if (params?.severity) query.set("severity", params.severity);
    if (params?.page) query.set("page", String(params.page));
    if (params?.pageSize) query.set("pageSize", String(params.pageSize));
    const qs = query.toString();
    const data = await userFetch<{ items: CheatingAlert[] } & Partial<Paginated<CheatingAlert>>>(
      `/anticheat/contests/${contestId}/alerts${qs ? `?${qs}` : ""}`,
    );
    return data as CheatingAlert[] | Paginated<CheatingAlert>;
  },

  // 全局警报列表（管理员）
  async getAnticheatAlerts(params?: {
    status?: string;
    type?: string;
    severity?: string;
    contestId?: number;
    page?: number;
    pageSize?: number;
  }): Promise<CheatingAlert[] | Paginated<CheatingAlert>> {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.type) query.set("type", params.type);
    if (params?.severity) query.set("severity", params.severity);
    if (params?.contestId) query.set("contestId", String(params.contestId));
    if (params?.page) query.set("page", String(params.page));
    if (params?.pageSize) query.set("pageSize", String(params.pageSize));
    const qs = query.toString();
    const data = await userFetch<{ items: CheatingAlert[] } & Partial<Paginated<CheatingAlert>>>(
      `/anticheat/alerts${qs ? `?${qs}` : ""}`,
    );
    return data as CheatingAlert[] | Paginated<CheatingAlert>;
  },

  // 审核警报
  async reviewAlert(
    id: number,
    status: CheatingAlertStatus,
    note?: string,
  ): Promise<{ ok: boolean }> {
    return userFetch(`/anticheat/alerts/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ status, note }),
    });
  },

  // 防作弊统计概览
  async getAnticheatStats(contestId?: number): Promise<CheatingStats> {
    const qs = contestId ? `?contestId=${contestId}` : "";
    try {
      const data = await userFetch<CheatingStats>(`/anticheat/stats${qs}`);
      return data;
    } catch {
      return { total: 0, byStatus: {}, byType: {}, bySeverity: {} };
    }
  },
};

// ============ 用户鉴权 fetch 封装 ============
// 与 adminFetch 类似，但用于普通用户接口（如 /files/*）
async function userFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getAdminToken(); // token 存储在同一位置，复用即可
  if (!token) throw new Error("请先登录");
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

// ============ 类型定义 ============
interface UserFile {
  id: string;
  userId: string;
  name: string;
  language: string;
  content: string;
  size: number;
  problemId: number | null;
  createdAt: number;
  updatedAt: number;
}
