/* assets/js/engines.js — 特價獵人引擎、FSM+BT 量化決策引擎與各觀察池（股票池篡選、Alpha、加密、突破、美股動能）
 * 純搬移自 index.html 原 inline <script>，無邏輯變更；以一般 <script src> 依序載入（非 ES module）。 */

        // 🟡 P2 修正：新增載入 Screener 候選股表格的函數
        async function loadScreener() {
            try {
                const res = await fetch(BASE + 'data/screener_candidates.json?v=' + Date.now());
                if (!res.ok) throw new Error('No data');
                const data = await res.json();

                // 🔴 修正（#90）：抓取失敗要誠實顯示紅字，不要偽裝成「市場太弱」
                if (data.error) {
                    document.getElementById('screener-table').innerHTML =
                        `<p class="text-red-500 text-center py-4">❌ 海選數據抓取失敗：${escapeHTML(data.error)}（請查 Actions log）</p>`;
                    return;
                }

                if (!data.candidates || data.candidates.length === 0) {
                    document.getElementById('screener-table').innerHTML = '<p class="text-gray-500 text-center py-4">本週無符合條件的候選股。</p>';
                    return;
                }

                let html = '<table class="min-w-full divide-y divide-gray-200"><thead><tr>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">代號</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">名稱</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">營收 YoY%</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">投信連買</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">現價 / MA20</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">外部工具</th></tr></thead><tbody>';

                data.candidates.forEach(c => {
                    const revenueClass = c.revenue_yoy >= 15 ? 'text-green-600 font-bold' : 'text-gray-600';
                    html += `<tr class="hover:bg-gray-50">
                        <td class="px-4 py-3 text-sm font-bold">${escapeHTML(c.code)}</td>
                        <td class="px-4 py-3 text-sm">${escapeHTML(c.name)}</td>
                        <td class="px-4 py-3 text-sm ${revenueClass}">${c.revenue_yoy}%</td>
                        <td class="px-4 py-3 text-sm">${c.inst_buy_days} 天</td>
                        <td class="px-4 py-3 text-sm">${c.current_price} / ${c.ma20}</td>
                        <td class="px-4 py-3 text-sm">
                            <a href="https://www.tradingview.com/chart/?symbol=TWSE:${c.code}" target="_blank" class="text-blue-600 hover:underline mr-2">📈 TV</a>
                            <a href="https://goodinfo.tw/tw/StockDetail.jsp?STOCK_ID=${c.code}" target="_blank" class="text-green-600 hover:underline mr-2">💰 籌碼</a>
                            <a href="https://www.perplexity.ai/search?q=${encodeURIComponent(c.name + ' ' + c.code + ' 財報 目標價')}" target="_blank" class="text-purple-600 hover:underline">🤖 DD</a>
                        </td>
                    </tr>`;
                });
                html += '</tbody></table>';
                document.getElementById('screener-table').innerHTML = html;
            } catch (e) {
                console.warn('Screener 資料載入失敗:', e);
                document.getElementById('screener-table').innerHTML = '<p class="text-gray-500 text-center py-4">暫無篩選結果或尚未執行海選</p>';
            }
        }

        // 🪙 新增載入加密貨幣候選股表格的函數
        async function loadCrypto() {
            try {
                const res = await fetch(BASE + 'data/crypto_candidates.json?v=' + Date.now());
                if (!res.ok) throw new Error('No crypto data');
                const data = await res.json();
                
                // P0-2 修正：如果沒有候選，顯示市場層級情境
                if (!data.candidates || data.candidates.length === 0) {
                    const ms = data.market_scenario;
                    let msg;
                    if (ms) {
                        // 有 market_scenario 時顯示完整策略
                        msg = `市場情境：<span class="font-bold">${escapeHTML(ms.scenario)}</span> — ${escapeHTML(ms.recommendation)}；${escapeHTML(ms.take_profit || '不適用')}`;
                    } else if (data.fear_greed_index?.value > 75) {
                        msg = `本週加密貨幣市場極度貪婪（FNG=${data.fear_greed_index.value}），建議觀望。`;
                    } else {
                        msg = '暫無符合條件的加密貨幣候選。';
                    }
                    document.getElementById('crypto-table').innerHTML = `<p class="text-gray-500 text-center py-4">${msg}</p>`;
                    return;
                }

                let html = '<table class="min-w-full divide-y divide-gray-200"><thead><tr>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">幣種</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">價格</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">7 日漲跌</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">RSI</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">情境標籤</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">建議</th>';
                html += '<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">外部工具</th></tr></thead><tbody>';

                data.candidates.forEach(c => {
                    const changeClass = c.change_7d >= 0 ? 'text-green-600' : 'text-red-600';
                    // P1-1 修正：前端統一使用 renderScenarioBadge 產生樣式標籤
                    const badgeHtml = renderScenarioBadge(c.scenario);
                    html += `<tr class="hover:bg-gray-50">
                        <td class="px-4 py-3 text-sm font-bold">${escapeHTML(c.symbol)}</td>
                        <td class="px-4 py-3 text-sm">$${c.price.toFixed(2)}</td>
                        <td class="px-4 py-3 text-sm ${changeClass}">${c.change_7d >= 0 ? '+' : ''}${c.change_7d.toFixed(2)}%</td>
                        <td class="px-4 py-3 text-sm">${c.rsi}</td>
                        <td class="px-4 py-3 text-sm">${badgeHtml}</td>
                        <td class="px-4 py-3 text-sm">${escapeHTML(c.recommendation || '-')}</td>
                        <td class="px-4 py-3 text-sm">
                            <a href="https://www.coingecko.com/en/coins/${c.coin_id}" target="_blank" class="text-blue-600 hover:underline">CoinGecko</a>
                        </td>
                    </tr>`;
                });
                html += '</tbody></table>';
                document.getElementById('crypto-table').innerHTML = html;
            } catch (e) {
                console.warn('Crypto 資料載入失敗:', e);
                document.getElementById('crypto-table').innerHTML = '<p class="text-gray-500 text-center py-4">暫無加密貨幣數據</p>';
            }
        }

        // 🟢 P1-1 修正：統一情境標籤樣式映射（避免前後端邏輯漂移）
        function renderScenarioBadge(scenario) {
            const styles = {
                '黃金買點': 'bg-green-100 text-green-800',
                '右側確認': 'bg-blue-100 text-blue-800',
                '反彈陷阱': 'bg-yellow-100 text-yellow-800',
                '極度危險': 'bg-red-100 text-red-800',
                '動量突破': 'bg-indigo-100 text-indigo-800',
                '資料不足': 'bg-gray-100 text-gray-500',
            };
            const cls = styles[scenario] || 'bg-gray-100 text-gray-800';
            const emoji = {
                '黃金買點': '🟢',
                '右側確認': '🔵',
                '反彈陷阱': '⚠️',
                '極度危險': '🔴',
                '動量突破': '🚀',
            };
            const emojiChar = emoji[scenario] || '⚪';
            return `<span class="px-2 py-1 ${cls} rounded text-xs font-bold">${emojiChar} ${escapeHTML(scenario || '中性')}</span>`;
        }

        // 🎯 FSM+BT 量化決策引擎（data/decisions.json，Decision Engine）
        // 三層治理輸出：非 HOLD 的執行指令優先顯示，HOLD 觀望標的收入 details
        async function loadDecisions() {
            const el = document.getElementById('decisions-card');
            if (!el) return;
            try {
                const d = await (await fetch(BASE + 'data/decisions.json?v=' + Date.now())).json();
                if (!d.decisions || d.decisions.length === 0) {
                    el.innerHTML = '<p class="text-gray-500 text-sm">無決策數據</p>';
                    return;
                }

                // 優先顯示非 HOLD 的決策
                const active = d.decisions.filter(x => x.action !== 'HOLD');
                const hold = d.decisions.filter(x => x.action === 'HOLD');

                // 🛡️ 環境態勢列（FSM 宏觀層：大盤/帳戶狀態、熊市連日計數、回撤）
                let html_env = '';
                if (d.environment) {
                    const env = d.environment;
                    html_env = `<div class="flex flex-wrap gap-2 mb-3 text-xs">
                        <span class="px-2 py-1 rounded bg-purple-100 text-purple-800 font-bold">🌍 ${escapeHTML(env.market_state_label || env.market_state)}</span>
                        <span class="px-2 py-1 rounded bg-indigo-100 text-indigo-800 font-bold">🛡️ ${escapeHTML(env.portfolio_state_label || env.portfolio_state)}</span>
                        <span class="px-2 py-1 rounded bg-gray-100 text-gray-700">回撤 ${escapeHTML(String(env.drawdown_pct != null ? env.drawdown_pct + '%' : '?'))}</span>
                        ${env.locked_until ? `<span class="px-2 py-1 rounded bg-red-100 text-red-700 font-bold">🔒 熔斷鎖至 ${escapeHTML(env.locked_until)}</span>` : ''}
                        ${(env.reasons && env.reasons.length) ? `<span class="px-2 py-1 rounded bg-yellow-100 text-yellow-800">${escapeHTML(env.reasons.join('；'))}</span>` : ''}
                    </div>`;
                }

                // ⚠️ Tailwind CDN 局限：動態拼接 class 不會生成樣式，此處以字面白名單映射靜態完整類名
                const palette = {
                    red:   { border: 'border-red-300',   bg: 'bg-red-50',   badge: 'bg-red-600' },
                    green: { border: 'border-green-300', bg: 'bg-green-50', badge: 'bg-green-600' },
                    blue:  { border: 'border-blue-300',  bg: 'bg-blue-50',  badge: 'bg-blue-600' },
                };
                const colorOf = a => a === 'STOP_LOSS' ? palette.red : a === 'TAKE_PROFIT' ? palette.green : palette.blue;

                // 🛡️ Review 建議4：reasons 分層渲染——只顯關鍵理由（最多 2 條），
                // 過程性攔截理由收進 details，避免 50 檔股票的理由陣列淹沒重點
                function renderReasons(dec) {
                    const critical = (dec.reasons_critical && dec.reasons_critical.length)
                        ? dec.reasons_critical
                        : (dec.reasons || []).slice(0, 2);
                    const process = (dec.reasons_process || [])
                        .concat((dec.reasons || []).slice(critical.length));
                    let out = `<p class="text-xs text-gray-500 mt-1">理由: ${critical.map(escapeHTML).join('; ')}</p>`;
                    if (process.length > 0) {
                        out += `<details class="mt-1"><summary class="text-xs text-gray-400 cursor-pointer">其餘 ${process.length} 條過程記錄（點擊展開）</summary>` +
                               process.map(r => `<p class="text-xs text-gray-400">· ${escapeHTML(r)}</p>`).join('') +
                               '</details>';
                    }
                    return out;
                }

                let html = '<div class="space-y-2">' + html_env;

                if (active.length > 0) {
                    html += '<p class="text-sm font-bold text-purple-800 mb-2">⚡ 今日執行指令：</p>';
                    active.forEach(dec => {
                        const c = colorOf(dec.action);
                        html += `<div class="p-3 rounded-lg border-2 ${c.border} ${c.bg}">
                            <div class="flex justify-between items-start mb-1">
                                <span class="font-bold text-lg">${escapeHTML(dec.symbol)}</span>
                                <span class="text-xs px-2 py-1 rounded ${c.badge} text-white font-bold">${escapeHTML(dec.action)}</span>
                            </div>
                            <p class="text-sm">${escapeHTML(dec.decision_text)}</p>
                            <p class="text-xs text-gray-600 mt-1">大盤: ${escapeHTML(dec.market_state)} ｜ 帳戶: ${escapeHTML(dec.portfolio_state)}</p>
                            ${renderReasons(dec)}</div>`;
                    });
                }

                if (hold.length > 0) {
                    html += `<details class="mt-3"><summary class="text-sm text-gray-600 cursor-pointer">📋 其餘 ${hold.length} 檔觀望標的（點擊展開）</summary>`;
                    html += '<div class="mt-2 space-y-1">';
                    hold.forEach(dec => {
                        html += `<p class="text-xs text-gray-500">• ${escapeHTML(dec.symbol)}: ${escapeHTML(dec.decision_text)}</p>`;
                    });
                    html += '</div></details>';
                }

                html += '</div>';
                if (d.updated_at) {
                    html += `<p class="text-[10px] text-gray-400 mt-2">引擎更新：${escapeHTML(d.updated_at)} ｜ 配置 v${escapeHTML((d.config && d.config.version) || '?')}</p>`;
                }
                el.innerHTML = html;
            } catch (e) {
                el.innerHTML = '<p class="text-red-500 text-sm">決策引擎載入失敗</p>';
            }
        }

        // 🎯 特價獵人引擎（data/discount_hunter.json，Discount Hunter）
        // 小特價 -3%／大特價 -6%~-8% 區間監控＋二八分批法資金配置與限價單建議
        async function loadDiscountHunter() {
            const el = document.getElementById('discount-hunter-card');
            if (!el) return;
            try {
                const d = await (await fetch(BASE + 'data/discount_hunter.json?v=' + Date.now())).json();
                if (!d.targets || d.targets.length === 0) {
                    el.innerHTML = '<p class="text-gray-500 text-sm">無特價獵人數據</p>';
                    return;
                }

                let html = '<div class="space-y-3">';
                d.targets.forEach(t => {
                    // 🔧 修正：匹配後端實際輸出的扁平結構
                    const status = t.status || '⏳ 尚未特價';
                    const action = t.action || '繼續定期定額或維持觀望';
                    const smallZone = t.small_zone || [];
                    const bigZone = t.big_zone || [];
                    const firstBatch = t.first_batch_budget || 0;
                    const huntReserve = t.hunt_reserve_budget || 0;
                    const changePct = t.change_pct || 0;

                    // 計算距離特價的百分比
                    const currentPrice = t.current_price || 0;
                    const smallZoneTop = smallZone[1] || 0;
                    const distancePct = currentPrice > smallZoneTop 
                        ? ((currentPrice - smallZoneTop) / currentPrice * 100).toFixed(1)
                        : 0;

                    let bgColor = 'bg-gray-50 border-gray-200';
                    if (status.includes('🟢') || status.includes('已達大特價')) bgColor = 'bg-green-50 border-green-400';
                    else if (status.includes('🟡') || status.includes('已達小特價')) bgColor = 'bg-yellow-50 border-yellow-400';
                    else if (status.includes('⚠️') || status.includes('接近特價')) bgColor = 'bg-orange-50 border-orange-300';

                    html += `<div class="p-3 rounded-lg border-2 ${bgColor}">
                        <div class="flex justify-between items-start mb-2">
                            <div>
                                <span class="font-bold text-lg">${escapeHTML(t.symbol || '')}</span>
                                <span class="text-sm text-gray-600 ml-2">${escapeHTML(t.name || '')}</span>
                            </div>
                            <div class="text-right">
                                <span class="text-xl font-bold">$${currentPrice}</span>
                                <span class="text-xs ${changePct >= 0 ? 'text-red-500' : 'text-green-500'} ml-2">
                                    ${changePct >= 0 ? '+' : ''}${changePct}%
                                </span>
                            </div>
                        </div>
                        
                        <div class="grid grid-cols-2 gap-2 text-xs mb-2">
                            <div>
                                <span class="text-gray-500">小特價 (~3%):</span> 
                                <b class="text-gray-700">$${smallZone[0] ?? '-'}~${smallZone[1] ?? '-'}</b>
                            </div>
                            <div>
                                <span class="text-gray-500">大特價 (~6-8%):</span> 
                                <b class="text-gray-700">$${bigZone[0] ?? '-'}~${bigZone[1] ?? '-'}</b>
                            </div>
                        </div>
                        
                        <div class="flex justify-between items-center border-t pt-2">
                            <div>
                                <span class="text-sm font-bold">${escapeHTML(status)}</span>
                                ${distancePct > 0 ? `<span class="text-xs text-gray-500 ml-2">(距離特價 ${distancePct}%)</span>` : ''}
                            </div>
                            <span class="text-xs text-blue-700">${escapeHTML(action)}</span>
                        </div>
                        
                        <div class="mt-2 text-xs text-gray-600">
                             資金配置：先進場 $${firstBatch.toLocaleString()} (25%) ｜ 狩獵金 $${huntReserve.toLocaleString()} (75%)
                        </div>
                    </div>`;
                });
                html += '</div>';
                
                html += `<p class="text-xs text-gray-500 mt-3 italic">${escapeHTML(d.strategy_note || '二八分批法：25% 底倉參與，75% 留作特價狩獵金')}</p>`;
                
                const updateTime = d.updated_at
                    ? new Date(d.updated_at).toLocaleString('zh-TW', {
                        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
                    })
                    : '-';
                html += `<p class="text-xs text-gray-400 mt-1">最後更新：${updateTime}</p>`;
                
                el.innerHTML = html;
            } catch (e) {
                console.error('特價獵人載入失敗:', e);
                el.innerHTML = '<p class="text-red-500 text-sm">特價獵人載入失敗</p>';
            }
        }

        // ⚡ 載入明日突破觀察表格
        async function loadSetup() {
            const el = document.getElementById('setup-table');
            try {
                const res = await fetch(BASE + 'data/setup_watchlist.json?v=' + Date.now());
                if (!res.ok) throw new Error(res.status);
                const data = await res.json();
                if (!data.setups || data.setups.length === 0) {
                    el.innerHTML = '<p class="text-gray-500 text-center py-4">今日無接近突破的 Setup。</p>';
                    return;
                }
                let html = '<table class="min-w-full divide-y divide-gray-200"><thead><tr>' +
                    '<th class="px-4 py-2 text-left text-xs">股票</th><th class="px-4 py-2 text-left text-xs">收盤</th>' +
                    '<th class="px-4 py-2 text-left text-xs">突破價</th><th class="px-4 py-2 text-left text-xs">距離</th>' +
                    '<th class="px-4 py-2 text-left text-xs">量比</th><th class="px-4 py-2 text-left text-xs">技術分</th>' +
                    '<th class="px-4 py-2 text-left text-xs">觸發規則</th></tr></thead><tbody>';
                data.setups.forEach(s => {
                    html += `<tr class="hover:bg-gray-50">
                        <td class="px-4 py-3 text-sm font-bold">${escapeHTML(s.code)} ${escapeHTML(s.name)}</td>
                        <td class="px-4 py-3 text-sm">${s.close}</td>
                        <td class="px-4 py-3 text-sm font-bold text-blue-700">${s.breakout_price}</td>
                        <td class="px-4 py-3 text-sm">${s.distance_to_break_pct}%</td>
                        <td class="px-4 py-3 text-sm">${s.volume_ratio}x</td>
                        <td class="px-4 py-3 text-sm">${s.tech_score}</td>
                        <td class="px-4 py-3 text-xs text-gray-600">${escapeHTML(s.trigger_note)}</td>
                    </tr>`;
                });
                el.innerHTML = html + '</tbody></table>';
            } catch (e) {
                el.innerHTML = '<p class="text-gray-500 text-center py-4">暫無 Setup 數據</p>';
            }
        }

        // 🇺🇸 載入美股動能觀察表格（data/us_candidates.json）
        async function loadUS() {
            const el = document.getElementById('us-table');
            try {
                const res = await fetch(BASE + 'data/us_candidates.json?v=' + Date.now());
                if (!res.ok) throw new Error(res.status);
                const d = await res.json();
                // 🔴 修正（#129）：顯示 VIX 數值與資料來源；四來源全失敗時紅字警告（不再出現「VIX 缺失卻推薦 AAPL」）
                let html = `<p class="mb-2 text-sm">VIX：<b>${d.vix ?? '缺失'}</b>` +
                    (d.vix_source ? `（來源 ${escapeHTML(d.vix_source)}）` : '') +
                    `｜市場象限：${escapeHTML(d.market_scenario?.scenario || '-')}</p>`;
                if (d.market_scenario?.scenario === '資料不足') {
                    html += '<p class="text-red-500 text-sm mb-2">⚠️ VIX 四來源全失敗：本日不產出美股買入訊號</p>';
                }
                const cands = d.candidates || [];
                if (!cands.length) {
                    el.innerHTML = html + '<p class="text-gray-500 text-center py-4">今日無可行動的美股情境。</p>';
                    return;
                }
                html += '<table class="min-w-full divide-y divide-gray-200"><thead><tr>' +
                    '<th class="px-4 py-2 text-left text-xs">股票</th><th class="px-4 py-2 text-left text-xs">價格</th>' +
                    '<th class="px-4 py-2 text-left text-xs">距52週高</th><th class="px-4 py-2 text-left text-xs">RSI</th>' +
                    '<th class="px-4 py-2 text-left text-xs">情境</th><th class="px-4 py-2 text-left text-xs">財報</th>' +
                    '<th class="px-4 py-2 text-left text-xs">建議/停損</th></tr></thead><tbody>';
                cands.forEach(c => {
                    const earn = c.days_to_earnings == null ? '-' :
                        (c.earnings_guard ? `⚠️ ${c.days_to_earnings} 天後` : `${c.days_to_earnings} 天後`);
                    html += `<tr class="hover:bg-gray-50">
                        <td class="px-4 py-3 text-sm font-bold">${escapeHTML(c.symbol)}</td>
                        <td class="px-4 py-3 text-sm">$${c.price}</td>
                        <td class="px-4 py-3 text-sm">${c.dist_to_52w_high_pct}%</td>
                        <td class="px-4 py-3 text-sm">${c.rsi}</td>
                        <td class="px-4 py-3 text-sm">${renderScenarioBadge(c.scenario)}</td>
                        <td class="px-4 py-3 text-sm">${earn}</td>
                        <td class="px-4 py-3 text-xs text-gray-600">${escapeHTML(c.recommendation)}；${escapeHTML(c.stop_loss)}</td>
                    </tr>`;
                });
                el.innerHTML = html + '</tbody></table>';
            } catch (e) {
                el.innerHTML = '<p class="text-gray-500 text-center py-4">暫無美股數據（請先執行 Daily US Momentum）</p>';
            }
        }
