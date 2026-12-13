#!/usr/bin/env python3
"""生成台州麻将语音包：快捷语 p0..p21 + 吃碰杠胡自摸 + 34 张牌名 t-<code>（打牌报牌）+ 连庄 streak-1..10 / 破庄 streak-break，中文用豆包语音（火山引擎 V3 HTTP），英文用 ElevenLabs。

输出 static/voice/{zh|en}/{m1|m2|f1|f2}/{key}.mp3 和 static/voice/manifest.json。
已存在的文件跳过，加 --force 重做。密钥从环境变量读（VOLC_TTS_API_KEY、ELEVENLABS_API_KEY），不打印、不落盘。
生成的音频受各家 TTS 条款约束，不进仓库（见 README）。

用法:
  python3 scripts/gen-voice.py                 # 全部生成（跳过已有）
  python3 scripts/gen-voice.py --only zh/f1    # 只做某个声音（可多次）
  python3 scripts/gen-voice.py --keys hu,zimo  # 只做某些句子
  python3 scripts/gen-voice.py --keys t-m1,t-dr  # 只做某些牌名（m/p/s 1-9 万筒条，we/ws/ww/wn 东南西北，dr/dg/dw 中发白）
  python3 scripts/gen-voice.py --force         # 重新调接口并覆盖已有
  python3 scripts/gen-voice.py --reprocess     # 只用缓存的原始音频重做后期，不花钱
"""
import argparse, base64, json, os, re, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "static", "voice")
CHAT_TS = os.path.join(ROOT, "src", "engine", "chat.ts")
FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE = shutil.which("ffprobe") or "ffprobe"
# 接口原始音频缓存（不进项目），改后期参数时用 --reprocess 免费重做
RAW = os.path.join(tempfile.gettempdir(), "zj-mahjong-voice-raw")

CALLS = {
    "zh": {"chi": "吃！", "peng": "碰！", "gang": "杠！", "hu": "胡了！", "zimo": "自摸！"},
    "en": {"chi": "Chow!", "peng": "Pung!", "gang": "Kong!", "hu": "Mahjong!", "zimo": "Self-drawn!"},
}

VOICES = {
    "zh": {  # 豆包语音 seed-tts-1.0 公开音色
        "m1": {"speaker": "zh_male_yuanboxiaoshu_moon_bigtts", "label": "中年男"},
        "m2": {"speaker": "zh_male_yangguangqingnian_moon_bigtts", "label": "年轻男"},
        "f1": {"speaker": "zh_female_kailangjiejie_moon_bigtts", "label": "大姐"},
        "f2": {"speaker": "zh_female_linjianvhai_moon_bigtts", "label": "年轻女"},
    },
    "en": {  # ElevenLabs premade voices
        "m1": {"speaker": "nPczCjzI2devNBz1zQrb", "name": "Brian", "label": "Mature man"},
        "m2": {"speaker": "TX3LPaxmHKxFdv7VOQHJ", "name": "Liam", "label": "Young man"},
        "f1": {"speaker": "XrExE9yKIg1WjnnlVkGX", "name": "Matilda", "label": "Warm woman"},
        "f2": {"speaker": "cgSgspJ2msm6clMCkdW9", "name": "Jessica", "label": "Young woman"},
    },
}
ELEVEN_MODEL = "eleven_multilingual_v2"
CALL_KEYS = ["chi", "peng", "gang", "hu", "zimo"]

# 牌名：打出一张牌时报牌。key = t-<code>，code 与引擎牌码一致
_ZH_NUM = "一二三四五六七八九"
_EN_NUM = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]
TILE_CODES = (["m%d" % i for i in range(1, 10)] + ["p%d" % i for i in range(1, 10)] + ["s%d" % i for i in range(1, 10)]
              + ["we", "ws", "ww", "wn", "dr", "dg", "dw"])
TILES = {
    "zh": {**{"m%d" % i: _ZH_NUM[i - 1] + "万！" for i in range(1, 10)},
           **{"p%d" % i: _ZH_NUM[i - 1] + "筒！" for i in range(1, 10)},
           **{"s%d" % i: _ZH_NUM[i - 1] + "条！" for i in range(1, 10)},
           "we": "东风！", "ws": "南风！", "ww": "西风！", "wn": "北风！", "dr": "红中！", "dg": "发财！", "dw": "白板！"},
    # 英文结尾加 ! ：不加时 ElevenLabs 念得很慢且两词间停顿，单张 2 秒多
    "en": {**{"m%d" % i: _EN_NUM[i - 1] + (" Character!" if i == 1 else " Characters!") for i in range(1, 10)},
           **{"p%d" % i: _EN_NUM[i - 1] + (" Dot!" if i == 1 else " Dots!") for i in range(1, 10)},
           **{"s%d" % i: _EN_NUM[i - 1] + " Bamboo!" for i in range(1, 10)},
           "we": "East Wind!", "ws": "South Wind!", "ww": "West Wind!", "wn": "North Wind!",
           "dr": "Red Dragon!", "dg": "Green Dragon!", "dw": "White Dragon!"},
}
TILE_KEYS = ["t-" + c for c in TILE_CODES]

# 连庄、破庄（src/client/streak.ts 的 streakWord / brk；10 连以上都用 streak-10）
_ZH_CN = ["", "", "二", "三", "四", "五", "六", "七", "八", "九", "十"]
_EN_STREAK = {1: "Streak!", 2: "Double streak!", 3: "Triple streak!"}
STREAK = {
    "zh": {**{"streak-%d" % n: ("连庄！" if n == 1 else _ZH_CN[n] + "连庄！") for n in range(1, 11)}, "streak-break": "破庄！"},
    "en": {**{"streak-%d" % n: _EN_STREAK.get(n, "Streak times %d!" % n) for n in range(1, 11)}, "streak-break": "Streak broken!"},
}
STREAK_KEYS = list(STREAK["zh"].keys())
EN_TILE_SPEED = 1.1  # ElevenLabs voice_settings.speed（0.7–1.2），牌名要报得利索
ZH_TILE_MIN = 0.35  # 中文牌名短于这个就按 ZH_CALL_RATE 放慢重做一次

CHARS = {"volc": 0, "eleven": 0}


def read_key(var):
    key = os.environ.get(var, "").strip()
    if not key:
        raise SystemExit("missing environment variable %s" % var)
    return key


def parse_phrases():
    src = open(CHAT_TS, encoding="utf-8").read()
    out = {}
    for name, lang in (("PHRASES", "zh"), ("PHRASES_EN", "en")):
        m = re.search(r"export const %s = \[(.*?)\] as const" % name, src, re.S)
        items = re.findall(r"""'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)\"""", m.group(1))
        out[lang] = [a or b for a, b in items]
    assert len(out["zh"]) == len(out["en"]), "zh/en phrase count differs"
    # 电脑专用的即兴接话只显示文字，与 playVoice 和 check-voice 的范围一致。
    count = int(re.search(r"export const QUICK_COUNT = (\d+)", src).group(1))
    return {lang: lines[:count] for lang, lines in out.items()}


ZH_CALL_RATE = -20  # 单字的吃/碰/杠略放慢，拖一点尾音更像拍牌喊出来，也不会短到被吞


def volc_tts(key, text, speaker, rate=0):
    body = {"user": {"uid": "zj-mahjong"}, "req_params": {"text": text, "speaker": speaker,
            "audio_params": {"format": "mp3", "sample_rate": 24000, "speech_rate": rate}}}
    req = urllib.request.Request("https://openspeech.bytedance.com/api/v3/tts/unidirectional",
                                 data=json.dumps(body).encode(),
                                 headers={"X-Api-Key": key, "X-Api-Resource-Id": "seed-tts-1.0",
                                          "Content-Type": "application/json"})
    CHARS["volc"] += len(text)
    audio = b""
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            for line in r:
                line = line.strip()
                if not line:
                    continue
                j = json.loads(line)
                if j.get("data"):
                    audio += base64.b64decode(j["data"])
                elif j.get("code") not in (0, 20000000, None):
                    raise RuntimeError("volc %s %s" % (j.get("code"), j.get("message")))
    except urllib.error.HTTPError as e:
        raise RuntimeError("volc HTTP %s %s" % (e.code, e.read()[:200].decode("utf-8", "replace")))
    if not audio:
        raise RuntimeError("volc no audio")
    return audio


def eleven_tts(key, text, voice_id, speed=None):
    vs = {"stability": 0.4, "similarity_boost": 0.75, "style": 0.3, "use_speaker_boost": True}
    if speed:
        vs["speed"] = speed
    body = {"text": text, "model_id": ELEVEN_MODEL, "voice_settings": vs}
    req = urllib.request.Request(
        "https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=mp3_44100_128" % voice_id,
        data=json.dumps(body).encode(),
        headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    CHARS["eleven"] += len(text)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            audio = r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError("eleven HTTP %s %s" % (e.code, e.read()[:200].decode("utf-8", "replace")))
    if len(audio) < 500:
        raise RuntimeError("eleven tiny audio")
    return audio


TRIM = ("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,"
        "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse")


TARGET_LUFS = -16.0
LIMIT = 0.84  # 约 -1.5 dBFS 峰值


def loudness(path):
    """整合响度。短句不足 3 秒，ebur128/loudnorm 量不准，所以把片段循环 10 遍再量。"""
    r = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-stream_loop", "9", "-i", path,
                        "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True)
    vals = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(vals[-1]) if vals else None


def postprocess(raw_path, out_path):
    """去首尾静音 → 按循环量出的响度补增益到 -16 LUFS → 限幅 → 单声道 44.1k 64kbps。"""
    trimmed = out_path + ".trim.wav"
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", raw_path, "-af", TRIM,
                    "-ac", "1", "-ar", "44100", trimmed], check=True)
    i = loudness(trimmed)
    if i is None or i < -60:
        os.remove(trimmed)
        raise RuntimeError("silent clip")
    af = ("volume=%.2fdB,alimiter=limit=%s:attack=3:release=40:level=false,"
          "afade=t=in:d=0.01,areverse,afade=t=in:d=0.03,areverse" % (TARGET_LUFS - i, LIMIT))
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", trimmed, "-af", af,
                    "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "64k", out_path], check=True)
    os.remove(trimmed)


def duration(path):
    r = subprocess.run([FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", action="append", help="lang/voice, e.g. zh/m1")
    ap.add_argument("--keys", help="comma-separated keys, e.g. p0,hu")
    ap.add_argument("--reprocess", action="store_true", help="re-run ffmpeg from cached raw audio, no API calls")
    a = ap.parse_args()

    phrases = parse_phrases()
    keys = ["p%d" % i for i in range(len(phrases["zh"]))] + CALL_KEYS + TILE_KEYS + STREAK_KEYS
    want_keys = set(a.keys.split(",")) if a.keys else set(keys)
    texts = {lang: {**{"p%d" % i: t for i, t in enumerate(phrases[lang])}, **CALLS[lang],
                    **{"t-" + c: t for c, t in TILES[lang].items()}, **STREAK[lang]} for lang in ("zh", "en")}

    keyring = {}
    os.makedirs(RAW, exist_ok=True)
    failed, made = [], 0
    for lang in ("zh", "en"):
        for vid, v in VOICES[lang].items():
            if a.only and "%s/%s" % (lang, vid) not in a.only:
                continue
            d = os.path.join(OUT, lang, vid)
            os.makedirs(d, exist_ok=True)
            for k in keys:
                if k not in want_keys:
                    continue
                out = os.path.join(d, k + ".mp3")
                raw = os.path.join(RAW, "%s-%s-%s.mp3" % (lang, vid, k))
                if os.path.exists(out) and not (a.force or a.reprocess):
                    continue
                if a.reprocess and not os.path.exists(raw):
                    print("skip %s/%s/%s: no cached raw" % (lang, vid, k))
                    continue
                text = texts[lang][k]
                slow_raw = raw[:-4] + ".slow.mp3"  # 中文牌名放慢版的缓存
                if lang == "zh" and k in TILE_KEYS and os.path.exists(slow_raw) and not a.force:
                    raw = slow_raw
                ok, fresh = False, a.force
                for attempt in range(3):  # 最多重试两次
                    try:
                        if fresh or not os.path.exists(raw):  # 只有缓存里没有或 --force 才花钱调接口
                            if lang not in keyring:
                                keyring[lang] = read_key("VOLC_TTS_API_KEY" if lang == "zh" else "ELEVENLABS_API_KEY")
                            if lang == "zh":
                                slow = k in ("chi", "peng", "gang") or raw == slow_raw
                                audio = volc_tts(keyring[lang], text, v["speaker"], ZH_CALL_RATE if slow else 0)
                            else:
                                audio = eleven_tts(keyring[lang], text, v["speaker"], EN_TILE_SPEED if k in TILE_KEYS else None)
                            with open(raw, "wb") as f:
                                f.write(audio)
                        done = os.path.join(RAW, "%s-%s-%s.out.mp3" % (lang, vid, k))
                        postprocess(raw, done)
                        dur = duration(done)
                        if (lang == "zh" and k in TILE_KEYS and dur < ZH_TILE_MIN and raw != slow_raw
                                and not a.reprocess):
                            print("slow %s/%s/%s %.2fs < %.2fs, redo at rate %d" % (lang, vid, k, dur, ZH_TILE_MIN,
                                                                                  ZH_CALL_RATE))
                            raw, fresh = slow_raw, True
                            os.remove(done)
                            continue
                        min_dur = 0.3 if k in CALL_KEYS or k in TILE_KEYS or k in STREAK_KEYS else 0.6
                        if dur < min_dur:
                            raise RuntimeError("too short %.2fs" % dur)
                        os.replace(done, out)  # 校验通过才落到 static/voice
                        print("ok   %s/%s/%s %.2fs" % (lang, vid, k, dur))
                        ok, made = True, made + 1
                        break
                    except Exception as e:  # noqa: BLE001
                        print("fail %s/%s/%s try%d: %s" % (lang, vid, k, attempt + 1, e))
                        fresh = not a.reprocess  # 重试时重新合成（仅这一句）
                        time.sleep(2 * (attempt + 1))
                if not ok:
                    failed.append("%s/%s/%s" % (lang, vid, k))

    manifest = {lang: {vid: {kk: vv for kk, vv in v.items()} for vid, v in VOICES[lang].items()} for lang in VOICES}
    manifest["providers"] = {"zh": "volcengine-doubao seed-tts-1.0", "en": "elevenlabs " + ELEVEN_MODEL}
    manifest["keys"] = keys
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("made %d, failed %d %s; chars sent: volc=%d eleven=%d" % (made, len(failed), failed, CHARS["volc"],
                                                                     CHARS["eleven"]))


if __name__ == "__main__":
    main()
