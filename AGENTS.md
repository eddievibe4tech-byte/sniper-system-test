# AGENTS.md

## 專案結構
- `index.html`:GitHub Pages 靜態戰情室 HTML 骨架(僅含標記與 CSS/JS 引用,不再放 inline `<style>`/`<script>`)
- `assets/css/`、`assets/js/`:由 `index.html` 拆出的前端靜態模組(見下方職責對照表)
- `data/`:前端讀取的 JSON(含 `regime.json`)
- `scripts/`:Python 資料/引擎腳本
- `src/`:核心程式(FSM + BT 引擎等)
- `mobile/`:Tauri 行動版

## 核心紅線
- 不得破壞既有 `data/regime.json` 格式、FSM+BT 引擎行為與 `mobile/` Tauri 相容性。
- 所有公開檔案與 JSON 嚴禁包含個人持股數量、成本、交割金額或 API Key。

## 前端模組職責對照表(`assets/`)
後續開發請直接修改對應的小檔,不要把 CSS/JS 寫回 `index.html`。

| 檔案 | 職責 |
|------|------|
| `assets/css/dashboard.css` | 全部自訂樣式(Loading 動畫、尺規、乖離條、主分頁按鈕等) |
| `assets/js/core.js` | 最先載入:`REPO_USER`/`BASE`、`fetchJSON`、`esc`、`fmtNum`、`safeHttpUrl`、`fallbackCopy`、主分頁切換(`switchMainTab`/`initMainTabs`)、`bindDetailsResize`、共用狀態(`__tableRenderGeneration`、`__tableState`) |
| `assets/js/action-center.js` | 第一層:行動指揮中心(`loadActionCenter`、`loadAdvice`)、盤前速覽(`renderTodayActionList`)、進場觸發/持倉策略/準備度(`generateEntryTriggers` 等,與 `src/position_manager.py` 鏡像)、行動看板、族群暴露、`copyDecisionReport` |
| `assets/js/sniper-tabs.js` | 第三層:狙擊標的看板 Tabs(`renderSniperTabs`、美股 Tab、🔄 結構輪動、📡 Muse 情報)、進場尺規、價格地圖/操作指引/賣的策略 |
| `assets/js/engines.js` | 特價獵人(`loadDiscountHunter`)、FSM+BT 決策引擎(`loadDecisions`)、各觀察池(`loadScreener`/`loadCrypto`/`loadSetup`/`loadUS`) |
| `assets/js/macro-charts.js` | 第二層視覺化圖表(`loadMacroVisuals`)、ETF 抄底雷達(`loadValueScreener`)、美債降息(`loadRateCycle`)、定期定額(`loadDCA`)、宏觀配置(`loadMacro`) |
| `assets/js/backtest-system.js` | 第四層:系統效能(`loadDashboard`)、準確率分析、Groq 勝率(`renderModelStats`)、近期預測紀錄、分析表格管線 |
| `assets/js/init.js` | 最後載入:僅放 `DOMContentLoaded` 啟動流程 |

載入規範:
- 一律使用一般 `<script src="assets/js/xxx.js"></script>` 依序載入(core → action-center → sniper-tabs → engines → macro-charts → backtest-system → init),**禁止** `type="module"`、禁止引入 Vite/Webpack,以保留 inline `onclick` 與全域函式相容性。
- 使用相對路徑(不加開頭 `/`),確保 GitHub Pages 子路徑與 Tauri 本機路徑皆可讀取。
- 新增函式前先搜尋是否已存在;跨模組呼叫的函式皆為全域,僅於執行期(非載入期)被呼叫,故模組間載入順序只需確保 `core.js` 最先、`init.js` 最後。

## 大檔編輯紀律(`assets/js/*.js`、`index.html`)
- 修改前先搜尋定位目標函式與行號,只做局部讀取與精準替換。
- 禁止全文讀取或整段重寫。
- 依上表只開啟對應模組小檔,不需讀取整個前端。

## 驗證
- 修改 Python 後執行:`python3 -m py_compile <變更檔案>`
- 修改前端 JS 後執行:`node --check assets/js/<變更檔案>.js`
- 前端新增外部連結必須驗證僅放行 `http://` 或 `https://`。
