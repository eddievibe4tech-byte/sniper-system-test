/* assets/js/core.js — 共用常數／狀態變數／基礎工具（fetchJSON、esc、fmtNum、safeHttpUrl、fallbackCopy、主分頁切換與圖表 resize）— 必須最先載入
 * 純搬移自 index.html 原 inline <script>，無邏輯變更；以一般 <script src> 依序載入（非 ES module）。 */

        // GitHub Repository 設定
        const REPO_USER = 'eddievibe4tech-byte'; 
        const REPO_NAME = 'sniper-system-test';
        
        // 🟢 P0 Patch 1: 統一 Fetch Helper - 計算專案根目錄（相容 GitHub Pages 的子路徑）
        // ✅ 修正：移除硬編碼 repo name，恢復可靠的三元運算式
        const path = window.location.pathname.split('?')[0].split('#')[0];  // 去 query 與 hash
        const BASE = path.endsWith('/')
            ? path
            : path.replace(/[^/]+$/, '');  // 移除最後一段（檔案名），保留目錄
        
        // 🔍 Debug log 協助診斷
        console.log('🔍 [DEBUG] pathname:', window.location.pathname);
        console.log('🔍 [DEBUG] BASE:', BASE);
        
        async function fetchJSON(relPath) {
            const url = BASE + relPath + '?v=' + Date.now();  // 破 GitHub Pages 快取
            console.log('🔍 [DEBUG] fetch:', url);
            const res = await fetch(url);
            if (!res.ok) {
                console.error('🔴 [ERROR]', relPath, 'HTTP', res.status);
                throw new Error(`${relPath} → HTTP ${res.status}`);
            }
            console.log('🟢 [SUCCESS]', relPath);
            return res.json();
        }
        
        // 保留原始 URL 作為備案
        const METRICS_URL = `https://raw.githubusercontent.com/${REPO_USER}/${REPO_NAME}/main/data/performance_metrics.json`;
        const TELEMETRY_URL = `https://raw.githubusercontent.com/${REPO_USER}/${REPO_NAME}/main/data/telemetry.json`;
        const POOL_URL = `https://raw.githubusercontent.com/${REPO_USER}/${REPO_NAME}/main/data/stock_pool.json`;
        const DEEP_URL = `https://raw.githubusercontent.com/${REPO_USER}/${REPO_NAME}/main/data/deep_analysis.json`;

        // ⚠️ 關鍵修正：將 Chart 實例存為變數，避免重複初始化報錯
        let accuracyChartInstance = null;

        // 簡單的 XSS 防護函數 (🔴 修正：精確判斷 null/undefined，避免誤殺數字 0)
        function escapeHTML(str) {
            if (str === null || str === undefined) return '-';
            return str.toString().replace(/[&<>"']/g, function(m) {
                return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[m];
            });
        }

        // 🆕 (PR#127 review) 統一數字格式化（單一全域定義，去除各渲染函數內的重複宣告 — DRY）：
        //    四捨五入至 2 位，防浮動精度長小數直出 DOM；
        //    null/undefined/空字串/非數值一律顯示 '-'（不可讓 Number(null)=0 誤導成「停損 0.00」）
        const fmtNum = (v) => {
            if (v == null || v === '') return '-';
            const n = Number(v);
            return Number.isFinite(n) ? n.toFixed(2) : '-';
        };

        // 🟡 Loading Spinner HTML 模板 (統一 UI)
        function getLoadingHtml(message) {
            return `<tr><td colspan="5" class="px-4 py-4 text-center"><div class="loading-spinner"></div> ${message}</td></tr>`;
        }

        // 🆕 (PR#121 review P0) 全域渲染世代計數器：
        //    每次 renderAnalysisTable 遞增；舊的 setTimeout 排程觸發時若世代已過期則跳過，
        //    避免快速切換排序/篩選時用舊資料繪製新 Canvas 的競態條件。
        let __tableRenderGeneration = 0;

        // ==========================================
        // 🆕 Sprint 1 (#160) 全局工具函數：部位計算、智慧單、行動看板
        // ==========================================
        window.stockDataMap = {}; // 用於安全傳遞股票資料，避免 HTML 跳脫問題

        // 🆕 統一表格狀態（排序 + 篩選同時生效，避免兩條管線互相覆蓋）
        window.__tableState = { sortBy: 'ev_score', filter: '' };

        const esc = escapeHTML;

        // ========== 主分頁（Main Tabs）切換 ==========
        const MAIN_TAB_KEYS = ['today', 'engines', 'macro', 'system'];
        const MAIN_TAB_STORAGE_KEY = 'sniper_main_tab';
        function switchMainTab(tabKey) {
            if (!MAIN_TAB_KEYS.includes(tabKey)) tabKey = 'today';
            document.querySelectorAll('[data-main-tab]').forEach(p =>
                p.classList.toggle('hidden', p.getAttribute('data-main-tab') !== tabKey));
            document.querySelectorAll('[data-main-tab-btn]').forEach(b => {
                const on = b.getAttribute('data-main-tab-btn') === tabKey;
                b.classList.toggle('tab-main-active', on);
                b.setAttribute('aria-selected', on ? 'true' : 'false');
            });
            try { localStorage.setItem(MAIN_TAB_STORAGE_KEY, tabKey); } catch (e) { /* 隱私模式略過 */ }
            // 隱藏分頁內的 Chart/Canvas 寬度可能為 0，顯示後觸發 resize 重繪
            requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
        }
        function initMainTabs() {
            let saved = 'today';
            try { saved = localStorage.getItem(MAIN_TAB_STORAGE_KEY) || 'today'; } catch (e) { /* 略過 */ }
            switchMainTab(MAIN_TAB_KEYS.includes(saved) ? saved : 'today');
        }

        // 🆕 PR#173 review P2-3：details 展開時觸發 resize，保險對策——
        //    Chart.js ResizeObserver 在關閉的 <details> 內初始為 0 高度，
        //    部分 CDN 版本不會自動修正，展開後手動派發 resize 事件讓圖表重算尺寸。
        function bindDetailsResize() {
            document.querySelectorAll('details').forEach(d =>
                d.addEventListener('toggle', () => { if (d.open) window.dispatchEvent(new Event('resize')); }));
        }

        // 僅允許 http(s) 連結，避免 javascript: 等 URL 注入
        function safeHttpUrl(u) {
            const raw = String(u || '').trim();
            if (!/^https?:\/\//i.test(raw)) return '';
            try {
                const parsed = new URL(raw);
                return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '';
            } catch (e) { return ''; }
        }

        // Fallback：非 HTTPS／舊瀏覽器無 clipboard API 時用 textarea + execCommand
        function fallbackCopy(text, done) {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand('copy');
                done();
            } catch (e) {
                alert('❌ 複製失敗，請手動複製');
            }
            document.body.removeChild(textarea);
        }
