# AGENTS.md

## 專案結構
- `index.html`:GitHub Pages 靜態戰情室(單檔,>2500 行)
- `data/`:前端讀取的 JSON(含 `regime.json`)
- `scripts/`:Python 資料/引擎腳本
- `src/`:核心程式(FSM + BT 引擎等)
- `mobile/`:Tauri 行動版

## 核心紅線
- 不得破壞既有 `data/regime.json` 格式、FSM+BT 引擎行為與 `mobile/` Tauri 相容性。
- 所有公開檔案與 JSON 嚴禁包含個人持股數量、成本、交割金額或 API Key。

## 大檔編輯紀律(`index.html`)
- 修改前先搜尋定位目標函式與行號,只做局部讀取與精準替換。
- 禁止全文讀取或整段重寫。

## 驗證
- 修改 Python 後執行:`python3 -m py_compile <變更檔案>`
- 前端新增外部連結必須驗證僅放行 `http://` 或 `https://`。
