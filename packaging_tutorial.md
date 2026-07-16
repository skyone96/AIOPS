# AIOps 桌面应用打包详细教程 (Windows)

本教程旨在指导开发者如何将 AIOps 项目打包为独立的 Windows 可执行安装包 (`.exe`)。

## 1. 环境准备

在开始打包之前，请确保您的开发环境已安装以下工具：

- **Node.js**: 建议版本 v18+ (用于构建前端和 Electron)
- **Python**: 建议版本 v3.10 - v3.12 (用于构建后端服务)
- **Poetry**: Python 依赖管理工具
- **C++ 编译环境**: 某些原生 Node 模块（如 `keytar`）需要 MSVC 编译环境。建议安装 [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)。

## 2. 打包步骤

打包过程分为两个主要阶段：**后端打包** 和 **前端集成打包**。

### 第一步：打包 Python 后端

后端打包使用 `PyInstaller` 将整个 Python 环境和代码封装为一个独立目录，并提供给 Electron 调用。

1. **进入后端目录**（或在根目录下直接运行脚本）：
   ```powershell
   # 推荐方式：直接运行预置脚本
   .\scripts\build-backend.bat
   ```

2. **脚本内部逻辑说明**：
   - 使用 `poetry install` 确保所有依赖（包括开发依赖）已安装。
   - 运行 `pyinstaller` 命令。关键参数包括：
     - `--onedir`: 生成一个包含可执行文件和库的文件夹（启动速度比 `--onefile` 快）。
     - `--collect-all`: 强制包含 `langchain_core`, `langgraph`, `app` 等动态加载的包。
     - `--hidden-import`: 手动指定那些静态分析工具无法发现的库（如 `uvicorn` 的特定协议实现）。
   - 打包完成后，脚本会自动将 `backend/dist/aiops-backend` 文件夹复制到 `frontend/backend_dist`。

### 第二步：打包 Electron 应用

这一步会将前端静态资源、打包好的后端可执行文件以及 Electron 主进程进行封装。

1. **进入前端目录**：
   ```powershell
   cd frontend
   ```

2. **执行打包命令**：
   ```powershell
   npm run electron:build:win
   ```

3. **内部逻辑说明**：
   - `npm run build`: 首先执行 TypeScript 检查 (`tsc`)，然后运行 `vite build` 生成前端 HTML/JS 产物。
   - `electron-builder`: 根据 `package.json` 中的 `build` 配置进行封装：
     - 它会将 `backend_dist` 目录作为 `extraResources` 放入应用资源包中。
     - 自动处理图标、安装程序界面和版本信息。

## 3. 产物说明

打包完成后，您可以在以下位置找到结果：

- **安装包**: `frontend/release/AIOps智能体 Setup 1.0.0.exe` (用于分发)
- **解压版**: `frontend/release/win-unpacked/` (用于直接测试运行)

## 4. 常见打包问题

- **打包后后端启动失败**: 
  - 检查 `build-backend.bat` 中的 `--hidden-import` 是否漏掉了新加入的库。
  - 查看 Electron 应用运行日志，确认后端路径解析是否正确。
- **签名警告**: 
  - Windows 会拦截未签名的 `.exe`。在正式发布前，需要申请代码签名证书。内部测试时可点击「仍要运行」。
- **Keytar 编译错误**:
  - 确保安装了 `node-gyp` 及其依赖的 Python/C++ 环境。

---

*提示：您可以将此教程保存为 PDF 或打印，方便后续查阅。*
