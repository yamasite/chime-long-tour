#!/bin/bash
# One-click publish: push source to main and prebuilt dist/ to gh-pages via SSH
set -e
cd "$(dirname "$0")/.."

echo "[1/4] 构建生产静态站点…"
npm run build

echo "[2/4] 提交并推送源码到 main…"
git add -A
if ! git diff --cached --quiet; then
  git commit -m "Update Chimelong 3D tour guide ($(date '+%Y-%m-%d %H:%M'))" -q
fi
git push origin main

echo "[3/4] 发布构建产物到 gh-pages 分支…"
TMPD=$(mktemp -d /tmp/chimelong-ghpages.XXXXXX)
cp -R dist/. "$TMPD/"
(cd "$TMPD" && git init -b gh-pages -q && git config user.name "$(git config user.name)" && git config user.email "$(git config user.email)" && git add -A && git commit -m "Deploy Pages build $(date '+%Y-%m-%d %H:%M')" -q && GIT_TERMINAL_PROMPT=0 git push --force git@github.com:yamasite/chime-long-tour.git gh-pages:gh-pages)
rm -rf "$TMPD"

echo "[4/4] 完成！GitHub Pages 将于约 1 分钟内自动更新：https://yamasite.github.io/chime-long-tour/"
