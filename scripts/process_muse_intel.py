#!/usr/bin/env python3
"""
Muse 公開情報接收與 OpenRouter 免費模型清洗腳本（供 GitHub Actions 執行）
- 讀取 repository_dispatch 傳入的 CLIENT_PAYLOAD（僅含純公開市場與新聞摘要，不含個人持股）
- 與既有的 data/muse_intel.json 合併去重（保留最新 100 筆）
- 透過 OpenRouter :free 模型自動 Fallback 產出結構化交叉摘要；若全數限流 (429) 仍安全保留原始情報並完成寫檔
"""

import hashlib
import json
import os
import urllib.error
import urllib.request
from datetime import datetime, timezone, timedelta

TZ_TW = timezone(timedelta(hours=8))
OUTPUT_PATH = os.environ.get("INTEL_OUTPUT_JSON", "data/muse_intel.json")
REGIME_PATH = os.environ.get("MARKET_REGIME_JSON", "data/market_regime.json")
MAX_HISTORY = 100

# 預設免費備援模型清單（可透過 Repo Variable OPENROUTER_MODELS 覆蓋）
DEFAULT_FREE_MODELS = [
    "openrouter/free",
    "meta-llama/llama-3.3-70b-instruct:free",
    "google/gemma-3-27b-it:free",
    "qwen/qwen3-next-80b-a3b-instruct:free",
]


def load_json_safe(path, default):
    if not os.path.exists(path):
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def item_fingerprint(item):
    raw = f"{item.get('category','')}|{item.get('url','')}|{item.get('summary','')[:80]}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def call_openrouter_summary(new_items, regime_summary):
    api_key = (os.environ.get("OPENROUTER_API_KEY") or "").strip()
    if not api_key or not new_items:
        return None, "skipped (no API key or no new items)"

    env_models = (os.environ.get("OPENROUTER_MODELS") or "").strip()
    models = [m.strip() for m in env_models.split(",") if m.strip()] if env_models else DEFAULT_FREE_MODELS

    prompt = (
        "你是一位冷靜客觀的金融情報整理員。請僅根據下方公開情報與大盤狀態，輸出嚴格 JSON（不要加 markdown 圍欄），格式如下：\n"
        '{"headline": "一句話總結本批情報主軸（30字內）", '
        '"bullish_themes": ["利多主題1"], '
        '"bearish_risks": ["利空風險1"], '
        '"watchlist_focus": ["下週需追蹤的驗證點1", "驗證點2"]}\n\n'
        f"大盤技術面狀態（參考）：{json.dumps(regime_summary, ensure_ascii=False)}\n"
        f"本批公開情報：{json.dumps(new_items, ensure_ascii=False)}"
    )

    last_err = "unknown"
    for model in models:
        try:
            req_body = json.dumps(
                {
                    "model": model,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.2,
                    "max_tokens": 1000,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://openrouter.ai/api/v1/chat/completions",
                data=req_body,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "https://github.com/eddievibe4tech-byte/sniper-system-test",
                    "X-Title": "Sniper System Muse Intel Sync",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            content = data["choices"][0]["message"]["content"].strip()
            # 容錯移除偶發的 ```json 圍欄
            if content.startswith("```"):
                content = content.strip("`").replace("json\n", "", 1).strip()
            parsed = json.loads(content)
            if isinstance(parsed, dict) and "headline" in parsed:
                return parsed, f"ok ({model})"
            last_err = f"{model}: invalid schema"
        except urllib.error.HTTPError as e:
            last_err = f"{model}: HTTP {e.code}"
        except Exception as e:
            last_err = f"{model}: {e}"

    return None, f"fallback_to_raw ({last_err})"


def main():
    raw_payload = (os.environ.get("CLIENT_PAYLOAD") or "").strip()
    incoming = {}
    if raw_payload and raw_payload != "null":
        try:
            incoming = json.loads(raw_payload)
        except Exception as e:
            print(f"⚠️ CLIENT_PAYLOAD 解析失敗：{e}")

    new_items = incoming.get("items") if isinstance(incoming, dict) else []
    if not isinstance(new_items, list):
        new_items = []

    store = load_json_safe(
        OUTPUT_PATH,
        {"updated_at": "", "latest_ai_digest": None, "ai_status": "", "items": []},
    )
    existing_items = store.get("items", [])
    seen = {it.get("id") or item_fingerprint(it) for it in existing_items}

    added = []
    for it in new_items:
        if not isinstance(it, dict) or not it.get("summary"):
            continue
        clean = {
            "id": item_fingerprint(it),
            "received_at": str(it.get("received_at") or datetime.now(TZ_TW).strftime("%Y-%m-%d %H:%M")),
            "source": str(it.get("source") or "Meta Muse")[:60],
            "category": str(it.get("category") or "未分類")[:60],
            "sentiment": str(it.get("sentiment") or "中性")[:20],
            "tickers": str(it.get("tickers") or "")[:120],
            "summary": str(it.get("summary") or "")[:500],
            "url": str(it.get("url") or "")[:500],
        }
        if clean["id"] not in seen:
            seen.add(clean["id"])
            added.append(clean)

    merged = (added + existing_items)[:MAX_HISTORY]

    # 讀取大盤狀態摘要（若存在）供 OpenRouter 交叉整理，不含個人持股
    regime_raw = load_json_safe(REGIME_PATH, {})
    regime_summary = {
        "regime_status": regime_raw.get("regime_status"),
        "triggers": regime_raw.get("triggers", []),
        "top_sectors": [s.get("name") for s in regime_raw.get("top_sectors", [])[:3]],
    } if regime_raw else {}

    digest, ai_status = call_openrouter_summary(added or merged[:5], regime_summary)

    output = {
        "updated_at": datetime.now(TZ_TW).strftime("%Y-%m-%d %H:%M:%S UTC+8"),
        "new_items_added": len(added),
        "ai_status": ai_status,
        "latest_ai_digest": digest if digest else store.get("latest_ai_digest"),
        "items": merged,
    }

    os.makedirs(os.path.dirname(OUTPUT_PATH) or ".", exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(f"✅ 已更新 {OUTPUT_PATH} | 新增 {len(added)} 筆 | AI 狀態：{ai_status}")


if __name__ == "__main__":
    main()