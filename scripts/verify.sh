#!/usr/bin/env bash
# 検証の入口。ローカル（AW の Dev Container）と CI（.github/workflows/ci.yml）が同じものを実行する。
# 工程と判定は AW の projects.toml の [projects.image-frame] の verify と同じ。
# xrift・jq・npm は PATH にあるものを使う。版は呼び出し側（Dev Container と workflow）が固定する。
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

npm ci --no-audit --no-fund
npm run typecheck
npm test
# 種類を指定した `xrift check <kind> --build` はビルドを省いて古い dist/ を検査するので使わない。
rm -rf -- dist
npm run build

# 報告はパイプに直接つながず一時ファイルに書く（CLI 0.26.0 は書いた直後に終了し、64 KiB を超えた分が捨てられうる）。
report="$(mktemp)"
trap 'rm -f -- "${report:?}"' EXIT
status=0
xrift check --json </dev/null >"$report" || status=$?
cat -- "$report" >&2
if [ "$status" -ne 0 ]; then
    echo "verify: xrift check exited with status ${status}" >&2
    exit 1
fi

# 新しい版があるときの更新通知（━ の区切り行に囲まれたブロック）だけを除く。ほかに JSON でない出力があれば失敗する。
filtered="$(sed '/^━━━/,/^━━━/d' -- "$report")"
if ! jq -e '(.results | length > 0 and all(.verdict == "APPROVE")) and .hasReject == false and .hasReview == false' \
    >/dev/null <<<"$filtered"; then
    echo "verify: xrift check is not all APPROVE (a REJECT/REVIEW verdict, hasReject/hasReview, no results, or a non-JSON report)" >&2
    exit 1
fi
count="$(jq -r '.results | length' <<<"$filtered")"
echo "xrift check: all ${count} files APPROVE (hasReject=false, hasReview=false)" >&2
