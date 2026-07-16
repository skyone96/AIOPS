@echo off
echo ============================================
echo  AIOps 开发模式启动 (Windows)
echo ============================================

echo [1/2] 启动 Python 后端服务...
start "AIOps Backend" cmd /k "cd /d %~dp0..\backend && poetry run python run.py --port 18765"

echo 等待后端服务启动 (3秒)...
timeout /t 3 /nobreak >nul

echo [2/2] 启动前端开发服务...
cd /d "%~dp0..\frontend"
npm run dev
