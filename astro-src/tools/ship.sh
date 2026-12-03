#!/bin/bash
# 构建、同步到根目录、提交并推送。
set -euo pipefail

cd "$(dirname "$0")/.."
REPO="$(cd .. && pwd)"
MSG="${1:-post: 自动更新}"

bun run build
bun tools/publish.mjs

cd "$REPO"
git add -A
if git diff --cached --quiet; then
  echo "没有改动，跳过提交"
  exit 0
fi
git -c user.name="破忒头" -c user.email="1336472689@qq.com" commit -q -m "$MSG"
GIT_SSH_COMMAND="ssh -i $HOME/.ssh/id_ed25519_github_monicaxiux -o IdentitiesOnly=yes" git push origin main
echo "已推送：$MSG"
