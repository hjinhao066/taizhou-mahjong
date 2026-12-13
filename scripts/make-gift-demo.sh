#!/bin/bash
# 扔道具演示视频合成（先跑 GIFT_DEMO=<目录> npx playwright test e2e/gift-demo.pw.ts --project=desktop）：frames.json（CDP 录屏帧 + 相对开拍的秒数）→ 按真实时间戳拼成 60fps，配 demo-audio.wav（0 秒 = 开拍）
set -euo pipefail
cd "${1:?用法：make-gift-demo.sh <GIFT_DEMO 输出目录>}"
LEN=10.6
python3 - "$LEN" <<'PY'
import json, sys
L = float(sys.argv[1])
fr = json.load(open('frames.json'))
# 开拍前最后一帧当第 0 秒的画面；之后按时间戳，每帧持续到下一帧
pre = [x for x in fr if x['t'] <= 0]
seq = ([dict(pre[-1], t=0.0)] if pre else []) + [x for x in fr if 0 < x['t'] < L]
with open('frames.txt', 'w') as f:
    for a, b in zip(seq, seq[1:] + [{'t': L}]):
        f.write(f"file '{a['f']}'\nduration {max(0.001, b['t'] - a['t']):.4f}\n")
    f.write(f"file '{seq[-1]['f']}'\n")
print('frames', len(seq), 'avg fps', round(len(seq) / L, 1))
PY
ffmpeg -v error -y -f concat -safe 0 -i frames.txt -i demo-audio.wav -t "$LEN" -map 0:v -map 1:a \
  -vf "fps=60,scale=1920:1080:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow -crf 18 -c:a aac -b:a 160k -movflags +faststart gift-fx-demo.mp4
ls -la gift-fx-demo.mp4
