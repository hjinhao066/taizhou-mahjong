#!/bin/sh
# 发版：把当前 HEAD 的文件树作为一个新提交接到 origin/master 后面并推送。
# 维护者本地有一段公开之前的私有历史，不能直接 push；本脚本只推文件树，不推本地历史。
# 用法：scripts/publish.sh "这次发版说明"      （不写说明就列出上次发版以来的本地提交标题）
set -eu
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "有未提交的改动，先提交再发版" >&2; exit 1; }
git fetch -q origin master
base=$(git rev-parse origin/master)
tree=$(git rev-parse 'HEAD^{tree}')
[ "$tree" != "$(git rev-parse "$base^{tree}")" ] || { echo "和 origin/master 一样，没东西要发" >&2; exit 0; }
last=$(git log -1 --format=%B "$base" | sed -n 's/^Source: //p' | tail -1)
if [ -z "$last" ] && [ "${FORCE:-}" != 1 ]; then
  echo "origin/master 最新提交不是本脚本发的（可能合了 GitHub 上的 PR）。先把它的改动合进本地再发，确认后加 FORCE=1：" >&2
  echo "  git fetch origin && git diff <上一个发版提交> origin/master | git apply -3" >&2
  exit 1
fi
msg=${1:-}
if [ -z "$msg" ]; then
  if [ -n "$last" ] && git cat-file -e "$last" 2>/dev/null; then
    msg="Release $(date +%Y-%m-%d)

$(git log --reverse --format='- %s' "$last..HEAD")"
  else
    msg="Release $(date +%Y-%m-%d)"
  fi
fi
commit=$(printf '%s\n\nSource: %s\n' "$msg" "$(git rev-parse HEAD)" | git commit-tree "$tree" -p "$base")
git push origin "$commit:refs/heads/master"
echo "已推送 $commit"
