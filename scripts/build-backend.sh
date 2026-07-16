#!/bin/bash
# AIOps 后端打包脚本 (Linux / 统信 UOS)
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/../backend"
FRONTEND_DIR="$SCRIPT_DIR/../frontend"

echo "============================================"
echo " AIOps 后端打包 (Linux / UOS)"
echo "============================================"

cd "$BACKEND_DIR"

echo "[1/3] 检查构建工具..."
echo "(请确保已通过 poetry install 安装了开发依赖)"

echo "[2/3] 打包后端服务..."
poetry run pyinstaller --onedir --name aiops-backend \
  --hidden-import=uvicorn.lifespan.on \
  --hidden-import=uvicorn.lifespan.off \
  --hidden-import=uvicorn.protocols.websockets.auto \
  --hidden-import=uvicorn.protocols.http.auto \
  --hidden-import=langchain_openai \
  --hidden-import=langchain_anthropic \
  --hidden-import=paramiko \
  --hidden-import=aiosmtplib \
  --collect-all langchain_core \
  --collect-all langgraph \
  --collect-all app \
  run.py

echo "[3/3] 复制到前端资源目录..."
mkdir -p "$FRONTEND_DIR/backend_dist"
cp -r dist/aiops-backend/* "$FRONTEND_DIR/backend_dist/"

echo "✓ 后端打包完成！"
echo ""
echo "下一步运行："
echo "  cd $FRONTEND_DIR && npm run build && npm run electron:build:linux"
