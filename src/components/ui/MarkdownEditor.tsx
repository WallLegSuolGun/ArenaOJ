import { useRef, useState } from "react";
import {
  Bold, Italic, Heading, Code, Link as LinkIcon, Image as ImageIcon,
  Eye, EyeOff, Loader2, List, ListOrdered, Quote,
} from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import Markdown from "./Markdown";

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minHeight?: string;
  className?: string;
}

/**
 * Markdown 编辑器：
 * - 工具栏：加粗、斜体、标题、代码、链接、列表、引用、图片上传
 * - 编辑/预览切换
 * - 图片上传调用 /admin/upload-image，返回 URL 后插入到光标位置
 */
export default function MarkdownEditor({
  value,
  onChange,
  placeholder = "在此输入 Markdown 内容...",
  minHeight = "200px",
  className,
}: MarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  /** 在光标位置插入文本，或替换选中文本 */
  const insertAtCursor = (before: string, after: string = "", placeholderText: string = "") => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = value.slice(start, end) || placeholderText;
    const newText = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(newText);
    // 恢复焦点和选区
    requestAnimationFrame(() => {
      ta.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      ta.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  /** 在行首插入前缀（如 #、>、-） */
  const insertLinePrefix = (prefix: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    // 找到选区开始处的行首
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    // 对选区内的每一行都加前缀
    const selectedText = value.slice(lineStart, end);
    const newText = selectedText
      .split("\n")
      .map((line) => (line.startsWith(prefix) ? line : prefix + line))
      .join("\n");
    const newValue = value.slice(0, lineStart) + newText + value.slice(end);
    onChange(newValue);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(lineStart, lineStart + newText.length);
    });
  };

  const handleBold = () => insertAtCursor("**", "**", "加粗文本");
  const handleItalic = () => insertAtCursor("*", "*", "斜体文本");
  const handleHeading = () => insertLinePrefix("## ");
  const handleCode = () => insertAtCursor("`", "`", "code");
  const handleCodeBlock = () => insertAtCursor("\n```\n", "\n```\n", "代码块");
  const handleLink = () => insertAtCursor("[", "](https://)", "链接文本");
  const handleQuote = () => insertLinePrefix("> ");
  const handleUl = () => insertLinePrefix("- ");
  const handleOl = () => insertLinePrefix("1. ");

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const result = await api.adminUploadImage(file);
      // 在光标位置插入 ![filename](url)
      const altText = file.name.replace(/\.[^.]+$/, "");
      insertAtCursor(`![${altText}](`, ")", result.url);
    } catch (err) {
      setUploadError((err as Error).message);
      setTimeout(() => setUploadError(null), 3000);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const toolbarBtn = (
    onClick: () => void,
    Icon: React.ComponentType<{ className?: string }>,
    title: string,
    disabled?: boolean,
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="p-1.5 text-bone-muted hover:text-lime hover:bg-lime/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );

  return (
    <div className={cn("border border-ink-border bg-ink-base", className)}>
      {/* 工具栏 */}
      <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-ink-border bg-ink-panel">
        {toolbarBtn(handleBold, Bold, "加粗 (Ctrl+B)")}
        {toolbarBtn(handleItalic, Italic, "斜体 (Ctrl+I)")}
        {toolbarBtn(handleHeading, Heading, "标题")}
        {toolbarBtn(handleCode, Code, "行内代码")}
        {toolbarBtn(handleCodeBlock, Code, "代码块")}
        {toolbarBtn(handleLink, LinkIcon, "链接")}
        {toolbarBtn(handleQuote, Quote, "引用")}
        {toolbarBtn(handleUl, List, "无序列表")}
        {toolbarBtn(handleOl, ListOrdered, "有序列表")}
        <div className="w-px h-4 bg-ink-border mx-1" />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="上传图片"
          className="p-1.5 text-bone-muted hover:text-lime hover:bg-lime/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
          onChange={handleImageUpload}
          disabled={uploading}
          className="hidden"
        />
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          title={preview ? "切换到编辑" : "切换到预览"}
          className="p-1.5 text-bone-muted hover:text-lime hover:bg-lime/10 transition-colors flex items-center gap-1"
        >
          {preview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span className="font-mono text-[10px] uppercase">{preview ? "编辑" : "预览"}</span>
        </button>
      </div>

      {/* 上传错误提示 */}
      {uploadError && (
        <div className="px-3 py-1.5 bg-magenta/10 border-b border-magenta/30 text-magenta font-mono text-[11px]">
          图片上传失败：{uploadError}
        </div>
      )}

      {/* 编辑区 / 预览区 */}
      {preview ? (
        <div
          className="p-4 overflow-auto"
          style={{ minHeight, maxHeight: "600px" }}
        >
          {value.trim() ? (
            <Markdown>{value}</Markdown>
          ) : (
            <p className="font-mono text-xs text-bone-faint">// 暂无内容</p>
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent px-3 py-2 font-mono text-xs text-bone leading-relaxed focus:outline-none resize-y border-0"
          style={{ minHeight, maxHeight: "600px" }}
        />
      )}
    </div>
  );
}
