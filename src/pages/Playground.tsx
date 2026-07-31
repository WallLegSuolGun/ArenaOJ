import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, Play, RotateCcw, Terminal, Loader2,
  Save, Download, Upload, Copy, Settings, Check, FileCode2,
  ChevronRight, FilePlus, Trash2, HardDrive, Cloud, CloudOff,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { useModal } from "@/components/ui/Modal";
import type { Language } from "@/types";
import { Card } from "@/components/ui/Card";
import CodeEditor, { DEFAULT_SNIPPETS } from "@/components/problem/CodeEditor";
import { cn, useIsMobile } from "@/lib/utils";

const LANGUAGES: Language[] = ["C++", "Python", "Java", "JavaScript"];

const FILE_EXTENSIONS: Record<Language, string> = {
  "C++": "cpp",
  Python: "py",
  Java: "java",
  JavaScript: "js",
};

const PLAYGROUND_DRAFT_KEY = "codearena-playground-draft";
const PLAYGROUND_LAST_FILE_KEY = "codearena-playground-last-file";
const PLAYGROUND_HEIGHT_KEY = "codearena-playground-height";
const PLAYGROUND_EDITOR_HEIGHT_KEY = "codearena-playground-editor-height"; // 代码编辑器独立高度
const PLAYGROUND_DEFAULT_HEIGHT_OFFSET = 160; // 默认高度 = 100vh - 160px（桌面端，留出更多编辑空间）
const PLAYGROUND_MOBILE_HEIGHT_OFFSET = 220; // 移动端预留高度
const PLAYGROUND_MIN_HEIGHT = 480; // 最小高度
const PLAYGROUND_MAX_HEIGHT = 4000; // 最大高度
const EDITOR_DEFAULT_HEIGHT = 800; // 代码编辑器默认高度（较原来 100% 填充翻倍）
const EDITOR_MIN_HEIGHT = 300; // 代码编辑器最小高度
const EDITOR_MAX_HEIGHT = 2400; // 代码编辑器最大高度

interface PlaygroundDraft {
  code: string;
  language: Language;
  stdin: string;
  savedAt: number;
}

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

interface QuotaInfo {
  used: number;
  quota: number;
  remaining: number;
  usedMB: number;
  quotaMB: number;
}

function loadDraft(): PlaygroundDraft | null {
  try {
    const raw = localStorage.getItem(PLAYGROUND_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed.code !== "string") return null;
    return {
      code: parsed.code,
      language: parsed.language ?? "C++",
      stdin: parsed.stdin ?? "",
      savedAt: Number(parsed.savedAt) || 0,
    };
  } catch {
    return null;
  }
}

function saveDraft(draft: Omit<PlaygroundDraft, "savedAt">): number {
  const savedAt = Date.now();
  try {
    localStorage.setItem(PLAYGROUND_DRAFT_KEY, JSON.stringify({ ...draft, savedAt }));
  } catch {
    // 静默失败
  }
  return savedAt;
}

function inferLanguageFromName(name: string): Language {
  const lower = name.toLowerCase();
  if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".cxx") || lower.endsWith(".c")) return "C++";
  if (lower.endsWith(".py")) return "Python";
  if (lower.endsWith(".java")) return "Java";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "JavaScript";
  return "C++";
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 5000) return "刚刚";
  if (diff < 60000) return `${Math.floor(diff / 1000)} 秒前`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  return `${Math.floor(diff / 86400000)} 天前`;
}

interface RunResult {
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  timeMs: number;
  memoryKB: number;
  timedOut: boolean;
  oomKilled: boolean;
  errorMessage?: string;
}

export default function Playground() {
  const { editorSettings, setEditorSettings, currentUser, isAuthenticated } = useAppStore();
  const modal = useModal();
  const isMobile = useIsMobile();
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState<Language>("C++");
  const [stdin, setStdin] = useState("");
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [showCopiedToast, setShowCopiedToast] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef = useRef(false);
  const autoOpenAttemptedRef = useRef(false);

  // 各模块可拖拽调整大小（全部持久化到 localStorage，实现"保存编辑器布局"）
  // 布局 key 集中定义，便于统一管理与清理
  const LAYOUT_KEYS = {
    sidebar: "codearena-playground-sidebar-width",
    editorPct: "codearena-playground-editor-pct",
    stdinPct: "codearena-playground-stdin-pct",
  } as const;

  // 读取持久化数值，失败/越界则回退到默认值
  const loadPersisted = (key: string, def: number, min: number, max: number): number => {
    try {
      const v = localStorage.getItem(key);
      if (v == null) return def;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) return def;
      return n;
    } catch { return def; }
  };
  const persist = (key: string, value: number) => {
    try { localStorage.setItem(key, String(value)); } catch { /* ignore */ }
  };

  const [sidebarWidth, setSidebarWidth] = useState<number>(() =>
    loadPersisted(LAYOUT_KEYS.sidebar, 256, 180, 480),
  );
  const [editorPct, setEditorPct] = useState<number>(() =>
    loadPersisted(LAYOUT_KEYS.editorPct, 50, 20, 80),
  );
  const [stdinPct, setStdinPct] = useState<number>(() =>
    loadPersisted(LAYOUT_KEYS.stdinPct, 50, 15, 85),
  );
  const mainAreaRef = useRef<HTMLDivElement>(null);

  // 拖拽手柄释放时持久化当前布局（避免每次拖拽都写 localStorage）
  // 这里简化为每次值变化都写一次，localStorage 写入成本很低
  const setSidebarWidthPersist = (w: number) => {
    const clamped = Math.max(180, Math.min(480, w));
    setSidebarWidth(clamped);
    persist(LAYOUT_KEYS.sidebar, clamped);
  };
  const setEditorPctPersist = (p: number) => {
    const clamped = Math.max(20, Math.min(80, p));
    setEditorPct(clamped);
    persist(LAYOUT_KEYS.editorPct, clamped);
  };
  const setStdinPctPersist = (p: number) => {
    const clamped = Math.max(15, Math.min(85, p));
    setStdinPct(clamped);
    persist(LAYOUT_KEYS.stdinPct, clamped);
  };
  const rightColRef = useRef<HTMLDivElement>(null);

  // 移动端 Tab 切换：编辑器 / 输入 / 输出（竖屏时只显示一个面板，避免被挤压）
  const [mobileTab, setMobileTab] = useState<"editor" | "stdin" | "stdout">("editor");
  // 移动端文件面板：默认收起以最大化编辑器
  const [mobileShowFiles, setMobileShowFiles] = useState(false);

  // 整体高度可拖拽拉长（持久化到 localStorage），用户可纵向拖拽底部手柄扩展编辑区
  const defaultHeight = typeof window !== "undefined"
    ? Math.max(PLAYGROUND_MIN_HEIGHT, window.innerHeight - (isMobile ? PLAYGROUND_MOBILE_HEIGHT_OFFSET : PLAYGROUND_DEFAULT_HEIGHT_OFFSET))
    : 600;
  const [playgroundHeight, setPlaygroundHeight] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(PLAYGROUND_HEIGHT_KEY);
      if (saved) {
        const n = Number(saved);
        if (Number.isFinite(n) && n >= PLAYGROUND_MIN_HEIGHT && n <= PLAYGROUND_MAX_HEIGHT) return n;
      }
    } catch { /* ignore */ }
    return defaultHeight;
  });
  const [resizingHeight, setResizingHeight] = useState(false);
  const heightDragStartRef = useRef<{ y: number; h: number } | null>(null);

  // 代码编辑器独立高度（可拖拽调整，持久化到 localStorage）
  // 默认 800px，较原来 100% 填充（约 400px）翻倍，提供更大编辑空间
  const [editorHeight, setEditorHeight] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(PLAYGROUND_EDITOR_HEIGHT_KEY);
      if (saved) {
        const n = Number(saved);
        if (Number.isFinite(n) && n >= EDITOR_MIN_HEIGHT && n <= EDITOR_MAX_HEIGHT) return n;
      }
    } catch { /* ignore */ }
    return EDITOR_DEFAULT_HEIGHT;
  });
  const [resizingEditor, setResizingEditor] = useState(false);
  const editorDragStartRef = useRef<{ y: number; h: number } | null>(null);

  // 编辑器高度拖拽：纵向拖拽手柄调整代码编辑器高度
  const handleEditorHeightMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setResizingEditor(true);
    editorDragStartRef.current = { y: e.clientY, h: editorHeight };
    const handleMouseMove = (ev: MouseEvent) => {
      if (!editorDragStartRef.current) return;
      const delta = ev.clientY - editorDragStartRef.current.y;
      const next = Math.max(
        EDITOR_MIN_HEIGHT,
        Math.min(EDITOR_MAX_HEIGHT, editorDragStartRef.current.h + delta),
      );
      setEditorHeight(next);
    };
    const handleMouseUp = () => {
      setResizingEditor(false);
      editorDragStartRef.current = null;
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      // 持久化编辑器高度
      try {
        setEditorHeight((h) => {
          localStorage.setItem(PLAYGROUND_EDITOR_HEIGHT_KEY, String(h));
          return h;
        });
      } catch { /* ignore */ }
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "row-resize";
  };

  // 双击编辑器高度手柄：重置为默认高度
  const handleEditorHeightDoubleClick = () => {
    setEditorHeight(EDITOR_DEFAULT_HEIGHT);
    try { localStorage.removeItem(PLAYGROUND_EDITOR_HEIGHT_KEY); } catch { /* ignore */ }
  };

  // 高度拖拽：纵向拖拽底部手柄调整整体高度
  const handleHeightMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setResizingHeight(true);
    heightDragStartRef.current = { y: e.clientY, h: playgroundHeight };
    const handleMouseMove = (ev: MouseEvent) => {
      if (!heightDragStartRef.current) return;
      const delta = ev.clientY - heightDragStartRef.current.y;
      const next = Math.max(
        PLAYGROUND_MIN_HEIGHT,
        Math.min(PLAYGROUND_MAX_HEIGHT, heightDragStartRef.current.h + delta),
      );
      setPlaygroundHeight(next);
    };
    const handleMouseUp = () => {
      setResizingHeight(false);
      heightDragStartRef.current = null;
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      // 持久化高度
      try {
        setPlaygroundHeight((h) => {
          localStorage.setItem(PLAYGROUND_HEIGHT_KEY, String(h));
          return h;
        });
      } catch { /* ignore */ }
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "row-resize";
  };

  // 双击底部手柄：重置高度到默认值
  const handleHeightDoubleClick = () => {
    setPlaygroundHeight(defaultHeight);
    try { localStorage.removeItem(PLAYGROUND_HEIGHT_KEY); } catch { /* ignore */ }
  };

  // 多文件管理状态
  const [files, setFiles] = useState<UserFile[]>([]);
  const [currentFileId, setCurrentFileId] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [serverSaving, setServerSaving] = useState(false);
  const [serverSavedAt, setServerSavedAt] = useState<number | null>(null);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [showFilePanel, setShowFilePanel] = useState(true);
  const serverSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipNextServerSaveRef = useRef(false);

  // 初始加载草稿（无登录用户也支持 localStorage 草稿）
  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    const draft = loadDraft();
    if (draft) {
      setCode(draft.code);
      setLanguage(draft.language);
      setStdin(draft.stdin);
      setDraftSavedAt(draft.savedAt);
    }
    // 无草稿时保持空白，不再自动填充示例代码
  }, []);

  // 刷新文件列表 + 配额信息（仅登录用户）
  const refreshFiles = async () => {
    if (!isAuthenticated) return;
    setFilesLoading(true);
    setFilesError(null);
    try {
      const [list, q] = await Promise.all([api.listFiles(), api.getQuota()]);
      setFiles(list);
      setQuota({
        used: q.used,
        quota: q.quota,
        remaining: q.remaining,
        usedMB: q.usedMB,
        quotaMB: q.quotaMB,
      });
    } catch (e) {
      setFilesError((e as Error).message);
    } finally {
      setFilesLoading(false);
    }
  };

  // 登录状态变化时刷新文件列表
  useEffect(() => {
    if (isAuthenticated) {
      autoOpenAttemptedRef.current = false; // 重新允许自动打开
      refreshFiles();
    } else {
      setFiles([]);
      setQuota(null);
      setCurrentFileId(null);
    }
  }, [isAuthenticated]);

  // 文件列表加载完成后自动打开上次退出时打开的文件（仅一次）
  useEffect(() => {
    if (autoOpenAttemptedRef.current) return;
    if (!isAuthenticated) return;
    if (filesLoading) return;
    if (files.length === 0) return;
    autoOpenAttemptedRef.current = true;
    let lastFileId: string | null = null;
    try {
      lastFileId = localStorage.getItem(PLAYGROUND_LAST_FILE_KEY);
    } catch {
      // localStorage 不可用，跳过
      return;
    }
    if (!lastFileId) return;
    const target = files.find((f) => f.id === lastFileId);
    if (!target) return; // 上次的文件已被删除或不属于当前用户
    // 不在初始加载阶段触发自动保存
    skipNextServerSaveRef.current = true;
    handleOpenFile(target);
  }, [isAuthenticated, files, filesLoading]);

  // 自动保存草稿（localStorage，仅当没有打开服务器文件时）
  useEffect(() => {
    if (!loadedRef.current) return;
    if (currentFileId !== null) return; // 打开了服务器文件，不保存到 localStorage
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const savedAt = saveDraft({ code, language, stdin });
      setDraftSavedAt(savedAt);
    }, 1500);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [code, language, stdin, currentFileId]);

  // 自动保存到服务器（仅当 currentFileId 不为空时，debounce 2 秒）
  useEffect(() => {
    if (!currentFileId) return;
    if (skipNextServerSaveRef.current) {
      skipNextServerSaveRef.current = false;
      return;
    }
    if (serverSaveTimerRef.current) clearTimeout(serverSaveTimerRef.current);
    serverSaveTimerRef.current = setTimeout(async () => {
      setServerSaving(true);
      try {
        await api.updateFile(currentFileId, { content: code, language });
        setServerSavedAt(Date.now());
      } catch (e) {
        console.error("[playground] 自动保存失败:", (e as Error).message);
      } finally {
        setServerSaving(false);
      }
    }, 2000);
    return () => {
      if (serverSaveTimerRef.current) clearTimeout(serverSaveTimerRef.current);
    };
  }, [code, currentFileId, language]);

  const handleLanguageSwitch = (lang: Language) => {
    if (lang === language) return;
    // 切换前保存当前语言草稿（无文件打开时）
    if (currentFileId === null) {
      const savedAt = saveDraft({ code, language, stdin });
      setDraftSavedAt(savedAt);
    }
    setLanguage(lang);
  };

  // 新建文件：弹出对话框输入文件名
  const handleNewFile = async () => {
    if (!isAuthenticated) {
      await modal.alert({ message: "请先登录后再保存文件", variant: "info" });
      return;
    }
    const name = await modal.prompt({
      title: "新建文件",
      message: "请输入文件名（含扩展名，例如 solution.cpp）",
      placeholder: "solution.cpp",
      validate: (v) => (v.trim() ? null : "文件名不能为空"),
    });
    if (!name) return;
    try {
      const lang = inferLanguageFromName(name);
      const res = await api.createFile({
        name,
        content: code,
        language: lang,
      });
      setFiles((prev) => [res.file, ...prev]);
      // 设置当前打开的文件
      skipNextServerSaveRef.current = true; // 跳过下一次自动保存（刚创建已保存）
      setCurrentFileId(res.file.id);
      setLanguage(lang);
      setServerSavedAt(Date.now());
      // 记录最近打开的文件
      try {
        localStorage.setItem(PLAYGROUND_LAST_FILE_KEY, res.file.id);
      } catch {
        // 静默失败
      }
      // 刷新配额
      refreshFiles();
    } catch (e) {
      await modal.alert({ message: `创建文件失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  // 打开已有文件
  const handleOpenFile = async (file: UserFile) => {
    if (currentFileId === file.id) return;
    // 若当前有未保存的服务器文件修改，先保存
    if (serverSaveTimerRef.current) {
      clearTimeout(serverSaveTimerRef.current);
      if (currentFileId) {
        try {
          await api.updateFile(currentFileId, { content: code, language });
        } catch { /* ignore */ }
      }
    }
    try {
      const full = await api.getFile(file.id);
      skipNextServerSaveRef.current = true; // 跳过自动保存
      setCurrentFileId(full.id);
      setCode(full.content);
      setLanguage(full.language as Language);
      setServerSavedAt(full.updatedAt);
      setServerSaving(false);
      // 记录最近打开的文件，下次进入时自动恢复
      try {
        localStorage.setItem(PLAYGROUND_LAST_FILE_KEY, full.id);
      } catch {
        // 静默失败
      }
    } catch (e) {
      await modal.alert({ message: `打开文件失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  // 删除文件
  const handleDeleteFile = async (file: UserFile) => {
    const ok = await modal.confirm({
      title: "删除文件",
      message: `确认删除文件「${file.name}」？此操作不可撤销。`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteFile(file.id);
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      if (currentFileId === file.id) {
        // 删除的是当前打开的文件，清空编辑器
        skipNextServerSaveRef.current = true;
        setCurrentFileId(null);
        setCode("");
        setServerSavedAt(null);
        try {
          localStorage.removeItem(PLAYGROUND_LAST_FILE_KEY);
        } catch {
          // 静默失败
        }
      }
      refreshFiles();
    } catch (e) {
      await modal.alert({ message: `删除文件失败：${(e as Error).message}`, variant: "danger" });
    }
  };

  // 手动保存：保存到服务器（如果有打开的文件）或 localStorage 草稿
  const handleManualSave = async () => {
    if (currentFileId) {
      // 保存到服务器
      setServerSaving(true);
      try {
        await api.updateFile(currentFileId, { content: code, language });
        setServerSavedAt(Date.now());
        setShowSavedToast(true);
        setTimeout(() => setShowSavedToast(false), 1500);
        refreshFiles();
      } catch (e) {
        await modal.alert({ message: `保存失败：${(e as Error).message}`, variant: "danger" });
      } finally {
        setServerSaving(false);
      }
    } else if (isAuthenticated && code.trim().length > 0) {
      // 没有打开的文件但有内容，提示创建新文件
      const name = await modal.prompt({
        title: "保存到服务器",
        message: "请输入文件名（含扩展名，例如 solution.cpp）",
        placeholder: "solution.cpp",
        validate: (v) => (v.trim() ? null : "文件名不能为空"),
      });
      if (!name) return;
      try {
        const lang = inferLanguageFromName(name);
        const res = await api.createFile({ name, content: code, language: lang });
        setFiles((prev) => [res.file, ...prev]);
        skipNextServerSaveRef.current = true;
        setCurrentFileId(res.file.id);
        setLanguage(lang);
        setServerSavedAt(Date.now());
        try {
          localStorage.setItem(PLAYGROUND_LAST_FILE_KEY, res.file.id);
        } catch {
          // 静默失败
        }
        setShowSavedToast(true);
        setTimeout(() => setShowSavedToast(false), 1500);
        refreshFiles();
      } catch (e) {
        await modal.alert({ message: `保存失败：${(e as Error).message}`, variant: "danger" });
      }
    } else {
      // 未登录，保存到 localStorage
      const savedAt = saveDraft({ code, language, stdin });
      setDraftSavedAt(savedAt);
      setShowSavedToast(true);
      setTimeout(() => setShowSavedToast(false), 1500);
    }
  };

  const handleDownload = () => {
    const ext = FILE_EXTENSIONS[language];
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `playground.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadClick = () => fileInputRef.current?.click();

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setCode(String(ev.target?.result ?? ""));
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = code;
      document.body.appendChild(textarea);
      textarea.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      document.body.removeChild(textarea);
    }
    setShowCopiedToast(true);
    setTimeout(() => setShowCopiedToast(false), 1500);
  };

  const handleReset = async () => {
    const ok = await modal.confirm({
      title: "重置代码",
      message: "确认重置代码为默认模板？当前未保存的修改将丢失。",
      confirmText: "重置",
      variant: "warning",
    });
    if (!ok) return;
    setCode(DEFAULT_SNIPPETS[language] ?? "");
  };

  const handleRun = async () => {
    if (!isAuthenticated) {
      await modal.alert({ message: "请先登录后再运行代码", variant: "info" });
      return;
    }
    if (!code || code.trim().length < 2) {
      await modal.alert({ message: "请先输入代码", variant: "warning" });
      return;
    }
    setRunning(true);
    setRunResult(null);
    // 移动端：开始运行时切换到输出 tab，让用户直接看到运行结果
    if (isMobile) setMobileTab("stdout");
    try {
      const r = await api.runCode({
        language,
        code,
        stdin,
        timeLimitMs: 3000,
        memoryLimitMB: 128,
      });
      setRunResult(r);
    } catch (e) {
      setRunResult({
        ok: false,
        exitCode: -1,
        stdout: "",
        stderr: "",
        timeMs: 0,
        memoryKB: 0,
        timedOut: false,
        oomKilled: false,
        errorMessage: (e as Error).message,
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="container mx-auto max-w-[1600px] px-4 lg:px-6 py-6">
      {/* 隐藏文件 input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".cpp,.cc,.cxx,.h,.hpp,.py,.java,.js,.m,.ts,.txt"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* 面包屑 */}
      <div className="flex items-center gap-2 mb-4 font-mono text-xs text-bone-faint">
        <Link to="/problems" className="hover:text-lime flex items-center gap-1">
          <ArrowLeft className="w-3 h-3" />
          题库
        </Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-bone">在线编辑器</span>
      </div>

      {/* 头部 */}
      <div className="mb-4 flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <Terminal className="w-4 h-4 text-lime" />
            <span className="font-mono text-xs uppercase tracking-ultra-wide text-bone-muted">
              ONLINE EDITOR / 在线编辑器
            </span>
          </div>
          <h1 className="font-display font-bold text-3xl text-bone">
            代码<span className="text-lime text-glow-lime">练手区</span>
          </h1>
          <p className="font-mono text-xs text-bone-faint mt-1">
            // 自由编写代码 · 多语言支持 · 自定义输入运行 · 草稿自动保存
          </p>
        </div>
      </div>

      <div
        style={{ minHeight: playgroundHeight }}
        className={cn(
          "flex flex-col min-h-0",
          (resizingHeight || resizingEditor) && "select-none",
        )}
      >
        <div className={cn(
          "flex-1 min-h-0",
          isMobile ? "flex flex-col gap-3" : "flex flex-row",
        )}>
        {/* 移动端 Tab 切换栏 */}
        {isMobile && !mobileShowFiles && (
          <div className="flex gap-1 border border-ink-border p-1 flex-shrink-0">
            <button
              onClick={() => setMobileTab("editor")}
              className={cn(
                "flex-1 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors",
                mobileTab === "editor"
                  ? "bg-lime/15 text-lime"
                  : "text-bone-muted hover:text-bone hover:bg-white/5",
              )}
            >
              <FileCode2 className="w-3 h-3" />
              编辑器
            </button>
            <button
              onClick={() => setMobileTab("stdin")}
              className={cn(
                "flex-1 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors",
                mobileTab === "stdin"
                  ? "bg-lime/15 text-lime"
                  : "text-bone-muted hover:text-bone hover:bg-white/5",
              )}
            >
              <Terminal className="w-3 h-3" />
              输入
              {stdin.length > 0 && <span className="text-[9px] text-bone-faint">({stdin.length})</span>}
            </button>
            <button
              onClick={() => setMobileTab("stdout")}
              className={cn(
                "flex-1 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors",
                mobileTab === "stdout"
                  ? "bg-lime/15 text-lime"
                  : "text-bone-muted hover:text-bone hover:bg-white/5",
              )}
            >
              {running ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
              输出
              {runResult && (
                <span className={cn("text-[9px]", runResult.exitCode === 0 ? "text-lime" : "text-flame")}>
                  ·{runResult.exitCode}
                </span>
              )}
            </button>
          </div>
        )}

        {/* 文件侧边栏（仅登录用户可见） */}
        {isAuthenticated && ((isMobile && mobileShowFiles) || (!isMobile && showFilePanel)) && (
          <>
          <Card
            style={!isMobile ? { width: `${sidebarWidth}px` } : undefined}
            className={cn(
              "flex flex-col min-h-0 flex-shrink-0",
              isMobile && "flex-1",
            )}
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-ink-border">
              <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint flex items-center gap-1.5">
                <FileCode2 className="w-3 h-3" />
                MY FILES / 我的文件
              </span>
              <button
                onClick={handleNewFile}
                title="新建文件"
                className="w-5 h-5 border border-ink-border text-bone-muted hover:border-lime/40 hover:text-lime flex items-center justify-center"
              >
                <FilePlus className="w-3 h-3" />
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              {filesLoading ? (
                <div className="flex items-center gap-2 px-3 py-3 font-mono text-[10px] text-bone-faint">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  加载中...
                </div>
              ) : filesError ? (
                <div className="px-3 py-3 font-mono text-[10px] text-flame">
                  {filesError}
                </div>
              ) : files.length === 0 ? (
                <div className="px-3 py-4 font-mono text-[10px] text-bone-faint text-center">
                  // 暂无文件<br />
                  点击右上角 + 新建
                </div>
              ) : (
                files.map((f) => (
                  <div
                    key={f.id}
                    onClick={() => handleOpenFile(f)}
                    className={cn(
                      "group cursor-pointer px-3 py-2 border-b border-ink-border/50 transition-colors",
                      currentFileId === f.id ? "bg-lime/10" : "hover:bg-white/5",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn(
                        "font-mono text-xs truncate flex-1",
                        currentFileId === f.id ? "text-lime" : "text-bone",
                      )}>
                        {f.name}
                      </span>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDeleteFile(f); }}
                        title="删除"
                        className="opacity-0 group-hover:opacity-100 transition-opacity text-bone-faint hover:text-flame flex-shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 font-mono text-[9px] text-bone-faint">
                      <span className="text-bone-muted">{f.language}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(f.updatedAt)}</span>
                      <span>·</span>
                      <span>{(f.size / 1024).toFixed(1)}KB</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            {/* 配额显示 */}
            {quota && (
              <div className="px-3 py-2 border-t border-ink-border">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-[9px] uppercase tracking-wider text-bone-faint flex items-center gap-1">
                    <HardDrive className="w-3 h-3" />
                    存储
                  </span>
                  <span className="font-mono text-[9px] text-bone-muted">
                    {quota.usedMB.toFixed(2)} / {quota.quotaMB.toFixed(2)} MB
                  </span>
                </div>
                <div className="h-1 bg-ink-base border border-ink-border overflow-hidden">
                  <div
                    className={cn(
                      "h-full transition-all",
                      quota.used / quota.quota > 0.9 ? "bg-flame" : "bg-lime",
                    )}
                    style={{ width: `${Math.min(100, (quota.used / quota.quota) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </Card>
          {!isMobile && (
            <ResizeHandle
              direction="horizontal"
              onResize={(delta) => setSidebarWidthPersist(sidebarWidth + delta)}
            />
          )}
          </>
        )}

        {/* 主编辑区（桌面端可拖拽调整列宽） */}
        <div ref={mainAreaRef} className={cn(
          "flex-1 min-h-0",
          isMobile ? "flex flex-col gap-3" : "flex",
          // 移动端：当文件面板打开时，隐藏主编辑区
          isMobile && mobileShowFiles && "hidden",
        )}>
        {/* 左侧 - 编辑器 */}
        <div
          style={!isMobile ? { width: `${editorPct}%` } : undefined}
          className={cn(
            "min-h-0 flex-shrink-0",
            isMobile ? "flex flex-col gap-3" : "flex flex-col gap-3 pr-3",
            isMobile && mobileTab !== "editor" && "hidden",
          )}
        >
          {/* 主工具栏 */}
          <Card className="p-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                {isAuthenticated && (
                  <button
                    onClick={() => isMobile ? setMobileShowFiles((s) => !s) : setShowFilePanel((s) => !s)}
                    title="切换文件面板"
                    className={cn(
                      "w-7 h-7 border flex items-center justify-center transition-all",
                      (isMobile ? mobileShowFiles : showFilePanel)
                        ? "border-lime/40 bg-lime/10 text-lime"
                        : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone",
                    )}
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <span className="font-mono text-xs uppercase tracking-wider text-bone-faint">LANGUAGE:</span>
                <div className="flex gap-1">
                  {LANGUAGES.map((lang) => (
                    <button
                      key={lang}
                      onClick={() => handleLanguageSwitch(lang)}
                      className={cn(
                        "px-2.5 py-1 text-xs font-mono border transition-all",
                        language === lang
                          ? "bg-lime/15 border-lime/40 text-lime"
                          : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone",
                      )}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleReset}
                  className="btn-ghost !py-1.5 !px-3 !text-xs flex items-center gap-1.5"
                  title="重置为默认代码"
                >
                  <RotateCcw className="w-3 h-3" />
                  重置
                </button>
                <button
                  onClick={handleRun}
                  disabled={running}
                  className="btn-primary !py-1.5 !px-4 !text-xs flex items-center gap-1.5 disabled:opacity-50"
                  title="运行 (Ctrl+Shift+Enter)"
                >
                  {running ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                  运行
                </button>
              </div>
            </div>
          </Card>

          {/* 附属工具栏 */}
          <Card className="px-3 py-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-bone-faint">
                {currentFileId ? (
                  // 已打开服务器文件 - 显示服务器保存状态
                  serverSaving ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin text-lime" />
                      <span>正在同步到服务器...</span>
                    </>
                  ) : serverSavedAt ? (
                    <>
                      <Cloud className="w-3 h-3 text-lime" />
                      <span className="text-lime">{files.find(f => f.id === currentFileId)?.name ?? "服务器文件"}</span>
                      <span>· 已同步 {formatRelativeTime(serverSavedAt)}</span>
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3 h-3" />
                      <span>服务器文件</span>
                    </>
                  )
                ) : (
                  // 未打开文件 - 显示 localStorage 草稿状态
                  <>
                    <CloudOff className="w-3 h-3" />
                    {draftSavedAt ? (
                      <span>本地草稿已保存 {formatRelativeTime(draftSavedAt)}</span>
                    ) : (
                      <span>本地草稿自动保存中...</span>
                    )}
                  </>
                )}
              </div>
              <div className="flex items-center gap-1">
                <ToolButton
                  onClick={handleManualSave}
                  title={currentFileId ? "保存到服务器 (Ctrl+S)" : "保存为文件 (Ctrl+S)"}
                  icon={showSavedToast ? Check : serverSaving ? Loader2 : Save}
                  iconClass={showSavedToast ? "text-lime" : ""}
                  label={showSavedToast ? "已保存" : serverSaving ? "保存中" : "保存"}
                />
                <ToolButton onClick={handleDownload} title="下载代码文件" icon={Download} label="下载" />
                <ToolButton onClick={handleUploadClick} title="上传代码文件" icon={Upload} label="上传" />
                <ToolButton
                  onClick={handleCopy}
                  title="复制代码"
                  icon={showCopiedToast ? Check : Copy}
                  iconClass={showCopiedToast ? "text-lime" : ""}
                  label={showCopiedToast ? "已复制" : "复制"}
                />
                <ToolButton
                  onClick={() => setShowSettings((s) => !s)}
                  title="编辑器设置"
                  icon={Settings}
                  iconClass={showSettings ? "text-lime" : ""}
                  label="设置"
                  active={showSettings}
                />
              </div>
            </div>

            {/* 设置面板 */}
            <AnimatePresence>
              {showSettings && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-3 pt-3 border-t border-ink-border grid grid-cols-2 md:grid-cols-3 gap-3">
                    <SettingItem label="字号">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditorSettings({ fontSize: Math.max(10, editorSettings.fontSize - 1) })}
                          className="w-6 h-6 border border-ink-border text-bone hover:border-lime/40 hover:text-lime text-sm"
                        >−</button>
                        <span className="font-mono text-xs text-bone w-6 text-center">{editorSettings.fontSize}</span>
                        <button
                          type="button"
                          onClick={() => setEditorSettings({ fontSize: Math.min(24, editorSettings.fontSize + 1) })}
                          className="w-6 h-6 border border-ink-border text-bone hover:border-lime/40 hover:text-lime text-sm"
                        >+</button>
                      </div>
                    </SettingItem>
                    <SettingItem label="Tab 宽度">
                      <select
                        value={editorSettings.tabSize}
                        onChange={(e) => setEditorSettings({ tabSize: Number(e.target.value) })}
                        className="bg-ink-base border border-ink-border px-2 py-1 font-mono text-xs text-bone focus:outline-none focus:border-lime/40"
                      >
                        <option value={2}>2</option>
                        <option value={4}>4</option>
                        <option value={8}>8</option>
                      </select>
                    </SettingItem>
                    <SettingItem label="行号">
                      <Toggle checked={editorSettings.lineNumbers} onChange={(v) => setEditorSettings({ lineNumbers: v })} />
                    </SettingItem>
                    <SettingItem label="自动换行">
                      <Toggle checked={editorSettings.wordWrap} onChange={(v) => setEditorSettings({ wordWrap: v })} />
                    </SettingItem>
                    <SettingItem label="小地图">
                      <Toggle checked={editorSettings.minimap} onChange={(v) => setEditorSettings({ minimap: v })} />
                    </SettingItem>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => setEditorSettings({ fontSize: 13, lineNumbers: true, wordWrap: false, tabSize: 4, minimap: false })}
                        className="font-mono text-[10px] text-bone-faint hover:text-lime transition-colors"
                      >↺ 恢复默认</button>
                    </div>
                  </div>
                  <div className="mt-2 font-mono text-[10px] text-bone-faint">
                    快捷键：<kbd className="px-1 py-0.5 bg-ink-base border border-ink-border text-bone-muted">Ctrl+S</kbd> 保存草稿 · <kbd className="px-1 py-0.5 bg-ink-base border border-ink-border text-bone-muted">Ctrl+Shift+Enter</kbd> 运行
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>

          {/* 编辑器 */}
          <Card
            className={cn(
              "overflow-hidden flex flex-col flex-shrink-0",
              isMobile ? "min-h-[300px]" : "",
              resizingEditor && "ring-1 ring-lime/40",
            )}
            style={!isMobile ? { height: `${editorHeight}px` } : undefined}
          >
            <CodeEditor
              value={code}
              onChange={setCode}
              language={language}
              onRun={handleRun}
              onSave={handleManualSave}
              height={isMobile ? "100%" : `${editorHeight}px`}
            />
          </Card>

          {/* 代码编辑器纵向拖拽手柄：调整编辑器高度（双击重置 800px） */}
          {!isMobile && (
            <div
              onMouseDown={handleEditorHeightMouseDown}
              onDoubleClick={handleEditorHeightDoubleClick}
              title="拖拽调整编辑器高度 · 双击重置"
              className={cn(
                "relative flex-shrink-0 h-3 mt-1.5 flex items-center justify-center cursor-row-resize group transition-colors",
                resizingEditor ? "bg-lime/30" : "hover:bg-lime/10",
              )}
            >
              <div className={cn(
                "h-0.5 w-10 rounded-full transition-colors",
                resizingEditor ? "bg-lime" : "bg-ink-border group-hover:bg-lime/60",
              )} />
              <ChevronRight className={cn(
                "w-3 h-3 -rotate-90 mx-2 transition-colors",
                resizingEditor ? "text-lime" : "text-bone-faint group-hover:text-lime/60",
              )} />
              <div className={cn(
                "h-0.5 w-10 rounded-full transition-colors",
                resizingEditor ? "bg-lime" : "bg-ink-border group-hover:bg-lime/60",
              )} />
              <span className="absolute right-3 font-mono text-[9px] uppercase tracking-wider text-bone-faint">
                编辑器 {Math.round(editorHeight)}PX{resizingEditor ? " · 拖拽中" : ""}
              </span>
            </div>
          )}
        </div>

        {!isMobile && (
          <ResizeHandle
            direction="horizontal"
            onResize={(delta) => {
              const w = mainAreaRef.current?.offsetWidth ?? 800;
              if (w <= 0) return;
              setEditorPctPersist(editorPct + (delta / w) * 100);
            }}
          />
        )}

        {/* 右侧 - 输入 / 输出 */}
        <div ref={rightColRef} className={cn(
          "min-h-0",
          isMobile ? "flex flex-col gap-3 flex-1" : "flex-1 flex flex-col pl-3",
        )}>
          {/* 输入区 */}
          <Card
            style={!isMobile ? { height: `${stdinPct}%` } : undefined}
            className={cn(
              "flex flex-col min-h-0 flex-shrink-0",
              isMobile ? "flex-1 min-h-[180px]" : "",
              isMobile && mobileTab !== "stdin" && "hidden",
            )}
          >
            <div className="flex items-center justify-between px-4 py-2 border-b border-ink-border">
              <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                ▸ STDIN / 自定义输入
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] text-bone-faint">{stdin.length} 字节</span>
                {/* 移动端：直接在 STDIN 头部加运行按钮 */}
                {isMobile && (
                  <button
                    onClick={handleRun}
                    disabled={running}
                    className="px-2 py-0.5 text-[10px] font-mono border border-lime/40 bg-lime/10 text-lime flex items-center gap-1 disabled:opacity-50"
                    title="运行代码"
                  >
                    {running ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Play className="w-2.5 h-2.5" />}
                    运行
                  </button>
                )}
              </div>
            </div>
            <textarea
              value={stdin}
              onChange={(e) => setStdin(e.target.value)}
              placeholder={"可填自定义输入...\n例如：\n1 2\n3 4"}
              className="flex-1 w-full bg-transparent px-4 py-2 font-mono text-xs text-bone placeholder:text-bone-faint focus:outline-none resize-none min-h-[60px]"
            />
          </Card>

          {!isMobile && (
            <ResizeHandle
              direction="vertical"
              onResize={(delta) => {
                const h = rightColRef.current?.offsetHeight ?? 400;
                if (h <= 0) return;
                setStdinPctPersist(stdinPct + (delta / h) * 100);
              }}
            />
          )}

          {/* 输出区 */}
          <Card className={cn(
            "flex flex-col min-h-0",
            isMobile ? "flex-1 min-h-[180px]" : "flex-1",
            isMobile && mobileTab !== "stdout" && "hidden",
          )}>
            <div className="flex items-center justify-between px-4 py-2 border-b border-ink-border">
              <span className="font-mono text-[10px] uppercase tracking-ultra-wide text-bone-faint">
                ▸ STDOUT / STDERR
              </span>
              {runResult && (
                <span className="flex items-center gap-2 text-[10px] font-mono">
                  <span className={runResult.exitCode === 0 ? "text-lime" : "text-flame"}>
                    EXIT {runResult.exitCode}
                  </span>
                  <span className="text-bone-faint">{runResult.timeMs}ms</span>
                  <span className="text-bone-faint">{Math.round(runResult.memoryKB / 1024)}MB</span>
                </span>
              )}
            </div>
            <div className="flex-1 px-4 py-2 font-mono text-xs overflow-auto min-h-[120px]">
              {running ? (
                <div className="flex items-center gap-2 text-bone-faint">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  运行中...
                </div>
              ) : runResult ? (
                <>
                  {runResult.errorMessage ? (
                    <pre className="whitespace-pre-wrap text-flame">{runResult.errorMessage}</pre>
                  ) : (
                    <>
                      {runResult.stdout && <pre className="whitespace-pre-wrap text-bone">{runResult.stdout}</pre>}
                      {runResult.stderr && <pre className="whitespace-pre-wrap text-magenta mt-2">{runResult.stderr}</pre>}
                      {runResult.timedOut && <pre className="whitespace-pre-wrap text-flame mt-2">[TLE] 运行超时</pre>}
                      {runResult.oomKilled && <pre className="whitespace-pre-wrap text-flame mt-2">[MLE] 内存超限</pre>}
                      {!runResult.stdout && !runResult.stderr && !runResult.timedOut && !runResult.oomKilled && (
                        <pre className="whitespace-pre-wrap text-bone-faint">(无输出)</pre>
                      )}
                    </>
                  )}
                </>
              ) : (
                <pre className="whitespace-pre-wrap text-bone-faint">// 点击「运行」按钮执行代码\n// 输出结果将显示在这里</pre>
              )}
            </div>
          </Card>
        </div>
        {/* 主编辑区结束 */}
        </div>
        </div>

        {/* 底部纵向拖拽手柄：拉长 / 缩短整体编辑区高度（双击重置） */}
        <div
          onMouseDown={handleHeightMouseDown}
          onDoubleClick={handleHeightDoubleClick}
          title="拖拽调整高度 · 双击重置"
          className={cn(
            "relative flex-shrink-0 h-3 mt-1.5 flex items-center justify-center cursor-row-resize group transition-colors",
            resizingHeight ? "bg-lime/30" : "hover:bg-lime/10",
          )}
        >
          <div className={cn(
            "h-0.5 w-12 rounded-full transition-colors",
            resizingHeight ? "bg-lime" : "bg-ink-border group-hover:bg-lime/60",
          )} />
          <ChevronRight className={cn(
            "w-3 h-3 -rotate-90 mx-2 transition-colors",
            resizingHeight ? "text-lime" : "text-bone-faint group-hover:text-lime/60",
          )} />
          <div className={cn(
            "h-0.5 w-12 rounded-full transition-colors",
            resizingHeight ? "bg-lime" : "bg-ink-border group-hover:bg-lime/60",
          )} />
          <span className="absolute right-3 font-mono text-[9px] uppercase tracking-wider text-bone-faint">
            {Math.round(playgroundHeight)}PX{resizingHeight ? " · 拖拽中" : ""}
          </span>
        </div>
      </div>
    </div>
  );
}

// ============ 附属组件 ============
// 拖拽调整大小手柄：横向分隔（左右调整列宽）/ 纵向分隔（上下调整高度）
function ResizeHandle({
  direction,
  onResize,
}: {
  direction: "horizontal" | "vertical";
  onResize: (delta: number) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const lastPos = useRef(0);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
    lastPos.current = direction === "horizontal" ? e.clientX : e.clientY;

    const handleMouseMove = (ev: MouseEvent) => {
      const current = direction === "horizontal" ? ev.clientX : ev.clientY;
      const delta = current - lastPos.current;
      lastPos.current = current;
      onResize(delta);
    };

    const handleMouseUp = () => {
      setDragging(false);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    document.body.style.userSelect = "none";
    document.body.style.cursor = direction === "horizontal" ? "col-resize" : "row-resize";
  };

  const isHorizontal = direction === "horizontal";
  return (
    <div
      onMouseDown={handleMouseDown}
      className={cn(
        "group relative flex-shrink-0 bg-ink-border/40 hover:bg-lime/50 transition-colors z-10",
        isHorizontal ? "w-px cursor-col-resize" : "h-px cursor-row-resize",
        dragging && "bg-lime/70",
      )}
    >
      {/* 扩大可点击区域（透明） */}
      <div
        className={cn(
          "absolute",
          isHorizontal ? "inset-y-0 -left-1.5 -right-1.5" : "inset-x-0 -top-1.5 -bottom-1.5",
        )}
      />
    </div>
  );
}

function ToolButton({
  onClick,
  title,
  icon: Icon,
  iconClass,
  label,
  active,
}: {
  onClick: () => void;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass?: string;
  label: string;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex items-center gap-1 px-2 py-1 font-mono text-[11px] border transition-all",
        active
          ? "border-lime/40 bg-lime/10 text-lime"
          : "border-ink-border text-bone-muted hover:border-lime/30 hover:text-bone hover:bg-white/5",
      )}
    >
      <Icon className={cn("w-3 h-3", iconClass)} />
      <span>{label}</span>
    </button>
  );
}

function SettingItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10px] uppercase tracking-wider text-bone-faint">{label}</span>
      {children}
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={cn(
        "relative w-9 h-5 border transition-colors",
        checked ? "bg-lime/20 border-lime/40" : "bg-ink-base border-ink-border",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 w-3.5 h-3.5 transition-all",
          checked ? "left-4 bg-lime" : "left-0.5 bg-bone-muted",
        )}
      />
    </button>
  );
}
