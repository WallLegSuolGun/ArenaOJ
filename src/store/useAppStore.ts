import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { User, Submission, Language, Difficulty } from "@/types";
import { api } from "@/lib/api";

interface ProblemFilter {
  difficulty?: Difficulty;
  tags: string[];
  status?: "solved" | "unsolved";
  search: string;
}

// 编辑器偏好设置（持久化到 localStorage）
interface EditorSettings {
  fontSize: number;
  lineNumbers: boolean;
  wordWrap: boolean;
  tabSize: number;
  minimap: boolean;
}

interface AppState {
  // 当前登录用户
  currentUser: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isAuthLoading: boolean;

  // 题目筛选
  problemFilter: ProblemFilter;

  // 最近提交
  currentSubmission: Submission | null;
  isSubmitting: boolean;

  // 编辑器偏好
  editorLanguage: Language;
  editorTheme: "dark" | "light";
  editorSettings: EditorSettings;

  // Actions
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (username: string, email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  refreshCurrentUser: () => Promise<void>;
  setProblemFilter: (filter: Partial<ProblemFilter>) => void;
  submitCode: (problemId: number, code: string, language: Language, contestId?: number, isPublic?: boolean, o2?: boolean) => Promise<Submission>;
  clearCurrentSubmission: () => void;
  setEditorLanguage: (lang: Language) => void;
  setEditorSettings: (settings: Partial<EditorSettings>) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      currentUser: null,
      token: null,
      isAuthenticated: false,
      isAuthLoading: false,

      problemFilter: {
        tags: [],
        search: "",
      },

      currentSubmission: null,
      isSubmitting: false,

      editorLanguage: "C++",
      editorTheme: "dark",
      editorSettings: {
        fontSize: 13,
        lineNumbers: true,
        wordWrap: false,
        tabSize: 4,
        minimap: false,
      },

      login: async (username, password) => {
        set({ isAuthLoading: true });
        try {
          const res = await api.login(username, password);
          if (res.ok && res.user) {
            set({ currentUser: res.user, token: res.token ?? null, isAuthenticated: true });
            return { ok: true };
          }
          return { ok: false, error: "用户名或密码错误" };
        } catch (err) {
          return { ok: false, error: (err as Error).message };
        } finally {
          set({ isAuthLoading: false });
        }
      },

      register: async (username, email, password) => {
        set({ isAuthLoading: true });
        try {
          const res = await api.register(username, email, password);
          if (res.ok && res.user) {
            set({ currentUser: res.user, token: res.token ?? null, isAuthenticated: true });
            return { ok: true };
          }
          return { ok: false, error: "注册失败" };
        } catch (err) {
          return { ok: false, error: (err as Error).message };
        } finally {
          set({ isAuthLoading: false });
        }
      },

      logout: () => set({ currentUser: null, token: null, isAuthenticated: false }),

      // 启动时调用：用 token 重新获取最新的用户信息
      // 这样即使数据库中用户信息变化（比如 rating 更新、角色变更），
      // 或者旧的 mock 数据残留在 localStorage 中，都能得到真实数据
      refreshCurrentUser: async () => {
        const token = get().token;
        if (!token) {
          set({ currentUser: null, isAuthenticated: false });
          return;
        }
        const user = await api.getMe(token);
        if (user) {
          set({ currentUser: user, isAuthenticated: true });
        } else {
          // token 无效，清空登录态
          set({ currentUser: null, token: null, isAuthenticated: false });
        }
      },

      setProblemFilter: (filter) =>
        set((state) => ({
          problemFilter: { ...state.problemFilter, ...filter },
        })),

      submitCode: async (problemId, code, language, contestId, isPublic, o2) => {
        const user = get().currentUser;
        if (!user) {
          throw new Error("未登录，请先登录");
        }
        set({ isSubmitting: true, currentSubmission: null });
        try {
          const sub = await api.submitCode({
            problemId,
            userId: user.id,
            language,
            code,
            contestId,
            isPublic,
            o2,
          });
          set({ currentSubmission: sub });

          // 异步判题：轮询直到终态
          const pollSubmission = async (submissionId: string) => {
            const terminal = new Set(["AC", "WA", "TLE", "MLE", "RE", "CE"]);
            for (let i = 0; i < 120; i++) {
              await new Promise((r) => setTimeout(r, 500));
              try {
                const latest = await api.getSubmission(submissionId);
                set({ currentSubmission: latest });
                if (terminal.has(latest.status)) return;
              } catch {
                // 网络错误继续轮询
              }
            }
          };
          void pollSubmission(sub.id);

          return sub;
        } finally {
          set({ isSubmitting: false });
        }
      },

      clearCurrentSubmission: () => set({ currentSubmission: null }),

      setEditorLanguage: (lang) => set({ editorLanguage: lang }),

      setEditorSettings: (settings) =>
        set((state) => ({
          editorSettings: { ...state.editorSettings, ...settings },
        })),
    }),
    {
      name: "codearena-storage",
      partialize: (state) => ({
        editorLanguage: state.editorLanguage,
        editorSettings: state.editorSettings,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
        currentUser: state.currentUser,
      }),
    },
  ),
);
