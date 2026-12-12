/* assets/js/macro-charts.js — 第二層：視覺化圖表、ETF 抄底雷達、美債降息引擎、定期定額與宏觀資產配置
 * 純搬移自 index.html 原 inline <script>，無邏輯變更；以一般 <script src> 依序載入（非 ES module）。 */

        // ========== 第二層：視覺化（利率 Stepper／鐵三角 Donut／ETF 乖離熱力條）==========
        const PHASES = ['Phase 1', 'Phase 2', 'Phase 3', 'Phase 4'];
        async function loadMacroVisuals() {
            const [rc, vc, dca] = await Promise.all([
                fetchJSON('data/rate_cycle.json').catch(() => null),
                fetchJSON('data/value_candidates.json').catch(() => null),
                fetchJSON('data/dca_plan.json').catch(() => null),
            ]);
            const stepperEl = document.getElementById('rate-stepper');
            if (stepperEl) {
                const phase = (rc && rc.rate_cycle && rc.rate_cycle.phase) || '';
                let idx = PHASES.findIndex(p => phase.startsWith(p));
                // 🆕 PR#173 review P3-1：中性盤整（idx=-1）時四點全灰無標示 → 標註「未進入利率週期」並用 neutral 樣式提示
                const neutral = idx === -1;
                if (neutral) idx = 0;
                stepperEl.innerHTML =
                    PHASES.map((p, i) => `<div class="step ${!neutral && i === idx ? 'step-active' : (!neutral && i < idx ? 'step-done' : (neutral && i === 0 ? 'step-neutral' : ''))}">
                        <div class="step-dot">${i + 1}</div><div class="step-label">${p}</div></div>${i < 3 ? '<div class="step-line"></div>' : ''}`).join('') +
                    `<p class="text-xs text-gray-600 mt-2 w-full">目前：<b>${esc(phase || '未進入利率週期')}</b>｜策略：${esc((rc && rc.rate_cycle && rc.rate_cycle.action) || '—')}</p>`;
            }

            if (dca && dca.roles && window.Chart) {
                const donut = document.getElementById('dca-donut');
                if (donut) {
                    if (window.dcaDonut) window.dcaDonut.destroy();
                    // 🆕 PR#173 review P3-4：顏色依 role 映射，不再硬編碼陣列順序
                    const ROLE_COLORS = { growth: '#3b82f6', income: '#22c55e', rate_bet: '#f59e0b', reserve: '#94a3b8' };
                    window.dcaDonut = new Chart(donut, {
                        type: 'doughnut',
                        data: { labels: dca.roles.map(r => r.name),
                                datasets: [{ data: dca.roles.map(r => r.final_amount),
                                             backgroundColor: dca.roles.map(r => ROLE_COLORS[r.role] || '#cbd5e1') }] },
                        options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } } } });
                }
            }

            const biasEl = document.getElementById('bias-bars');
            if (biasEl) {
                biasEl.innerHTML = ((vc && vc.etf_monitor) || []).map(b => {
                    const v = b.bias_ma200_pct || 0, c = Math.max(-40, Math.min(40, v));
                    const w = Math.abs(c) / 40 * 50, left = c >= 0 ? 50 : 50 - w;
                    const color = v > 10 ? '#ef4444' : v > 3 ? '#f97316' : v < -3 ? '#22c55e' : '#94a3b8';
                    const tag = v > 10 ? '🔴 過熱' : v > 3 ? '⚠️ 偏高' : v < -3 ? '🟢 超跌' : '⚪ 中性';
                    return `<div class="bias-row"><span>${esc(b.market || '')} ${esc(b.symbol)}</span>
                        <div class="bias-track"><div class="bias-center"></div><div class="bias-bar" style="left:${left}%;width:${w}%;background:${color}"></div></div>
                        <span style="color:${color};font-weight:700">${v > 0 ? '+' : ''}${v}%</span><span>${tag}</span></div>`;
                }).join('') || '<p class="text-gray-500 text-sm">無 ETF 乖離數據</p>';
            }
        }

        // 💰 載入定期定額配置引擎（data/dca_plan.json，DCA Allocator）
        // 兩層式版面：⚡ 今日操作指南（置頂）＋ 📊 背景資產狀態
        async function loadDCA() {
            const el = document.getElementById('dca-card');
            if (!el) return;
            try {
                const d = await (await fetch(BASE + 'data/dca_plan.json?v=' + Date.now())).json();
                const ai = d.action_items || { auto_dca: [], manual: [] };

                // ⚡ 層一：今日操作指南（定期 / 手動 分離）
                const autoHtml = ai.auto_dca.map(a =>
                    `<li>【定期定額】<b>${escapeHTML(a.code)}</b>：${escapeHTML(a.action)}</li>`).join('');
                const manualHtml = ai.manual.length
                    ? ai.manual.map(m => `<li>【手動買進】<b>${escapeHTML(m.code)}</b>：${escapeHTML(m.detail)}</li>`).join('')
                    : '<li>【手動買進】無（本月無需單筆突擊，維持紀律扣款）</li>';

                // 📊 層二：表格（停扣顯示 ⏸、拆單日顯示 —）
                const rows = d.roles.map(r => `<tr>
                    <td class="text-left">${escapeHTML(r.name)}</td>
                    <td>${(r.pct * 100).toFixed(1)}%</td>
                    <td>${r.status === 'paused' ? '<span class="text-gray-500">⏸ 暫停中</span>'
                         : r.status === 'reserve' ? '<span class="text-gray-500">留存活存</span>'
                         : '$' + r.final_amount.toLocaleString()}</td>
                    <td>${r.days && r.days.length ? r.days.map(x => x + '號').join('、') : '—'}</td>
                  </tr>`).join('');

                // 📅 日曆（已過濾停扣標的）
                const calHtml = d.calendar.map(c =>
                    `<li>${c.day}號：${c.items.map(i => `${escapeHTML(i.code)} ($${i.amount.toLocaleString()})`).join(' + ')}</li>`).join('');

                el.innerHTML = `
                  <div class="mb-3 p-3 rounded bg-yellow-50 border border-yellow-300">
                    <p class="font-bold text-yellow-900 mb-1">⚡ 今日操作指南（券商 App）</p>
                    <ul class="text-sm text-yellow-900 list-disc ml-5">${autoHtml}${manualHtml}</ul>
                  </div>
                  <div class="border-t pt-3 mb-3">
                    <p class="text-sm mb-1">📊 週期與模式：<b>${escapeHTML(d.phase)}</b>｜債券：<b>${escapeHTML(d.bond_mode_label)}</b>
                      <span class="ml-2 px-2 py-0.5 rounded text-xs font-bold ${d.signal.triggered ? 'bg-green-600 text-white' : 'bg-gray-300 text-gray-700'}">
                        ${d.signal.triggered ? '🟢 觸發跌深低接' : '⚪ 未觸發'}</span></p>
                    <p class="text-xs text-gray-600">💡 ${escapeHTML(d.signal.plain)}</p>
                  </div>
                  <p class="text-sm font-semibold mb-1">【常態月扣規劃（每月 $${d.monthly_budget.toLocaleString()}）】</p>
                  <table class="w-full text-sm mb-2">
                    <thead><tr class="text-gray-500 text-xs"><th class="text-left">標的角色</th><th>比例</th><th>本月扣款</th><th>扣款日</th></tr></thead>
                    <tbody>${rows}</tbody>
                  </table>
                  <p class="text-xs font-semibold mb-1">📅 本月自動扣款日曆：</p>
                  <ul class="text-xs text-gray-600 list-disc ml-5">${calHtml}</ul>
                  ${d.calendar_note ? `<p class="text-xs text-gray-500 mt-1">（${escapeHTML(d.calendar_note)}）</p>` : ''}`;
            } catch (e) {
                console.warn('DCA 載入失敗:', e);
                el.innerHTML = '<p class="text-red-500 text-sm">DCA 資料載入失敗</p>';
            }
        }

        // 🏦 載入美債降息週期引擎（data/rate_cycle.json，Rate Cycle Engine）
        async function loadRateCycle() {
            const el = document.getElementById('rate-cycle-card');
            if (!el) return;
            try {
                const res = await fetch(BASE + 'data/rate_cycle.json?v=' + Date.now());
                if (!res.ok) throw new Error('No data');
                const d = await res.json();
                const c = d.rate_cycle;
                const etf = d.target_etf;

                // 動態配色
                let borderColor = 'border-gray-300 bg-gray-50';
                let badgeColor = 'bg-gray-200 text-gray-800';
                if (c.action.includes('加碼')) { borderColor = 'border-green-500 bg-green-50'; badgeColor = 'bg-green-600 text-white'; }
                else if (c.action.includes('定期定額')) { borderColor = 'border-yellow-400 bg-yellow-50'; badgeColor = 'bg-yellow-500 text-white'; }
                else if (c.action.includes('停止') || c.action.includes('領息')) { borderColor = 'border-orange-400 bg-orange-50'; badgeColor = 'bg-orange-500 text-white'; }
                else if (c.action.includes('減碼') || c.action.includes('暫停')) { borderColor = 'border-red-500 bg-red-50'; badgeColor = 'bg-red-600 text-white'; }

                el.className = `p-5 rounded-lg border-2 ${borderColor}`;

                const reasonsHtml = c.reasons.map(r => `<li class="mb-1">• ${escapeHTML(r)}</li>`).join('');

                el.innerHTML = `
                    <div class="flex flex-col md:flex-row md:justify-between md:items-start gap-4 mb-4">
                        <div>
                            <h3 class="text-xl font-black text-gray-800">${escapeHTML(c.phase)}</h3>
                            <p class="text-sm text-gray-600 mt-1">目標標的：${escapeHTML(etf.name)} (${escapeHTML(etf.code)})</p>
                        </div>
                        <div class="text-right">
                            <span class="inline-block px-3 py-1 rounded-full text-sm font-bold ${badgeColor} mb-2">操作建議</span>
                            <p class="text-lg font-bold text-gray-900">${escapeHTML(c.action)}</p>
                        </div>
                    </div>

                    <div class="bg-white/60 p-3 rounded border border-gray-200 mb-4">
                        <p class="text-sm font-semibold text-gray-700 mb-2">📊 宏觀判斷依據：</p>
                        <ul class="text-sm text-gray-600 list-none ml-1">${reasonsHtml}</ul>
                    </div>

                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-center border-t pt-3">
                        <div class="p-2 bg-white rounded border">
                            <p class="text-xs text-gray-500">10Y 殖利率</p>
                            <p class="text-lg font-bold ${d.macro_data.TNX_10Y?.trend === 'down' ? 'text-green-600' : 'text-red-600'}">
                                ${d.macro_data.TNX_10Y?.current || '-'}%
                            </p>
                        </div>
                        <div class="p-2 bg-white rounded border">
                            <p class="text-xs text-gray-500">TLT (長債)</p>
                            <p class="text-lg font-bold">$${d.macro_data.TLT?.price || '-'}</p>
                        </div>
                        <div class="p-2 bg-white rounded border">
                            <p class="text-xs text-gray-500">VIX 恐慌指數</p>
                            <p class="text-lg font-bold">${d.macro_data.VIX?.current || '-'}</p>
                        </div>
                        <div class="p-2 bg-white rounded border">
                            <p class="text-xs text-gray-500">00697B 乖離</p>
                            <p class="text-lg font-bold ${etf.bias_ma200_pct < 0 ? 'text-green-600' : 'text-red-600'}">
                                ${etf.bias_ma200_pct || '-'}%
                            </p>
                        </div>
                    </div>
                `;
            } catch (e) {
                console.warn('Rate Cycle 載入失敗:', e);
                el.innerHTML = '<p class="text-red-500 text-sm text-center py-4">利率數據載入失敗 (可能為 API 限制)</p>';
            }
        }

        // 💎 載入跨市場 ETF 監控與美股價值淘金（data/value_candidates.json）
        async function loadValueScreener() {
            const etfGrid = document.getElementById('etf-monitor-grid');
            const tableEl = document.getElementById('value-table');
            if (!etfGrid || !tableEl) return;

            try {
                const res = await fetch(BASE + 'data/value_candidates.json?v=' + Date.now());
                if (!res.ok) throw new Error(res.status);
                const d = await res.json();

                // 🆕 P2 資料品質監控（#166 Review）：若基本面缺失率超過 30%，顯示誠實警告
                // （避免 Yahoo /info 大規模限流時，前端空清單被誤判為「市場無好股票」）
                let dataQualityBanner = '';
                const missingCount = d.missing_fundamentals_count ?? 0;
                const totalScanned = d.total_scanned ?? 0;
                const missingRate = totalScanned > 0 ? (missingCount / totalScanned) : 0;
                if (totalScanned > 0 && missingRate > 0.3) {
                    dataQualityBanner = '<div class="mb-3 p-3 bg-yellow-50 border-l-4 border-yellow-400 text-sm text-yellow-800">' +
                        '⚠️ <b>資料品質警告</b>：今日 Yahoo 基本面資料抓取受限 (缺失 ' + missingCount + '/' + totalScanned + ' 檔)。' +
                        '個股清單可能不完整，建議明日再觀察或手動確認。</div>';
                }

                // 1. 渲染多檔 ETF 卡片矩陣 (美股 + 台股)
                if (d.etf_monitor && d.etf_monitor.length > 0) {
                    etfGrid.innerHTML = d.etf_monitor.map(v => {
                        let cardStyle = 'border-gray-200 bg-gray-50';
                        let badgeStyle = 'bg-gray-200 text-gray-700';

                        // 動態配色：甜蜜點(綠) / 合理(黃) / 超買(紅) / 觀望(灰)
                        if (v.strategy === '大筆加碼') {
                            cardStyle = 'border-green-500 bg-green-50 ring-1 ring-green-500';
                            badgeStyle = 'bg-green-600 text-white font-bold';
                        } else if (v.strategy === '分批佈局') {
                            cardStyle = 'border-yellow-400 bg-yellow-50';
                            badgeStyle = 'bg-yellow-500 text-white';
                        } else if (v.strategy.includes('減碼') || v.strategy.includes('超買')) {
                            cardStyle = 'border-red-400 bg-red-50';
                            badgeStyle = 'bg-red-500 text-white font-bold';
                        }

                        const pricePrefix = v.market === '🇹🇼' ? '' : '$';
                        return `
                            <div class="p-4 rounded-lg border ${cardStyle} flex flex-col justify-between">
                                <div>
                                    <div class="flex justify-between items-start mb-1">
                                        <span class="font-black text-lg text-gray-800">${v.market} ${escapeHTML(String(v.symbol))}</span>
                                        <span class="text-xs px-2 py-0.5 rounded ${badgeStyle}">${escapeHTML(v.strategy)}</span>
                                    </div>
                                    <div class="text-xs text-gray-500 mb-2">${escapeHTML(v.name)}</div>
                                    <div class="text-xl font-bold text-gray-900 mb-2">${pricePrefix}${v.price}</div>
                                </div>
                                <div class="text-xs space-y-1 border-t pt-2 border-gray-200/60">
                                    <div class="flex justify-between">
                                        <span class="text-gray-500">年線 (MA200):</span>
                                        <span class="font-medium">${pricePrefix}${v.ma200}</span>
                                    </div>
                                    <div class="flex justify-between">
                                        <span class="text-gray-500">年線乖離:</span>
                                        <span class="font-bold ${v.bias_ma200_pct < 0 ? 'text-green-600' : (v.bias_ma200_pct > 10 ? 'text-red-600' : 'text-gray-700')}">
                                            ${v.bias_ma200_pct > 0 ? '+' : ''}${v.bias_ma200_pct}%
                                        </span>
                                    </div>
                                    <div class="flex justify-between">
                                        <span class="text-gray-500">RSI (14):</span>
                                        <span class="font-bold ${v.rsi14 < 35 ? 'text-green-600' : (v.rsi14 > 70 ? 'text-red-600' : 'text-gray-700')}">${v.rsi14}</span>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('');
                } else {
                    etfGrid.innerHTML = '<p class="text-gray-500 text-sm col-span-full text-center py-4">目前無 ETF 監控數據。</p>';
                }

                // 2. 渲染個股淘金表格
                if (!d.candidates || d.candidates.length === 0) {
                    tableEl.innerHTML = dataQualityBanner + '<p class="text-gray-500 text-center py-4">目前無完全符合條件的低估值個股。</p>';
                    return;
                }

                let html = dataQualityBanner + '<table class="min-w-full divide-y divide-gray-200 text-sm"><thead><tr class="bg-gray-50">' +
                    '<th class="px-4 py-2 text-left text-xs font-semibold text-gray-600">股票</th>' +
                    '<th class="px-4 py-2 text-left text-xs font-semibold text-gray-600">狀態</th>' +
                    '<th class="px-4 py-2 text-left text-xs font-semibold text-gray-600">預估 P/E</th>' +
                    '<th class="px-4 py-2 text-left text-xs font-semibold text-gray-600">PEG</th>' +
                    '<th class="px-4 py-2 text-left text-xs font-semibold text-gray-600">ROE</th>' +
                    '<th class="px-4 py-2 text-left text-xs font-semibold text-gray-600">現價 / MA200</th>' +
                    '<th class="px-4 py-2 text-left text-xs font-semibold text-gray-600">連結</th></tr></thead><tbody class="divide-y divide-gray-100">';

                d.candidates.forEach(c => {
                    html += `<tr class="hover:bg-gray-50">
                        <td class="px-4 py-2"><b>${escapeHTML(c.symbol)}</b> <span class="text-xs text-gray-400">(${escapeHTML(c.sector)})</span></td>
                        <td class="px-4 py-2"><span class="px-2 py-0.5 rounded text-xs ${c.status.includes('🟢') ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}">${escapeHTML(c.status)}</span></td>
                        <td class="px-4 py-2 font-medium">${c.forward_pe ?? '-'}</td>
                        <td class="px-4 py-2 font-medium ${c.peg && c.peg < 1 ? 'text-green-600 font-bold' : ''}">${c.peg ?? '-'}</td>
                        <td class="px-4 py-2">${c.roe_pct ?? '-'}%</td>
                        <td class="px-4 py-2">$${c.price} <span class="text-xs text-gray-400">/ ${c.ma200}</span></td>
                        <td class="px-4 py-2 text-xs">
                            <a href="https://finviz.com/quote.ashx?t=${encodeURIComponent(c.symbol)}" target="_blank" rel="noopener" class="text-blue-600 hover:underline">Finviz</a>
                        </td>
                    </tr>`;
                });
                html += '</tbody></table>';
                tableEl.innerHTML = html;

            } catch (e) {
                console.warn('Value Screener 載入失敗:', e);
                // 🆕（#166）顯示具體錯誤訊息，方便排查是 404 還是 JSON 解析錯誤
                const errMsg = e.message ? e.message : '未知錯誤';
                etfGrid.innerHTML = `<p class="text-red-500 text-center py-4">跨市場數據載入失敗 (${errMsg})。<br>請確認 Workflow 是否成功產出 value_candidates.json 並 commit。</p>`;
                if (tableEl) tableEl.innerHTML = '';
            }
        }

        // 🌍 載入宏觀資產配置（Issue #136：data/macro_allocation.json）
        //    呈現：體制指示燈、SAA vs TAA 權重對比長條圖、再平衡行動清單、AI 策略師解讀
        async function loadMacro() {
            const el = document.getElementById('macro-box');
            try {
                const res = await fetch(BASE + 'data/macro_allocation.json?v=' + Date.now());
                if (!res.ok) throw new Error(res.status);
                const m = await res.json();
                const syms = Object.keys(m.taa_weights || {});
                if (syms.length === 0) throw new Error('empty');

                // 1) 體制指示燈＋輸入值
                let html = `<div class="flex flex-wrap items-center gap-3">` +
                    `<span class="text-lg font-bold">${escapeHTML(m.regime_light || '⚪')} ${escapeHTML(m.regime || '-')}</span>` +
                    `<span class="text-xs text-gray-500">今日原始訊號：${escapeHTML(m.raw_regime || '-')}（新体制須連續 ${m.confirm_days_required || 3} 天才切換，防 Whipsaw）</span>` +
                    `<span class="text-xs text-gray-600 ml-auto">VIX ${m.inputs?.vix ?? '-'}｜SPY vs MA200 ${m.inputs?.spy_trend ?? '-'}%</span></div>`;

                // 2) SAA vs TAA 權重對比長條圖（純 CSS，不依賴 Chart.js CDN）
                html += '<div class="space-y-1.5">';
                syms.sort((a, b) => (m.taa_weights[b] || 0) - (m.taa_weights[a] || 0)).forEach(s => {
                    const saa = (m.saa_weights[s] || 0) * 100;
                    const taa = (m.taa_weights[s] || 0) * 100;
                    const delta = taa - saa;
                    const dColor = delta > 1 ? 'text-green-700' : delta < -1 ? 'text-red-600' : 'text-gray-500';
                    const dTxt = delta > 1 ? `▲+${delta.toFixed(1)}%` : delta < -1 ? `▼${delta.toFixed(1)}%` : `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%`;
                    html += `<div class="flex items-center gap-2 text-xs">` +
                        `<span class="w-10 font-mono font-bold">${escapeHTML(s)}</span>` +
                        `<span class="w-20 text-gray-500 truncate">${escapeHTML((m.names || {})[s] || '')}</span>` +
                        `<div class="flex-1 bg-gray-100 rounded h-4 relative overflow-hidden">` +
                        `<div class="absolute inset-y-0 left-0 bg-blue-200 opacity-60" style="width:${saa}%"></div>` +
                        `<div class="absolute inset-y-0 left-0 bg-blue-600 rounded" style="width:${taa}%"></div></div>` +
                        `<span class="w-14 text-right font-mono">${taa.toFixed(1)}%</span>` +
                        `<span class="w-16 text-right font-mono ${dColor}">${dTxt}</span></div>`;
                });
                html += `<div class="text-[10px] text-gray-400 pt-1">淺色＝戰略基礎權重 SAA｜深色＝系統建議戰術權重 TAA</div></div>`;

                // 3) 再平衡行動清單
                const acts = m.actions || [];
                if (acts.length === 0) {
                    html += '<p class="text-gray-500 text-xs">✅ 目前持倉於 5% 容忍區間內：無需再平衡（零摩擦成本）。</p>';
                } else {
                    html += '<div class="space-y-1">' + acts.map(a => {
                        const icon = a.action === '買入' ? '🟢' : a.action === '賣出' ? '🔴' : '⚪';
                        return `<div class="text-xs border-l-2 ${a.action === '買入' ? 'border-green-500' : a.action === '賣出' ? 'border-red-500' : 'border-gray-300'} pl-2 py-0.5">` +
                            `<b>${icon} ${escapeHTML(a.action)} ${escapeHTML(a.symbol)}</b>：$${Number(a.amount).toLocaleString()} → 目標權重 ${escapeHTML(a.target_weight || '-')}` +
                            (a.tax_note ? `<div class="text-gray-500 pl-4">${escapeHTML(a.tax_note)}</div>` : '') + '</div>';
                    }).join('') + '</div>';
                }

                // 4) AI 策略師解讀（Groq；僅解讀確定性數字，不參與計算）
                if (m.ai_rationale) {
                    html += `<div class="bg-purple-50 border border-purple-200 rounded p-2 text-xs"><b>🤖 AI 策略師解讀：</b>${escapeHTML(m.ai_rationale)}</div>`;
                }
                html += `<div class="text-[10px] text-gray-400">${escapeHTML(m.disclaimer || '')}｜更新：${escapeHTML((m.updated_at || '').slice(0, 16).replace('T', ' ') || '-')}</div>`;
                el.innerHTML = html;
            } catch (e) {
                el.innerHTML = '<p class="text-gray-500">尚無宏觀配置資料（每日 workflow 產出 macro_allocation.json 後自動顯示）。</p>';
            }
        }
