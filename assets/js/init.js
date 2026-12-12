/* assets/js/init.js — 啟動流程（DOMContentLoaded）— 必須最後載入
 * 純搬移自 index.html 原 inline <script>，無邏輯變更；以一般 <script src> 依序載入（非 ES module）。 */

        // 🟠 P1 修正：使用安全的事件監聽器綁定，避免覆寫常數變數
        // 🆕 Issue #172：初始化重接——遵循「行動→視覺→標的→除錯」四層注意力漏斗順序
        document.addEventListener('DOMContentLoaded', async () => {
            initMainTabs();                                             // 主分頁：還原上次分頁（預設 today）
            loadRegimeAlertBanner();                                    // 🔄 結構翻轉警示條（非阻塞，失敗靜默略過）
            bindDetailsResize();                                        // 🆕 PR#173 review P2-3：details 展開時 resize 保險
            await loadActionCenter();                                   // 第一層：行動指揮中心優先
            await loadMacroVisuals();                                   // 第二層：Stepper／Donut／乖離條
            const deep = await fetchJSON('data/deep_analysis.json').catch(() => null);
            window.__deep = deep; renderSniperTabs(deep || { all_results: [] });  // 第三層：狙擊看板 Tabs
            await loadDashboard();                                      // 第四層：後台除錯資訊（details 內）
            await loadScreener(); await loadCrypto(); await loadSetup(); await loadUS();
            // 保留：其他既有區塊渲染（巨觀配置／利率引擎／DCA 詳表／ETF 雷達）
            await loadMacro();
            await loadRateCycle();
            await loadDCA();
            await loadValueScreener();
            await loadDiscountHunter();
            await loadDecisions();
        });
