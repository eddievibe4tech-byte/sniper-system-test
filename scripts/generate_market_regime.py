#!/usr/bin/env python3
"""
週末大盤結構掃描與產業輪動評估（獨立運算引擎）
產出標準化 market_regime.json，供 GitHub Pages 前端與任意 LLM (Gemini / OpenAI / Claude) 讀取。
"""

import json
import os
from datetime import datetime, timezone, timedelta
import yfinance as yf
import pandas as pd

TZ_TW = timezone(timedelta(hours=8))

# 1. 定義資產池（大盤基準 + 產業雷達池 + 舊衛星檢核）
BENCHMARKS = {
    "TWSE": ["^TWII"],
    "SPX": ["^GSPC"],
    "VOO": ["VOO"],
}

SECTOR_RADAR = [
    ("科技硬體_XLK", ["XLK"], "美股"),
    ("半導體_SMH", ["SMH"], "美股"),
    ("資安軟體_CIBR", ["CIBR"], "美股"),
    ("台股資安_00875", ["00875.TW", "00875.TWO"], "台股"),
    ("醫療保健_XLV", ["XLV"], "美股"),
    ("美股電力_XLU", ["XLU"], "美股"),
    ("台股電力_009805", ["009805.TW", "009805.TWO"], "台股"),
    ("金融_XLF", ["XLF"], "美股"),
    ("工業_XLI", ["XLI"], "美股"),
    ("必需消費_XLP", ["XLP"], "美股"),
]

FALLEN_ANGELS = ["INTC", "BA", "NKE", "ENPH", "PYPL", "PFE"]


def analyze_ticker(candidates):
    """嘗試候選代碼清單並計算最新價、20MA、60MA、近20日報酬率與乖離率。"""
    if isinstance(candidates, str):
        candidates = [candidates]

    for symbol in candidates:
        try:
            df = yf.download(symbol, period="6mo", progress=False, auto_adjust=False)
            if df is None or df.empty:
                continue
            close = df["Close"].iloc[:, 0] if isinstance(df["Close"], pd.DataFrame) else df["Close"]
            close = close.dropna()
            if len(close) < 25:
                continue

            curr_price = float(close.iloc[-1])
            last_date = close.index[-1].strftime("%Y-%m-%d")
            ma20_series = close.rolling(20).mean()
            ma20 = float(ma20_series.iloc[-1])
            ma60 = float(close.rolling(60).mean().iloc[-1]) if len(close) >= 60 else None

            ret_20d = float((curr_price / float(close.iloc[-21]) - 1) * 100)
            bias_20d = float((curr_price / ma20 - 1) * 100)
            below_20ma_3d = bool((close.iloc[-3:] < ma20_series.iloc[-3:]).all())

            return {
                "symbol": symbol,
                "date": last_date,
                "price": round(curr_price, 2),
                "ma20": round(ma20, 2),
                "ma60": round(ma60, 2) if ma60 is not None else None,
                "above_20ma": bool(curr_price > ma20),
                "above_60ma": bool(curr_price > ma60) if ma60 is not None else None,
                "below_20ma_3d": below_20ma_3d,
                "ret_20d_pct": round(ret_20d, 2),
                "bias_20ma_pct": round(bias_20d, 2),
            }
        except Exception:
            continue
    return None


def main():
    # 2. 執行數據抓取與計算
    benchmark_data = {k: analyze_ticker(v) for k, v in BENCHMARKS.items()}
    voo_info = benchmark_data.get("VOO")
    voo_ret_20d = voo_info["ret_20d_pct"] if voo_info else 0.0

    sector_results = []
    for name, candidates, market in SECTOR_RADAR:
        res = analyze_ticker(candidates)
        if res:
            res["name"] = name
            res["market"] = market
            res["rs_vs_voo_pct"] = round(res["ret_20d_pct"] - voo_ret_20d, 2)
            # 右側安全買點：收盤 > 20MA 且 20MA 乖離率 < 8%
            res["actionable_buy"] = bool(res["above_20ma"] and res["bias_20ma_pct"] < 8.0)
            if not res["above_20ma"]:
                res["entry_note"] = "月線下方觀望"
            elif res["bias_20ma_pct"] >= 8.0:
                res["entry_note"] = "乖離過大，等拉回 20MA 再買"
            else:
                res["entry_note"] = "符合右側安全買點"
            sector_results.append(res)

    sector_results.sort(key=lambda x: x["rs_vs_voo_pct"], reverse=True)

    fa_data = {sym: analyze_ticker([sym]) for sym in FALLEN_ANGELS}
    valid_fa = [v for v in fa_data.values() if v and v["above_60ma"] is not None]
    fa_below_60ma_ratio = (
        sum(1 for v in valid_fa if not v["above_60ma"]) / len(valid_fa)
        if valid_fa
        else 0.0
    )

    # 3. 判斷「結構翻轉觸發開關」
    triggers = []
    twse_below = bool(benchmark_data.get("TWSE") and benchmark_data["TWSE"]["below_20ma_3d"])
    spx_below = bool(benchmark_data.get("SPX") and benchmark_data["SPX"]["below_20ma_3d"])
    if twse_below or spx_below:
        broken = [k for k, flag in [("TWSE", twse_below), ("SPX", spx_below)] if flag]
        triggers.append(f"大盤連續 3 日破月線 (20MA)：{', '.join(broken)}")

    if valid_fa and fa_below_60ma_ratio >= 0.6:
        triggers.append(f"舊衛星名單失靈 ({round(fa_below_60ma_ratio * 100)}% 跌破 60MA 季線)")

    strong_sectors = [
        s["name"] for s in sector_results if s["rs_vs_voo_pct"] >= 5.0 and s["above_20ma"]
    ]
    if strong_sectors:
        triggers.append(f"出現強勢領漲板塊 (RS 領先 VOO >= +5%)：{', '.join(strong_sectors[:3])}")

    # 4. 打包標準 JSON
    output_payload = {
        "generated_at": datetime.now(TZ_TW).strftime("%Y-%m-%d %H:%M:%S UTC+8"),
        "regime_alert": len(triggers) > 0,
        "regime_status": "🔄 觸發重新布局警報" if triggers else "🟢 維持原陣型",
        "triggers": triggers,
        "risk_rules": {
            "core_target_pct": "75%-85% (VOO / VXUS / 00878)",
            "gold_target_pct": "5%-10% (GLDM / 00635U)",
            "satellite_p5_cap_pct": "15%-25%",
            "entry_discipline": "收盤 > 20MA 且 20MA 乖離率 < 8%",
            "cathay_us_path": "國泰美股定期定額（手續費 0.1 美元，對齊每月 4/14/24 圈存日）",
            "cathay_tw_path": "台股盤中零股買賣，看即時五檔賣1（買進）/ 買1（賣出）參考價",
        },
        "benchmarks": benchmark_data,
        "top_sectors": sector_results[:4],
        "all_sectors": sector_results,
        "fallen_angels_summary": {
            "total": len(FALLEN_ANGELS),
            "valid": len(valid_fa),
            "below_60ma_pct": round(fa_below_60ma_ratio * 100, 1),
        },
        "fallen_angels_status": fa_data,
    }

    output_path = os.environ.get("MARKET_REGIME_OUTPUT", "market_regime.json")
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(output_payload, f, ensure_ascii=False, indent=2)

    print(f"✅ 已產出 {output_path} | 狀態：{output_payload['regime_status']}")
    print(json.dumps(output_payload, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()