/** @type {import('tailwindcss').Config} */

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
      padding: { DEFAULT: "1.5rem", lg: "2rem", xl: "3rem" },
    },
    extend: {
      colors: {
        // 深色基底
        ink: {
          base: "#0A0E14",
          elevated: "#11161F",
          panel: "#161D28",
          border: "#1F2937",
        },
        // 文本
        bone: {
          DEFAULT: "#E6EDF3",
          muted: "#8B949E",
          faint: "#484F58",
        },
        // 强调色
        lime: {
          DEFAULT: "#BFFF00",
          glow: "#00FF94",
          dim: "#7AA800",
        },
        magenta: {
          DEFAULT: "#FF2E88",
          dim: "#B81E62",
        },
        flame: {
          DEFAULT: "#FF8A3D",
          dim: "#B85F1E",
        },
        aqua: {
          DEFAULT: "#00D9FF",
          dim: "#0099B8",
        },
        // 判题状态
        status: {
          ac: "#00FF94",
          wa: "#FF4757",
          tle: "#FFA502",
          mle: "#9B59B6",
          re: "#FF6B9D",
          ce: "#FFD43B",
          pending: "#8B949E",
        },
        // 难度（7 档：入门 / 普及- / 普及 / 提高- / 提高 / 省选 / NOI）
        diff: {
          beginner: "#8B949E",     // 入门 - 灰
          "easy-minus": "#52C41A", // 普及- - 浅绿
          easy: "#00FF94",          // 普及 - 霓虹绿
          "medium-minus": "#F4C430", // 提高- - 黄
          medium: "#FFA502",        // 提高 - 橙
          hard: "#FF4757",          // 省选 - 红
          expert: "#C724B1",        // NOI - 品红
        },
      },
      fontFamily: {
        display: ["'Space Mono'", "'JetBrains Mono'", "monospace"],
        mono: ["'JetBrains Mono'", "'Fira Code'", "monospace"],
        sans: ["'Manrope'", "system-ui", "sans-serif"],
      },
      boxShadow: {
        "glow-lime": "0 0 40px rgba(191, 255, 0, 0.3)",
        "glow-magenta": "0 0 40px rgba(255, 46, 136, 0.3)",
        "glow-aqua": "0 0 40px rgba(0, 217, 255, 0.3)",
        "glow-flame": "0 0 40px rgba(255, 138, 61, 0.3)",
        "glow-sm-lime": "0 0 20px rgba(191, 255, 0, 0.4)",
        "inner-line": "inset 0 0 0 1px rgba(191, 255, 0, 0.2)",
      },
      backgroundImage: {
        "grid-pattern":
          "linear-gradient(rgba(191,255,0,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(191,255,0,0.04) 1px, transparent 1px)",
        "grid-fine":
          "linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)",
        "scan-line":
          "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.15) 3px, rgba(0,0,0,0.15) 4px)",
        "noise":
          "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.4'/%3E%3C/svg%3E\")",
      },
      animation: {
        "pulse-glow": "pulse-glow 1.6s ease-in-out infinite",
        "blink-cursor": "blink-cursor 1s steps(2) infinite",
        "scan-down": "scan-down 8s linear infinite",
        "grid-drift": "grid-drift 60s linear infinite",
        "marquee-x": "marquee-x 30s linear infinite",
        "shimmer": "shimmer 2s linear infinite",
      },
      keyframes: {
        "pulse-glow": {
          "0%, 100%": { opacity: "0.4", transform: "scale(1)" },
          "50%": { opacity: "1", transform: "scale(1.05)" },
        },
        "blink-cursor": {
          "0%, 50%": { opacity: "1" },
          "50.01%, 100%": { opacity: "0" },
        },
        "scan-down": {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100vh)" },
        },
        "grid-drift": {
          "0%": { backgroundPosition: "0 0" },
          "100%": { backgroundPosition: "60px 60px" },
        },
        "marquee-x": {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
        "shimmer": {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      letterSpacing: {
        "ultra-wide": "0.3em",
      },
    },
  },
  plugins: [],
};
