/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "./electron/**/*.{js,ts}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // 主色调：暖色亮色，类 Claude 桌面版风格
        bg: {
          primary: '#F5F4EE',    // 主画布 — 米白/纸张
          secondary: '#EFEDE4',  // 侧边栏 / 标题栏 / 输入区 — 略深暖白
          tertiary: '#E9E7DC',   // 内嵌区 / 工具卡 — 暖灰
          card: '#FFFFFF',       // 卡片 — 纯白
          hover: '#E8E5DA',      // 悬停态
          border: '#E2DFD2',     // 柔和暖边框
        },
        accent: {
          blue: '#C96442',   // 主强调 — Claude 赤陶橙（按钮底/文字两用）
          green: '#5E8C61',  // 值班模式 — 沉静鼠尾草绿
          yellow: '#B5821C', // 提醒 — 暖琥珀
          red: '#C0492F',    // 危险 — 暖砖红
          purple: '#9277B8', // 点缀 — 暖紫
          cyan: '#3F8C99',   // 点缀 — 暖青
        },
        text: {
          primary: '#2A2823',   // 暖近黑（浓咖）
          secondary: '#6E6A5F', // 暖灰
          muted: '#A29D8F',     // 浅暖灰
          link: '#C96442',
        },
      },
      fontFamily: {
        sans: ['"Inter"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        serif: ['"Georgia"', '"Songti SC"', '"Noto Serif SC"', 'serif'],
        mono: ['"JetBrains Mono"', '"Fira Code"', 'monospace'],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'slide-in-up': 'slideInUp 0.3s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'fade-in': 'fadeIn 0.2s ease-out',
        'spin-slow': 'spin 2s linear infinite',
      },
      keyframes: {
        slideInUp: {
          '0%': { transform: 'translateY(20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        slideInRight: {
          '0%': { transform: 'translateX(-20px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      borderRadius: {
        'xl2': '1rem',
        '2xl': '1.25rem',
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
}
