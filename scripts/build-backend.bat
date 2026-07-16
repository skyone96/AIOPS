@echo off
echo ============================================
echo  AIOps 后端打包 (Windows)
echo ============================================
cd /d "%~dp0..\backend"

echo [1/3] 检查构建工具...
echo (请确保已通过 poetry install 安装了开发依赖)

echo [2/3] 打包后端服务...
poetry run pyinstaller --onedir --name aiops-backend ^
  --hidden-import=uvicorn.lifespan.on ^
  --hidden-import=uvicorn.lifespan.off ^
  --hidden-import=uvicorn.protocols.websockets.auto ^
  --hidden-import=uvicorn.protocols.http.auto ^
  --hidden-import=langchain_openai ^
  --hidden-import=langchain_anthropic ^
  --hidden-import=paramiko ^
  --hidden-import=aiosmtplib ^
  --collect-all langchain_core ^
  --collect-all langgraph ^
  --collect-all app ^
  run.py

echo [3/3] 复制到前端资源目录...
if not exist "..\frontend\backend_dist" mkdir "..\frontend\backend_dist"
xcopy /E /I /Y "dist\aiops-backend" "..\frontend\backend_dist"

echo 后端打包完成！
