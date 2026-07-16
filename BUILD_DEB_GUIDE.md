# AIOps 智能运维客户端 Linux (.deb) 打包指南

本指南将指导您如何在 **UOS (统信操作系统)** 或 **Ubuntu** 上构建并打包 AIOps 智能运维客户端。

由于 Python 后端以及 Electron 依赖包中存在部分平台特定的二进制原生模块，且 PyInstaller 不支持交叉编译，因此**打包操作必须在 Linux 环境下执行**。

---

## 1. 准备构建环境

在执行打包脚本前，请确保您的 UOS 或 Ubuntu 机器安装了以下基础工具：

### 1.1 安装 Python 3 及其依赖
系统需要 Python 3 (建议 `>=3.10`):
```bash
sudo apt update
sudo apt install -y python3 python3-pip python3-venv build-essential libffi-dev libssl-dev
```

### 1.2 安装 Node.js 和 npm
系统需要 Node.js (建议 `>=18`)。如果系统源版本较低，建议通过 NodeSource 安装：
```bash
# 适用于 Ubuntu/UOS
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```
验证安装：
```bash
node -v
npm -v
```

### 1.3 安装打包工具
编译 `.deb` 安装包需要 `dpkg` 和 `fakeroot`：
```bash
sudo apt install -y dpkg fakeroot
```

---

## 2. 拷贝代码并运行打包脚本

1. 将 Windows 开发机上的整个项目文件夹（例如 `AIOPS` 文件夹）拷贝到目标 Linux 机器上（或者直接在 Linux 上使用 `git clone`）。

2. 打开终端并进入项目根目录：
   ```bash
   cd /path/to/AIOPS
   ```

3. 赋予打包脚本可执行权限：
   ```bash
   chmod +x build-deb.sh
   ```

4. 运行打包脚本：
   ```bash
   ./build-deb.sh
   ```

### 脚本会自动完成以下任务：
- 检测并校验 Python3、Node.js 与 npm 环境。
- 在 `backend/` 下自动创建 Linux 虚拟环境并安装 Python 依赖库。
- 使用 `PyInstaller` 将后端打包为本地 ELF 二进制文件 `aiops-backend`。
- 将后端文件自动拷贝到前端资源目录 `frontend/backend_dist/`。
- 在 `frontend/` 下执行 `npm install` 与 `npm run build`。
- 自动检测当前的 CPU 架构 (`x64` 或 `arm64`)，并使用 `electron-builder` 生成对应的 `.deb` 安装包。

---

## 3. 安装与运行

打包成功后，您将在控制台看到如下提示，输出最终的安装包路径（例如在 `frontend/release/` 下）：
```text
[SUCCESS] The generated Debian package is located at: /path/to/AIOPS/frontend/release/aiops-agent_1.0.0_amd64.deb
```

### 3.1 安装命令
使用 `dpkg` 命令安装：
```bash
sudo dpkg -i frontend/release/aiops-agent_1.0.0_amd64.deb
```

如果提示缺少系统依赖项，请运行以下命令自动修复依赖：
```bash
sudo apt-get install -f
```

### 3.2 运行应用
安装完成后，您可以在系统的**应用菜单/启动器**中找到 **"AIOps智能体"**，点击即可启动运行。

---

## 4. 常见问题排查

### 4.1 Python 依赖安装失败 (如 `cryptography` / `netmiko`)
- **原因**：编译某些 Python 原生 C 扩展库时缺少系统头文件。
- **解决方法**：确保已安装 `build-essential`、`libffi-dev` 和 `libssl-dev`。

### 4.2 UOS 下的架构选择
- UOS 常用架构有两种：信创 PC 常见的 **ARM64 (鲲鹏/飞腾/麒麟)** 以及普通 PC 的 **x86_64 (x64)**。
- 我们的 `build-deb.sh` 脚本具备**架构自适应能力**：在什么架构的 Linux 机器上运行该脚本，就会自动编译生成对应架构的 `.deb` 安装包。
