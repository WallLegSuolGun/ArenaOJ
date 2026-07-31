import { useRef, useState, useEffect } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { useAppStore } from "@/store/useAppStore";
import { useIsMobile } from "@/lib/utils";
import type { Language } from "@/types";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language?: Language;
  onSubmit?: () => void;
  onRun?: () => void;
  onSave?: () => void;
  height?: string;
}

const LANGUAGE_MAP: Record<Language, string> = {
  "C++": "cpp",
  Python: "python",
  Java: "java",
  JavaScript: "javascript",
};

const DEFAULT_SNIPPETS: Record<Language, string> = {
  "C++": `#include <iostream>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
    cout << a + b << endl;
    return 0;
}
`,
  Python: `import sys
input = sys.stdin.readline

def main():
    a, b = map(int, input().split())
    print(a + b)

if __name__ == "__main__":
    main()
`,
  Java: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int a = sc.nextInt();
        int b = sc.nextInt();
        System.out.println(a + b);
    }
}
`,
  JavaScript: `const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin });

rl.on('line', (line) => {
    const [a, b] = line.split(' ').map(Number);
    console.log(a + b);
});
`,
};

export default function CodeEditor({
  value,
  onChange,
  language = "C++",
  onSubmit,
  onRun,
  onSave,
  height = "640px",
}: CodeEditorProps) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Monaco Editor 的 height="100%" 在 flex 布局中需要父级有显式 height，
  // 否则解析为 0（编辑器高度变成 1 毫米的根因）。
  // 这里用 ResizeObserver 动态测量容器实际高度，传给 Monaco 作为像素值。
  const [containerHeight, setContainerHeight] = useState<number>(480);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const update = () => {
      const h = container.clientHeight;
      if (h > 0) setContainerHeight(h);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  const { editorSettings } = useAppStore();
  // ===== 云竖屏手机 / 移动端适配 =====
  // 断点 768px：覆盖主流云手机宽度（360-414px）和 Pad 竖屏
  // 在窄屏下强制优化编辑器参数，避免横向滚动、提升触摸体验
  const isMobile = useIsMobile(768);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;

    // 自定义主题
    monaco.editor.defineTheme("codearena-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "comment", foreground: "484F58", fontStyle: "italic" },
        { token: "keyword", foreground: "FF2E88" },
        { token: "string", foreground: "BFFF00" },
        { token: "number", foreground: "FF8A3D" },
        { token: "type", foreground: "00D9FF" },
        { token: "function", foreground: "00D9FF" },
      ],
      colors: {
        "editor.background": "#0A0E14",
        "editor.foreground": "#E6EDF3",
        "editorLineNumber.foreground": "#484F58",
        "editorLineNumber.activeForeground": "#BFFF00",
        "editorCursor.foreground": "#BFFF00",
        "editor.selectionBackground": "#BFFF0033",
        "editor.lineHighlightBackground": "#11161F",
        "editorIndentGuide.background": "#1F2937",
        "editorIndentGuide.activeBackground": "#484F58",
        "editorGutter.background": "#0A0E14",
        "editorWidget.background": "#11161F",
        "editorWidget.border": "#1F2937",
        "editorSuggestWidget.background": "#11161F",
        "editorSuggestWidget.border": "#1F2937",
        "editorSuggestWidget.selectedBackground": "#BFFF0022",
      },
    });
    monaco.editor.setTheme("codearena-dark");

    // Ctrl+Enter 提交
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onSubmit?.();
    });

    // Ctrl+S 保存草稿（阻止浏览器默认保存行为）
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSave?.();
    });

    // Ctrl+Shift+Enter 运行（部分浏览器/输入法可能拦截，添加 F5 作为备选触发键）
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      () => {
        onRun?.();
      },
    );
    // F5 备用运行键（不与浏览器刷新冲突，因为 Monaco 内已捕获）
    editor.addCommand(monaco.KeyCode.F5, () => {
      onRun?.();
    });
  };

  // ===== 移动端适配：覆盖部分用户设置，保证窄屏可用性 =====
  // 字号：用户设置 > 14 时移动端限制为 14（避免一行显示字符太少）
  const effectiveFontSize = isMobile
    ? Math.min(editorSettings.fontSize, 14)
    : editorSettings.fontSize;
  // 小地图：移动端强制关闭（占用宝贵的横向空间）
  const effectiveMinimap = isMobile ? false : editorSettings.minimap;
  // 自动换行：移动端强制开启（避免横向滚动，触摸滚动体验差）
  const effectiveWordWrap = isMobile ? "on" : editorSettings.wordWrap ? "on" : "off";
  // 行号：移动端保留用户设置，但默认推荐关闭以节省空间
  const effectiveLineNumbers = editorSettings.lineNumbers ? "on" : "off";

  return (
    <div
      ref={containerRef}
      // flex-1 + min-h-0：在 flex column 父级（Card）中拉伸填充剩余空间
      // h-full：作为后备，桌面端父级有显式高度时直接生效
      className="monaco-container h-full flex-1 min-h-0"
    >
      <Editor
        // 用 ResizeObserver 测得的像素值，避免 height="100%" 在 flex 布局中解析为 0
        height={containerHeight}
        language={LANGUAGE_MAP[language]}
        value={value}
        onChange={(v) => onChange(v ?? "")}
        onMount={handleMount}
        theme="codearena-dark"
        options={{
          fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
          fontSize: effectiveFontSize,
          fontLigatures: true,
          minimap: { enabled: effectiveMinimap },
          scrollBeyondLastLine: false,
          // 移动端减小 padding 节省空间，桌面端保留原值
          padding: isMobile ? { top: 6, bottom: 6 } : { top: 12, bottom: 12 },
          tabSize: editorSettings.tabSize,
          lineNumbers: effectiveLineNumbers,
          wordWrap: effectiveWordWrap,
          renderLineHighlight: "all",
          cursorBlinking: "phase",
          cursorSmoothCaretAnimation: "on",
          // 移动端关闭平滑滚动：触摸滚动时可能卡顿
          smoothScrolling: !isMobile,
          automaticLayout: true,
          bracketPairColorization: { enabled: true },
          // ===== 移动端触摸友好设置 =====
          // 行高加大，便于触摸选行和阅读
          lineHeight: isMobile ? 22 : 19,
          // 移动端关闭滚动 minimap 副作用：减小鼠标 hover 区域
          mouseWheelScrollSensitivity: isMobile ? 1 : 1,
          // 移动端开启快速滚动（触摸滑动更跟手）
          fastScrollSensitivity: isMobile ? 5 : 5,
          // 移动端开启触摸滚动支持
          scrollPredominantAxis: isMobile,
          // 字符串内不自动检测链接（移动端点击链接会跳出应用）
          links: !isMobile,
          // 移动端关闭代码镜头（减少视觉干扰和空间占用）
          codeLens: !isMobile,
          // 移动端关闭折叠（节省空间，避免误触）
          folding: !isMobile,
          // 移动端关闭行号区域的多余装饰
          glyphMargin: !isMobile,
          // 移动端关闭固定宽度列标尺（节省视觉空间）
          rulers: [],
          // 移动端关闭自动关闭括号（触摸输入时易误触）
          autoClosingBrackets: isMobile ? "never" : "languageDefined",
          // 移动端关闭悬浮提示（触摸设备没有 hover）
          hover: { enabled: !isMobile },
          // 移动端关闭参数提示（弹出键盘时易遮挡）
          parameterHints: { enabled: !isMobile },
          // 移动端开启内联建议（代码补全更紧凑）
          suggest: { showWords: !isMobile },
        }}
      />
    </div>
  );
}

export { DEFAULT_SNIPPETS };
