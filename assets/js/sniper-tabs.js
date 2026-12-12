/* assets/js/sniper-tabs.js — 第三層：狙擊標的看板 Tabs（含美股、🔄 結構輪動、📡 Muse 情報、進場尺規、價格地圖／操作指引／賣的策略）
 * 純搬移自 index.html 原 inline <script>，無邏輯變更；以一般 <script src> 依序載入（非 ES module）。 */

        // 渲染分析表格（支援排序和篩選）
        // 🆕 交易計畫渲染（買點/賣點欄位）
        function renderTradingPlan(plan, currentPrice) {
            if (!plan || plan.entry_type === 'none') {
                return '<span class="text-gray-400 text-xs">—</span>';
            }

            const zone = Array.isArray(plan.entry_zone) ? plan.entry_zone : [null, null];
            const low = zone[0] != null ? zone[0] : '-';
            const high = zone[1] != null ? zone[1] : '-';

            // 🟢 P3：實作 currentPrice——現價落在進場區間時加綠色底線＝「就是現在」的視覺訊號
            const inZone = plan.entry_type !== 'none' &&
                           currentPrice != null &&
                           typeof low === 'number' && typeof high === 'number' &&
                           currentPrice >= low && currentPrice <= high;

            // 狀態顏色
            const statusColor = plan.entry_type === 'now' ? 'text-green-600 font-bold'
                               : 'text-yellow-600';

            return `
                <div class="text-xs space-y-0.5">
                    <div class="${statusColor}">${escapeHTML(plan.status)}</div>
                    <div class="text-gray-600 ${inZone ? 'underline decoration-green-500' : ''}">買：<b>${low}~${high}</b>${inZone ? ' 🎯' : ''}</div>
                    <div class="text-red-500">停損：${plan.stop_loss ?? '-'}</div>
                    <div class="text-green-600">停利：${plan.take_profit_1 ?? '-'}/${plan.take_profit_2 ?? '-'}</div>
                    <div class="text-gray-500">R/R：${plan.risk_reward ?? '-'}</div>
                </div>
            `;
        }

        // 🆕 視覺化價格圖表（Canvas 繪製）：進場區間綠底、現價藍點、停損紅虛線、TP1 黃線、TP2 綠線
        function renderPriceChart(canvas, plan, currentPrice) {
            if (!plan || plan.entry_type === 'none' || !canvas) return;

            const ctx = canvas.getContext('2d');
            const dpr = window.devicePixelRatio || 1;
            const rect = canvas.getBoundingClientRect();
            canvas.width = rect.width * dpr;
            canvas.height = 120 * dpr;
            canvas.style.width = rect.width + 'px';
            canvas.style.height = '120px';
            ctx.scale(dpr, dpr);

            const width = rect.width;
            const height = 120;
            const zone = Array.isArray(plan.entry_zone) ? plan.entry_zone : [];
            const low = zone[0] != null ? zone[0] : null;
            const high = zone[1] != null ? zone[1] : null;
            if (low == null || high == null) return;

            const prices = [
                plan.stop_loss, low, high,
                plan.take_profit_1, plan.take_profit_2, currentPrice
            ].filter(p => p != null && p > 0);

            if (prices.length === 0) return;

            const minP = Math.min(...prices) * 0.98;
            const maxP = Math.max(...prices) * 1.02;
            const range = maxP - minP;
            if (range <= 0) return; // 防呆：所有價格相同時不繪製（避免除零）

            const toX = (price) => ((price - minP) / range) * (width - 60) + 30;

            // 🆕 (PR#121 review P1) 智慧標籤位移：同一 y 層若兩標籤 x 距離 < 35px，
            //    左右交替偏移 20px（最多 3 次嘗試），避免價格接近時文字互相遮擋。
            const labelPositions = [];
            const addLabel = (price, text, y, color, font = 'bold 9px sans-serif') => {
                const x = toX(price);
                let adjustedX = x;
                let attempts = 0;
                while (attempts < 3) {
                    const conflict = labelPositions.some(pos =>
                        Math.abs(pos.x - adjustedX) < 35 && pos.y === y
                    );
                    if (!conflict) break;
                    adjustedX += (attempts % 2 === 0 ? 20 : -20); // 左右交替位移
                    attempts++;
                }
                adjustedX = Math.max(4, Math.min(adjustedX, width - 4)); // 防出界
                labelPositions.push({ x: adjustedX, y });

                ctx.fillStyle = color;
                ctx.font = font;
                ctx.textAlign = 'center';
                ctx.fillText(text, adjustedX, y);
            };

            // 背景
            ctx.fillStyle = '#f9fafb';
            ctx.fillRect(0, 0, width, height);

            // 進場區間（綠色背景）
            ctx.fillStyle = 'rgba(34, 197, 94, 0.15)';
            ctx.fillRect(toX(low), 15, Math.max(toX(high) - toX(low), 2), height - 30);

            // 現價標記（藍點 + 標籤）
            if (currentPrice != null && currentPrice > 0) {
                const x = toX(currentPrice);
                ctx.fillStyle = '#3b82f6';
                ctx.beginPath();
                ctx.arc(x, height / 2, 5, 0, Math.PI * 2);
                ctx.fill();
                addLabel(currentPrice, `現價 ${currentPrice}`, height / 2 - 10, '#1e40af', 'bold 11px sans-serif');
            }

            // 停損（紅虛線）
            if (plan.stop_loss != null) {
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 2;
                ctx.setLineDash([5, 3]);
                ctx.beginPath();
                ctx.moveTo(toX(plan.stop_loss), 15);
                ctx.lineTo(toX(plan.stop_loss), height - 15);
                ctx.stroke();
                ctx.setLineDash([]);
                addLabel(plan.stop_loss, `停損 ${plan.stop_loss}`, height - 5, '#dc2626');
            }

            // 停利 1（黃實線）
            if (plan.take_profit_1 != null) {
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(toX(plan.take_profit_1), 15);
                ctx.lineTo(toX(plan.take_profit_1), height - 15);
                ctx.stroke();
                addLabel(plan.take_profit_1, `+10% ${plan.take_profit_1}`, 12, '#d97706');
            }

            // 停利 2（綠實線）
            if (plan.take_profit_2 != null) {
                ctx.strokeStyle = '#22c55e';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(toX(plan.take_profit_2), 15);
                ctx.lineTo(toX(plan.take_profit_2), height - 15);
                ctx.stroke();
                addLabel(plan.take_profit_2, `+20% ${plan.take_profit_2}`, 12, '#16a34a');
            }

            // 🆕 (PR#121 review P2) 重置 Canvas 繪圖狀態（良好實踐，避免汙染後續繪圖）
            ctx.textAlign = 'start';
            ctx.textBaseline = 'alphabetic';
            ctx.setLineDash([]);
            ctx.globalAlpha = 1.0;
        }

        // 🆕 情境化操作指引（買入決策樹：如果...就...）
        function renderActionGuide(r) {
            if (!r.trading_plan || r.trading_plan.entry_type === 'none') {
                return '<p class="text-gray-400 text-sm">無操作指引（避開或觀望）</p>';
            }

            const tp = r.trading_plan;
            const gap = r.current_price && r.ma20 ? ((r.current_price - r.ma20) / r.ma20 * 100) : 0;
            // 🆕 (PR#127 review) fmtNum 已提升為全域單一定義（見 script 頂層）
            const zoneLow = Array.isArray(tp.entry_zone) ? fmtNum(tp.entry_zone[0]) : '-';
            const zoneHigh = Array.isArray(tp.entry_zone) ? fmtNum(tp.entry_zone[1]) : '-';

            let guide = '<div class="text-sm space-y-2">';

            if (tp.entry_type === 'pullback' && gap > 3) {
                guide += `<p class="font-semibold text-blue-700">📌 情境 A：價格回踩到 ${zoneLow}~${zoneHigh}</p>`;
                guide += `<p class="ml-4 text-gray-700">→ 掛限價單買入，設停損 ${fmtNum(tp.stop_loss)}，停利 ${fmtNum(tp.take_profit_1)}/${fmtNum(tp.take_profit_2)}</p>`;
                guide += `<p class="font-semibold text-blue-700 mt-2">📌 情境 B：價格突破前高（需手動確認）</p>`;
                guide += `<p class="ml-4 text-gray-700">→ 市價追入半倉，設停損 突破價-4%</p>`;
                guide += `<p class="font-semibold text-blue-700 mt-2">📌 情境 C：價格跌破 MA20（${fmtNum(r.ma20)}）</p>`;
                guide += `<p class="ml-4 text-gray-700">→ 不買入，等站回 MA20 再說</p>`;
            } else if (tp.entry_type === 'now') {
                guide += `<p class="font-semibold text-green-700">📌 現在可進場（現價 ${fmtNum(r.current_price)} 在進場區間內）</p>`;
                guide += `<p class="ml-4 text-gray-700">→ 限價單 ${zoneLow}~${zoneHigh}，設停損 ${fmtNum(tp.stop_loss)}</p>`;
            } else if (tp.entry_type === 'reclaim') {
                guide += `<p class="font-semibold text-yellow-700">📌 等價格站回 MA20（${fmtNum(r.ma20)}）</p>`;
                guide += `<p class="ml-4 text-gray-700">→ 確認收盤站穩後再進場，設停損 MA20-3%</p>`;
            } else {
                // 🆕 (PR#121 review P1) Fallback：資料異常（如 pullback 但 gap<=3）時顯示通用提示，避免空白卡片
                guide += `<p class="font-semibold text-gray-700">📌 操作建議</p>`;
                guide += `<p class="ml-4 text-gray-700">→ ${escapeHTML(tp.action_now ?? '觀望')}</p>`;
            }

            guide += '</div>';
            return guide;
        }

        // 🆕 賣的策略（持倉管理：分階段出場＋移動停利＋時間停利＋技術面出場）
        function renderExitStrategy(r) {
            if (!r.trading_plan || !r.trading_plan.exit_strategy) {
                return '<p class="text-gray-400 text-sm">無出場策略</p>';
            }

            const es = r.trading_plan.exit_strategy;

            // 🆕 (PR#127 review) fmtNum 已提升為全域單一定義（見 script 頂層）

            let html = '<div class="text-sm space-y-3">';

            // 初始停損
            html += `<div class="border-l-4 border-red-500 pl-3">`;
            html += `<p class="font-semibold text-red-700">🛑 初始停損：${fmtNum(es.initial_stop)}</p>`;
            html += `<p class="text-gray-600 text-xs">跌破此價無條件出場，控制最大虧損</p>`;
            html += `</div>`;

            // 階段 1：+10%
            if (es.stage_1) {
                html += `<div class="border-l-4 border-yellow-500 pl-3">`;
                html += `<p class="font-semibold text-yellow-700">📈 階段 1：${escapeHTML(es.stage_1.trigger ?? '')}</p>`;
                html += `<p class="text-gray-600 text-xs">→ ${escapeHTML(es.stage_1.action ?? '')}</p>`;
                html += `</div>`;
            }

            // 階段 2：+20%
            if (es.stage_2) {
                html += `<div class="border-l-4 border-green-500 pl-3">`;
                html += `<p class="font-semibold text-green-700">🚀 階段 2：${escapeHTML(es.stage_2.trigger ?? '')}</p>`;
                html += `<p class="text-gray-600 text-xs">→ ${escapeHTML(es.stage_2.action ?? '')}</p>`;
                html += `</div>`;
            }

            // 階段 3：移動停利
            if (es.stage_3) {
                html += `<div class="border-l-4 border-blue-500 pl-3">`;
                html += `<p class="font-semibold text-blue-700">🎯 階段 3：${escapeHTML(es.stage_3.action ?? '')}</p>`;
                html += `<p class="text-gray-600 text-xs">→ 當前 MA20：${fmtNum(es.stage_3.moving_stop)}（每日更新）｜${escapeHTML(es.stage_3.trigger ?? '')}</p>`;
                html += `</div>`;
            }

            // 時間停利
            if (es.time_stop) {
                html += `<div class="border-l-4 border-gray-400 pl-3">`;
                html += `<p class="font-semibold text-gray-700">⏰ 時間停利：${escapeHTML(es.time_stop.action ?? '')}</p>`;
                html += `<p class="text-gray-600 text-xs">→ ${escapeHTML(es.time_stop.reason ?? '')}</p>`;
                html += `</div>`;
            }

            // 技術面出場
            if (es.technical_exit) {
                // 🆕 (PR#127 review) RSI 警示：目前 RSI >= 超買閾值 → 紅色「已達超買，注意減碼」
                //    （PR#127 review：先檢查 null，避免 Number(null)=0 的隱式轉換誤判）
                const rsiTh = es.technical_exit.rsi_overbought ?? 75;
                const rsiCurVal = es.technical_exit.rsi_current;
                const rsiCur = rsiCurVal != null ? Number(rsiCurVal) : NaN;
                const rsiWarn = Number.isFinite(rsiCur) && rsiCur >= Number(rsiTh)
                    ? `<p class="text-red-600 text-xs font-semibold">⚠️ 目前 RSI ${rsiCur.toFixed(1)} ≥ ${rsiTh}：已達超買，注意減碼</p>`
                    : '';
                // 🆕 MA50：backend 依 stock.get('ma50') 帶出（PR#127 review 解除硬編碼）
                //    資料管線尚未提供 → null → 誠實顯示「待補數據」而非假裝有數值
                const ma50Text = es.technical_exit.ma50 != null
                    ? fmtNum(es.technical_exit.ma50)
                    : '待補數據';
                html += `<div class="border-l-4 border-purple-500 pl-3">`;
                html += `<p class="font-semibold text-purple-700">⚡ 技術面出場：${escapeHTML(es.technical_exit.action ?? '')}</p>`;
                html += `<p class="text-gray-600 text-xs">→ ${escapeHTML(es.technical_exit.reason ?? '')}｜MA50：${ma50Text}${es.technical_exit.ma50_available === false ? '（尚無 MA50，跌破 MA50 條件暫不適用）' : ''}</p>`;
                html += rsiWarn;
                html += `</div>`;
            }

            html += '</div>';
            return html;
        }

        // ========== 第三層：狙擊標的看板 Tabs + 進場尺規 ==========
        function classify(r) {
            const tp = r.trading_plan;
            if (!tp || tp.entry_type === 'none') return 'avoid';
            return tp.entry_type === 'now' ? 'now' : 'wait';
        }
        function renderRuler(tp, price) {
            if (!tp || tp.entry_type === 'none') return '<span class="text-gray-400 text-xs">—</span>';
            const lo = tp.stop_loss, hi = tp.take_profit_1, [z1, z2] = tp.entry_zone || [price, price];
            const span = (hi - lo) || 1, pos = v => Math.max(0, Math.min(100, (v - lo) / span * 100));
            return `<div class="ruler">
                <div class="ruler-seg" style="left:${pos(lo)}%;width:${pos(z1) - pos(lo)}%;background:#fee2e2"></div>
                <div class="ruler-seg" style="left:${pos(z1)}%;width:${pos(z2) - pos(z1)}%;background:#dcfce7"></div>
                <div class="ruler-seg" style="left:${pos(z2)}%;width:${pos(hi) - pos(z2)}%;background:#fef9c3"></div>
                <div class="ruler-dot" style="left:${pos(price)}%"></div></div>
                <div class="ruler-labels"><span>停損 ${lo}</span><span>區間 ${z1}~${z2}</span><span>停利 ${hi}</span></div>`;
        }
        let activeTab = 'now';
        // 🆕 PR#173 review P3-2：Tab 異步渲染代幣——快速切 Tab 時舊請求完成後比對 token，過期即作廢回寫
        let __tabRenderToken = 0;
        function switchTab(k) { activeTab = k; renderSniperTabs(window.__deep || { all_results: [] }); }
        // 🆕 PR#173 review P1-2：詳情卡共用 builder（價格地圖／買入操作指引／賣的策略），
        //    接進狙擊看板可展開列，取代隨舊表格消失的 #121 三張卡。
        function renderDetailCards(r) {
            const tp = r.trading_plan;
            const priceChartCard = (tp && tp.entry_type !== 'none' && Array.isArray(tp.entry_zone)) ? `
                <div class="bg-white p-3 rounded border">
                    <h5 class="text-sm font-bold mb-2">📊 價格地圖</h5>
                    <canvas id="price-chart-${r.code}" class="w-full" style="height:120px;"></canvas>
                    <div class="mt-2 flex flex-wrap gap-2 text-[11px] text-gray-600">
                        <span>🔵 現價 ${fmtNum(r.current_price)}</span>
                        <span>🟢 買點 ${fmtNum(tp.entry_zone[0])}~${fmtNum(tp.entry_zone[1])}</span>
                        <span>🔴 停損 ${fmtNum(tp.stop_loss)}</span>
                        <span>🟡 +10% ${fmtNum(tp.take_profit_1)}</span>
                        <span>🟢 +20% ${fmtNum(tp.take_profit_2)}</span>
                    </div>
                </div>` : '';
            const exitCard = (tp && tp.exit_strategy) ? `
                <div class="bg-white p-3 rounded border"><h5 class="text-sm font-bold mb-2">💰 賣的策略</h5>${renderExitStrategy(r)}</div>` : '';
            return `<div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                ${priceChartCard}
                <div class="bg-white p-3 rounded border"><h5 class="text-sm font-bold mb-2">📌 買入操作指引</h5>${renderActionGuide(r)}</div>
                ${exitCard}
            </div>`;
        }
        // 🆕 展開/收合詳情列；展開時延遲繪製價格地圖 Canvas（复用既有世代計數器防競態）
        function toggleSniperDetail(code) {
            const row = document.getElementById('sniper-detail-' + code);
            if (!row) return;
            row.classList.toggle('hidden');
            if (!row.classList.contains('hidden')) {
                const r = ((window.__deep || {}).all_results || []).find(x => String(x.code) === String(code));
                if (r && r.trading_plan) {
                    const thisGeneration = ++__tableRenderGeneration;
                    setTimeout(() => {
                        if (thisGeneration !== __tableRenderGeneration) return;
                        const canvas = document.getElementById('price-chart-' + code);
                        if (canvas) renderPriceChart(canvas, r.trading_plan, r.current_price);
                    }, 50);
                }
            }
        }
        function renderSniperTabs(deep) {
            const g = { now: [], wait: [], avoid: [] };
            (deep.all_results || []).forEach(r => g[classify(r)].push(r));
            const tabsEl = document.getElementById('sniper-tabs');
            if (!tabsEl) return;
            tabsEl.innerHTML =
                [['now', `🟢 今日可進場 (${g.now.length})`], ['wait', `⏳ 等回踩/觀察 (${g.wait.length})`],
                 ['avoid', `🔴 避開/超買 (${g.avoid.length})`], ['us', '🌍 美股動能/ETF'],
                 ['regime', '🔄 結構輪動'], ['muse', '📡 Muse 情報']]
                .map(([k, l]) => `<button class="tab ${k === activeTab ? 'tab-active' : ''}" onclick="switchTab('${k}')">${l}</button>`).join('');
            const body = document.getElementById('sniper-body');
            if (!body) return;
            if (activeTab === 'us') return renderUsTab(body);
            if (activeTab === 'regime') return renderRegimeTab(body);
            if (activeTab === 'muse') return renderMuseTab(body);
            const rows = g[activeTab];
            body.innerHTML = rows.length ? `<table class="min-w-full text-sm"><thead><tr class="text-gray-500 text-xs">
                <th class="text-left">股票</th><th>現價/MA20</th><th>EV</th><th>建議</th><th class="w-64">進場尺規（停損→區間→停利）</th><th>狀態</th><th></th></tr></thead><tbody>` +
                rows.map(r => `<tr class="border-t"><td class="py-2"><b>${esc(r.code)}</b> ${esc(r.name)}</td>
                    <td>$${r.current_price} / ${r.ma20}</td>
                    <td class="font-bold ${(r.ev_score||0)>=70?'text-green-600':(r.ev_score||0)<40?'text-red-600':''}">${r.ev_score}</td>
                    <td>${esc(r.recommendation)}</td><td>${renderRuler(r.trading_plan, r.current_price)}</td>
                    <td class="text-xs">${esc((r.trading_plan || {}).status || '—')}</td>
                    <td><button onclick="toggleSniperDetail('${esc(String(r.code))}')" class="text-xs text-blue-600 hover:underline whitespace-nowrap">🔍 詳情</button></td></tr>
                <tr id="sniper-detail-${esc(String(r.code))}" class="hidden"><td colspan="7" class="p-3 bg-gray-50">${renderDetailCards(r)}</td></tr>`).join('') + '</tbody></table>'
                : '<p class="text-gray-500 text-sm p-4">此分類目前無標的</p>';
        }
        async function renderUsTab(body) {
            const token = ++__tabRenderToken;
            const [us, vc] = await Promise.all([
                fetchJSON('data/us_candidates.json').catch(() => null),
                fetchJSON('data/value_candidates.json').catch(() => null)]);
            // 🆕 PR#173 review P3-2：await 期間若已切換 Tab（token 過期或 activeTab 非 us），丟棄本次回寫
            if (token !== __tabRenderToken || activeTab !== 'us') return;
            const rows = (us && us.candidates || []).map(c => `<tr class="border-t"><td class="py-2"><b>${esc(c.symbol)}</b></td><td>$${c.price}</td><td>${esc(c.scenario)}</td><td>${esc(c.recommendation || '')}</td><td class="text-xs">${esc(c.stop_loss || '')}</td></tr>`).join('');
            const etfs = (vc && vc.etf_monitor || []).map(b => `<tr class="border-t"><td class="py-2"><b>${esc(b.symbol)}</b></td><td>$${b.price}</td><td>${esc(b.strategy || '')}</td><td>${b.bias_ma200_pct > 0 ? '+' : ''}${b.bias_ma200_pct}%</td><td class="text-xs">RSI ${b.rsi14}</td></tr>`).join('');
            body.innerHTML = `<table class="min-w-full text-sm"><thead><tr class="text-gray-500 text-xs"><th class="text-left">標的</th><th>價格</th><th>情境/策略</th><th>建議/乖離</th><th>停損/RSI</th></tr></thead><tbody>${rows}${etfs}</tbody></table>`;
        }

        // ==========================================
        // 🔄 週末結構輪動（data/market_regime.json）＋ 📡 Muse 情報（data/muse_intel.json）
        // 皆為新增函式；讀取失敗一律容錯，不影響既有分頁
        // ==========================================
        // 相容 generate_market_regime.py 實際輸出（all_sectors / fallen_angels_status）與初始骨架（sector_radar / fallen_angels）
        function getRegimeSectors(d) {
            const s = (d && (Array.isArray(d.sector_radar) && d.sector_radar.length ? d.sector_radar : d.all_sectors)) || [];
            return Array.isArray(s) ? s : [];
        }
        function getRegimeFallenAngels(d) {
            const f = (d && ((d.fallen_angels && Object.keys(d.fallen_angels).length) ? d.fallen_angels : d.fallen_angels_status)) || {};
            return (f && typeof f === 'object') ? f : {};
        }

        const fmtSigned = (v) => (v == null || v === '' || isNaN(Number(v))) ? '-' : `${Number(v) > 0 ? '+' : ''}${fmtNum(v)}%`;

        // Layer 1：結構翻轉警示條（僅 regime_alert === true 才顯示；失敗靜默略過）
        async function loadRegimeAlertBanner() {
            try {
                const d = await fetchJSON('data/market_regime.json');
                window.__regime = d;
                const banner = document.getElementById('regime-alert-banner');
                if (!banner || !d || d.regime_alert !== true) return;
                const trig = Array.isArray(d.triggers) ? d.triggers : [];
                banner.innerHTML = `<div class="flex items-start gap-2"><span class="text-xl">🚨</span><div>
                    <div class="font-semibold text-red-800">結構翻轉警示：${esc(d.regime_status || '觸發重新布局警報')}</div>
                    ${trig.length ? `<ul class="list-disc ml-5 mt-1 text-sm text-red-700">${trig.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
                    <div class="text-xs text-red-500 mt-1">更新：${esc(d.generated_at || '-')}（詳見「🔄 結構輪動」分頁）</div>
                </div></div>`;
                banner.classList.remove('hidden');
            } catch (e) {
                console.warn('market_regime.json 警示條略過:', e && e.message);
            }
        }

        // 國泰證券執行紀律 + market_regime.json → 純文字（供貼給任意 LLM 做風控檢核）
        function buildRegimeCopyText(d) {
            const rr = (d && d.risk_rules) || {};
            const lines = [
                '【國泰證券執行紀律與風控提示詞】',
                '請你扮演冷靜的風控顧問，僅依下方 market_regime.json 與執行紀律，檢核本週是否需調整持股；不得建議超出紀律的操作。',
                '',
                '【執行紀律】',
                `1. 進場紀律：${rr.entry_discipline || '收盤 > 20MA 且 20MA 乖離率 < 8%'}`,
                `2. 核心配置：${rr.core_target_pct || '75%-85% (VOO / VXUS / 00878)'}`,
                `3. 黃金配置：${rr.gold_target_pct || '5%-10% (GLDM / 00635U)'}`,
                `4. 衛星上限：${rr.satellite_p5_cap_pct || '15%-25%'}`,
                `5. 國泰美股路徑：${rr.cathay_us_path || '國泰美股定期定額（手續費 0.1 美元，對齊每月 4/14/24 圈存日）'}`,
                `6. 國泰台股路徑：${rr.cathay_tw_path || '台股盤中零股買賣，看即時五檔賣1（買進）/ 買1（賣出）參考價'}`,
                '7. 大盤連續 3 日收盤跌破 20MA、或墜落天使多數跌破 60MA → 暫停加碼衛星，回歸核心配置。',
                '',
                '【market_regime.json】',
                JSON.stringify(d || {}, null, 2)
            ];
            return lines.join('\n');
        }
        async function copyRegimeJson() {
            let d = window.__regime;
            if (!d) { try { d = await fetchJSON('data/market_regime.json'); window.__regime = d; } catch (e) { d = null; } }
            if (!d) return alert('❌ 尚無結構輪動資料可複製');
            const text = buildRegimeCopyText(d);
            const done = () => alert('✅ 已複製 JSON + 國泰風控提示詞到剪貼簿');
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
            } else {
                fallbackCopy(text, done);
            }
        }

        async function renderRegimeTab(body) {
            const token = ++__tabRenderToken;
            body.innerHTML = '<p class="text-gray-500 text-sm p-4">載入中...</p>';
            const d = await fetchJSON('data/market_regime.json').catch(() => null);
            if (token !== __tabRenderToken || activeTab !== 'regime') return;
            if (!d) { body.innerHTML = '<p class="text-gray-500 text-sm p-4">暫無結構輪動資料（data/market_regime.json 載入失敗）</p>'; return; }
            window.__regime = d;

            const trig = Array.isArray(d.triggers) ? d.triggers : [];
            const head = `<div class="mb-3 p-3 rounded border ${d.regime_alert === true ? 'bg-red-50 border-red-300' : 'bg-gray-50'}">
                <div class="flex flex-wrap justify-between items-center gap-2">
                    <div><span class="font-bold">${esc(d.regime_status || '-')}</span>
                        <span class="text-xs text-gray-500 ml-2">更新：${esc(d.generated_at || '尚未產生')}</span></div>
                    <button onclick="copyRegimeJson()" class="px-3 py-1 bg-blue-500 text-white rounded-lg text-xs hover:bg-blue-600">📋 複製 JSON + 國泰風控提示詞</button>
                </div>
                ${trig.length ? `<ul class="list-disc ml-5 mt-2 text-sm text-gray-700">${trig.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p class="text-xs text-gray-500 mt-2">目前無觸發條件</p>'}
            </div>`;

            const sectors = getRegimeSectors(d).slice().sort((a, b) => (b.rs_vs_voo_pct ?? -Infinity) - (a.rs_vs_voo_pct ?? -Infinity));
            const sectorTable = sectors.length ? `<table class="min-w-full text-sm mb-4"><thead><tr class="text-gray-500 text-xs">
                <th class="text-left">#</th><th class="text-left">名稱</th><th>最新價</th><th>20MA</th><th>乖離率</th><th>20日報酬</th><th>RS vs VOO</th><th class="text-left">進場紀律判定</th></tr></thead><tbody>` +
                sectors.map((s, i) => {
                    const ok = s.actionable_buy === true;
                    return `<tr class="border-t"><td class="py-2">${i + 1}</td><td><b>${esc(s.name || s.symbol)}</b> <span class="text-xs text-gray-400">${esc(s.symbol || '')}</span></td>
                        <td class="text-center">${fmtNum(s.price)}</td><td class="text-center">${fmtNum(s.ma20)}</td>
                        <td class="text-center">${fmtSigned(s.bias_20ma_pct)}</td><td class="text-center">${fmtSigned(s.ret_20d_pct)}</td>
                        <td class="text-center font-bold ${(s.rs_vs_voo_pct || 0) >= 0 ? 'text-green-600' : 'text-red-600'}">${fmtSigned(s.rs_vs_voo_pct)}</td>
                        <td class="text-xs ${ok ? 'text-green-700 font-semibold' : 'text-gray-600'}">${ok ? '✅ ' : '⏸ '}${esc(s.entry_note || '-')}</td></tr>`;
                }).join('') + '</tbody></table>'
                : '<p class="text-gray-500 text-sm p-2 mb-4">尚無產業雷達池資料（待週末掃描產出）</p>';

            const fa = Object.entries(getRegimeFallenAngels(d));
            const faHtml = fa.length ? `<div class="grid grid-cols-2 md:grid-cols-3 gap-2">` + fa.map(([sym, v]) => {
                if (!v) return `<div class="p-2 border rounded text-sm bg-gray-50"><b>${esc(sym)}</b><div class="text-xs text-gray-400">無資料</div></div>`;
                const above = v.above_60ma;
                const cls = above === true ? 'bg-green-50 border-green-300' : above === false ? 'bg-red-50 border-red-300' : 'bg-gray-50';
                return `<div class="p-2 border rounded text-sm ${cls}"><b>${esc(sym)}</b>
                    <div class="text-xs">現價 ${fmtNum(v.price)} / 60MA ${fmtNum(v.ma60)}</div>
                    <div class="text-xs font-semibold">${above === true ? '🟢 站上 60MA' : above === false ? '🔴 跌破 60MA' : '資料不足'}</div></div>`;
            }).join('') + '</div>' : '<p class="text-gray-500 text-sm p-2">尚無墜落天使資料</p>';

            body.innerHTML = head +
                `<h4 class="font-bold text-sm mb-2">📊 產業雷達池 RS 排名</h4>${sectorTable}` +
                `<h4 class="font-bold text-sm mb-2">👼 墜落天使 60MA 狀態（${fa.length} 檔）</h4>${faHtml}`;
        }

        async function renderMuseTab(body) {
            const token = ++__tabRenderToken;
            body.innerHTML = '<p class="text-gray-500 text-sm p-4">載入中...</p>';
            let d = null;
            try {
                const res = await fetch(BASE + 'data/muse_intel.json?v=' + Date.now());
                if (!res.ok) throw new Error('HTTP ' + res.status);
                d = await res.json();
            } catch (e) {
                console.warn('muse_intel.json 載入失敗:', e && e.message);
            }
            if (token !== __tabRenderToken || activeTab !== 'muse') return;
            if (!d) { body.innerHTML = '<p class="text-gray-500 text-sm p-4">暫無 Muse 情報（data/muse_intel.json 載入失敗）</p>'; return; }

            const list = (arr) => Array.isArray(arr) && arr.length ? `<ul class="list-disc ml-5">${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<span class="text-gray-400">-</span>';
            const g = d.latest_ai_digest;
            const digest = g ? `<div class="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2 text-sm">
                    <div class="p-2 bg-green-50 rounded border border-green-200"><b class="text-green-700">📈 利多主題</b>${list(g.bullish_themes)}</div>
                    <div class="p-2 bg-red-50 rounded border border-red-200"><b class="text-red-700">📉 利空風險</b>${list(g.bearish_risks)}</div>
                    <div class="p-2 bg-blue-50 rounded border border-blue-200"><b class="text-blue-700">🎯 追蹤重點</b>${list(g.watchlist_focus)}</div></div>`
                : '<p class="text-xs text-gray-500 mt-2">尚無 AI 摘要</p>';
            const top = `<div class="mb-4 p-3 bg-gray-50 border rounded">
                <div class="text-xs text-gray-500">更新：${esc(d.updated_at || '尚未同步')} ｜ AI 狀態：${esc(d.ai_status || '-')}</div>
                <div class="font-bold mt-1">${g ? esc(g.headline || '（無標題）') : '🤖 AI 摘要尚未產生'}</div>${digest}</div>`;

            const sentTag = (s) => {
                const t = String(s || '中性');
                if (/利多|bull|positive/i.test(t)) return `<span class="px-2 py-0.5 rounded text-xs bg-green-100 text-green-700">${esc(t)}</span>`;
                if (/利空|bear|negative/i.test(t)) return `<span class="px-2 py-0.5 rounded text-xs bg-red-100 text-red-700">${esc(t)}</span>`;
                return `<span class="px-2 py-0.5 rounded text-xs bg-gray-100 text-gray-600">${esc(t)}</span>`;
            };
            const items = Array.isArray(d.items) ? d.items : [];
            const rows = items.length ? `<table class="min-w-full text-sm"><thead><tr class="text-gray-500 text-xs">
                <th class="text-left">時間</th><th class="text-left">分類</th><th>情緒</th><th class="text-left">相關標的</th><th class="text-left">摘要</th><th>原文</th></tr></thead><tbody>` +
                items.map(it => {
                    const url = safeHttpUrl(it.url);
                    return `<tr class="border-t align-top"><td class="py-2 whitespace-nowrap text-xs">${esc(it.received_at || '-')}</td>
                        <td class="text-xs">${esc(it.category || '-')}</td><td class="text-center">${sentTag(it.sentiment)}</td>
                        <td class="text-xs">${esc(it.tickers || '-')}</td><td>${esc(it.summary || '')}</td>
                        <td class="text-center text-xs">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:underline">原文 ↗</a>` : '-'}</td></tr>`;
                }).join('') + '</tbody></table>'
                : '<p class="text-gray-500 text-sm p-4">目前尚無情報項目</p>';
            body.innerHTML = top + rows;
        }
