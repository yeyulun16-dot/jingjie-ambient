@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 静界 · 白噪音与沉浸氛围混音器...
if not exist node_modules (
  echo 首次启动，正在安装项目依赖，请稍候...
  call npm install
)
call npm run dev -- --open
pause
