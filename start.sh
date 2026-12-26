#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "未找到 Node.js，请先安装 Node.js (https://nodejs.org)"
  read -n 1
  exit 1
fi
if [ ! -d "node_modules" ]; then
  echo "首次运行，正在安装依赖…"
  npm install
fi
echo "正在启动广州长隆 3D 旅游导览服务器，稍后将自动打开浏览器…"
npm run dev -- --host 0.0.0.0 --port 5173 --open
