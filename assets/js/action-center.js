/* assets/js/action-center.js — 第一層：行動指揮中心、盤前速覽、進場觸發／持倉策略／準備度鑑像邏輯、行動看板、族群曝露、決策報告複製
 * 純搬移自 index.html 原 inline <script>，無邏輯變更；以一般 <script src> 依序載入（非 ES module）。 */

        // 📋 盤前速覽：計算今日買賣清單（#162）
        // 串聯三大機制：trading_plan（後端運算）、signal_tag（風控紀律）、localStorage（前端隱私持有成本）
        function renderTodayActionList(stocks) {
            const container = document.getElementById('action-list-content');
            if (!container || !stocks || stocks.length === 0) return;

            // 🎨 UI 細節：數值缺失時 fmtNum() 回傳 '-'，避免畫面出現 '$-'
            const fmtPrice = (v) => (v === '-' || v == null || v === '' ? '-' : '$' + v);

            const buys = [];
            const sells = [];

            stocks.forEach(s => {
                const tp = s.trading_plan;
                const price = Number(s.current_price || 0);

                // 1. 抓買進：現價落入買點區間，且未被風控降級
                // 🆕 風控邏輯閉環（PR #159 訊號衝突降級鐵律）：
                //    排除被降級為「長線配置/短期觀望」的衝突訊號，
                //    避免頂部清單大喊「買入」、下方詳情卡片卻警告「短期勿追價」的邏輯精神分裂。
                if (tp && tp.entry_type === 'now' && s.signal_tag !== '長線配置/短期觀望') {
                    const zone = Array.isArray(tp.entry_zone) ? `${fmtNum(tp.entry_zone[0])}~${fmtNum(tp.entry_zone[1])}` : '-';
                    buys.push({
                        code: s.code,
                        name: s.name,
                        price: fmtNum(price),
                        zone: zone,
                        stopLoss: fmtNum(tp.stop_loss),
                        tp1: fmtNum(tp.take_profit_1)
                    });
                }

                // 2. 抓賣出：讀取瀏覽器記錄的持有成本
                const rawCost = localStorage.getItem(`holding_cost_${s.code}`);
                if (rawCost) {
                    const cost = parseFloat(rawCost);
                    if (!isNaN(cost) && cost > 0 && price > 0) {
                        const pnl = ((price - cost) / cost) * 100;
                        const stopLossPrice = (tp && tp.stop_loss) ? Number(tp.stop_loss) : cost * 0.92;

                        if (price <= stopLossPrice || pnl <= -8) {
                            sells.push({
                                type: 'stop_loss',
                                code: s.code,
                                name: s.name,
                                price: fmtNum(price),
                                cost: fmtNum(cost),
                                pnl: pnl.toFixed(1),
                                action: '🛑 觸發停損：已跌破防守價，建議市價或限價出場，嚴禁凹單！'
                            });
                        } else if (pnl >= 15) {
                            sells.push({
                                type: 'take_profit',
                                code: s.code,
                                name: s.name,
                                price: fmtNum(price),
                                cost: fmtNum(cost),
                                pnl: pnl.toFixed(1),
                                action: '💰 獲利達標：獲利已逾 15%，建議先賣出 1/2 鎖定利潤！'
                            });
                        }
                    }
                }
            });

            // 3. 畫面渲染（🆕 PR#173 review P2-2：指揮中心第 3 段已統一輸出買側，此處僅渲染賣側「持倉停損/停利檢查」，避免重複）
            const noBuyNoSell = (buys.length === 0 && sells.length === 0);
            let html = '<div class="space-y-3">';

            // 優先顯示需要處理的賣出（防禦優先）
            if (sells.length > 0) {
                html += `
                    <div class="p-3 bg-red-50 border border-red-200 rounded-lg">
                        <h4 class="font-bold text-red-800 text-sm flex items-center gap-1.5 mb-2">
                            <span>🚨</span> 持倉賣出提醒（${sells.length} 檔需處理）
                        </h4>
                        <div class="space-y-2">
                            ${sells.map(item => `
                                <div class="bg-white p-2.5 rounded border border-red-100 text-xs">
                                    <div class="flex justify-between items-center mb-1">
                                        <span class="font-bold text-gray-800 text-sm">${escapeHTML(item.name)} (${escapeHTML(item.code)})</span>
                                        <span class="font-bold ${item.type === 'stop_loss' ? 'text-red-600' : 'text-green-600'}">
                                            損益：${item.pnl}% (成本 ${fmtPrice(item.cost)} ➔ 現價 ${fmtPrice(item.price)})
                                        </span>
                                    </div>
                                    <p class="text-gray-700 font-medium">${item.action}</p>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;
            } else if (!noBuyNoSell || buys.length === 0) {
                html += `
                    <div class="flex items-center p-3 bg-gray-50 rounded-lg border border-gray-200 text-gray-700">
                        <span class="text-xl mr-2">☕</span>
                        <p class="text-sm">現有庫存無破線或達標（持有成本請於個股詳情卡輸入），請安心上班、維持紀律！</p>
                    </div>
                `;
            }

            html += '</div>';
            container.innerHTML = html;

            // 🆕 PR#173 review P2-2：將賣側清單掛載至指揮中心第 4 段「持倉停損/停利檢查」，
            //    原獨立「盤前速覽」卡片退位為隱藏容器（消除買側重複）。
            const acSlot = document.getElementById('ac-holdings-slot');
            if (acSlot) acSlot.innerHTML = html;
        }

        // =====================================================================
        // 🆕 (#128) 進場觸發清單 / 持倉管理策略 / 買入準備度分數
        //    JS 鏡像 src/position_manager.py（GitHub Pages 為純靜態站點，無後端，
        //    故前端重算；兩邊邏輯必須保持一致）。
        //    ⚠️ 修改任一邊時請同步另一邊，函式一一對應：
        //      generateEntryTriggers      <-> generate_entry_triggers
        //      generatePositionStrategy   <-> generate_position_strategy
        //      calculateBuyReadinessScore <-> calculate_buy_readiness_score
        //    輸出文字一律經 escapeHTML；數字一律 toFixed(2)。
        // =====================================================================

        const numOr = (v, d = null) => {
            if (v === null || v === undefined) return d;
            const f = Number(v);
            return Number.isFinite(f) ? f : d;
        };

        // 產生進場觸發條件（對應 position_manager.generate_entry_triggers）
        function generateEntryTriggers(stock, tradingPlan) {
            const s = stock && typeof stock === 'object' ? stock : {};
            const tp = tradingPlan && typeof tradingPlan === 'object' ? tradingPlan : {};
            const entryType = tp.entry_type;
            const zone = Array.isArray(tp.entry_zone) ? tp.entry_zone : [];
            const zoneLow = numOr(zone[0]);
            const zoneHigh = numOr(zone[1]);
            const zoneText = (zoneLow !== null && zoneHigh !== null)
                ? `${zoneLow.toFixed(2)}~${zoneHigh.toFixed(2)}`
                : '待補數據';
            const ma20 = numOr(s.ma20);
            const ma20Text = ma20 !== null ? ma20.toFixed(2) : '待補數據';

            if (entryType === 'now') {
                return {
                    status: '🟢 現在可進場',
                    primary_trigger: `價格在 ${zoneText} 區間內`,
                    confirmation_signals: [
                        'RSI < 65（未進入超買區）',
                        '成交量 > 5日均量（動能確認）',
                        '外資或投信當日買超（籌碼確認）',
                    ],
                    kline_patterns: ['出現紅K收盤（多方表態）', '或出現十字星（盤整待變，可觀望）'],
                    avoid_if: ['RSI > 70（超買）', '成交量萎縮（缺乏動能）', '三大法人同步賣超'],
                    action: '✅ 確認上述條件後，市價買入',
                    confidence: '高',
                };
            }
            if (entryType === 'pullback') {
                return {
                    status: '⏳ 等回踩 MA20',
                    primary_trigger: `價格回踩到 ${zoneText} 區間`,
                    confirmation_signals: [
                        '出現「長下影線」K線（下檔有支撐）',
                        'RSI 回落到 40-55（中性偏弱，非超賣）',
                        '成交量縮小後放大（止穩後動能恢復）',
                    ],
                    kline_patterns: [
                        '錘子線（Hammer）：長下影、小實體、收高',
                        '吞噬形態（Bullish Engulfing）：紅K吃掉前一日的黑K',
                        '十字星後紅K（盤整後突破）',
                    ],
                    avoid_if: [
                        '跌破 MA20 且收盤未站回（支撐失效）',
                        'RSI < 30（超賣，可能繼續跌）',
                        '連續 3 天黑K且放量（賣壓沈重）',
                    ],
                    action: '⏰ 掛限價單，觸發後觀察 30 分鐘確認再成交',
                    patience_days: '3-7 個交易日',
                    confidence: '中（需等待）',
                };
            }
            if (entryType === 'reclaim') {
                return {
                    status: '⏳ 等站回 MA20',
                    primary_trigger: `價格突破 ${ma20Text} 並站穩`,
                    confirmation_signals: [
                        '收盤價 > MA20（突破確認）',
                        '成交量 > 10日均量（突破動能）',
                        '連續 2 天收盤 > MA20（站穩確認）',
                    ],
                    kline_patterns: ['突破長紅K（實體大、放量）', '跳空缺口向上（強勢突破）', 'W底突破頸線（底部反轉）'],
                    avoid_if: [
                        '假突破：盤中突破但收盤跌回',
                        '突破但成交量萎縮（量能不足）',
                        '突破後立即回檔破 MA20（假突破確認）',
                    ],
                    action: '✅ 確認站穩後，市價追入（右側交易）',
                    patience_days: '2-5 個交易日',
                    confidence: '中（需突破確認）',
                };
            }
            return {
                status: '🔴 不建議進場',
                primary_trigger: '無',
                confirmation_signals: [],
                kline_patterns: [],
                avoid_if: ['所有情況'],
                action: '❌ 觀望，等待明確趨勢',
                confidence: '低',
            };
        }

        // 產生持倉管理策略（對應 position_manager.generate_position_strategy）
        function generatePositionStrategy(stock, tradingPlan, holdingCost = null) {
            const s = stock && typeof stock === 'object' ? stock : {};
            const currentPrice = numOr(s.current_price, 0) || 0;
            const ma5 = numOr(s.ma5);
            const ma20 = numOr(s.ma20);
            const ma5Text = ma5 !== null ? ma5.toFixed(2) : '待補數據';
            const ma20Text = ma20 !== null ? ma20.toFixed(2) : '待補數據';
            let cost = numOr(holdingCost);
            if (cost !== null && cost <= 0) cost = null; // 0/負值/NaN → 視為未輸入

            if (cost === null) {
                return {
                    scenario: 'unknown_cost',
                    recommendation: '無法判斷',
                    actions: [
                        '請輸入您的持有成本，系統會給出具體建議',
                        '若已獲利 > 10%：建議先賣 1/3 鎖定利潤',
                        `若虧損中：設嚴格停損 ${(currentPrice * 0.92).toFixed(2)} (-8%)`,
                        `若接近 MA20 (${ma20Text})：觀察是否止穩`,
                    ],
                    risk_level: '需評估',
                };
            }

            const pnlPct = ((currentPrice - cost) / cost) * 100;

            if (pnlPct > 15) {
                return {
                    scenario: 'large_profit',
                    recommendation: '分批獲利了結',
                    pnl_pct: Number(pnlPct.toFixed(2)),
                    actions: [
                        `✅ 已獲利 ${pnlPct.toFixed(1)}%，建議先賣 1/2 鎖定利潤`,
                        `剩餘 1/2 設移動停利：跌破 MA5 (${ma5Text}) 全數出場`,
                        `或設定 +25% 停利：漲到 ${(cost * 1.25).toFixed(2)} 全數出場`,
                        '不建議加碼追高，避免利潤回吐',
                    ],
                    risk_level: '低（已鎖定利潤）',
                    exit_strategy: {
                        immediate: `跌破 MA5 (${ma5Text}) 市價出場`,
                        trailing: '每日更新 MA5，跌破即出場',
                        target: `漲到 ${(cost * 1.25).toFixed(2)} (+25%) 出場`,
                    },
                };
            }
            if (pnlPct > 5) {
                return {
                    scenario: 'small_profit',
                    recommendation: '續抱 + 移動停利',
                    pnl_pct: Number(pnlPct.toFixed(2)),
                    actions: [
                        `獲利 ${pnlPct.toFixed(1)}%，可續抱`,
                        `設移動停利：跌破 MA5 (${ma5Text}) 或昨日低點出場`,
                        `若跌破 MA20 (${ma20Text}) 減碼至 1/2`,
                        '若回測 MA20 後反彈，可考慮加碼',
                    ],
                    risk_level: '中',
                    exit_strategy: {
                        trailing: `跌破 MA5 (${ma5Text}) 出場`,
                        support: `跌破 MA20 (${ma20Text}) 減碼`,
                    },
                };
            }
            if (pnlPct > -8) {
                return {
                    scenario: 'small_loss',
                    recommendation: '嚴格停損 + 觀察',
                    pnl_pct: Number(pnlPct.toFixed(2)),
                    actions: [
                        `虧損 ${Math.abs(pnlPct).toFixed(1)}%，仍在停損範圍內`,
                        `嚴格停損：跌破 ${(cost * 0.92).toFixed(2)} (-8%) 市價出場`,
                        `若跌破 MA20 (${ma20Text}) 立即出場，不攤平`,
                        '出場後等價格站回 MA20 再重新評估',
                    ],
                    risk_level: '高',
                    exit_strategy: {
                        stop_loss: `${(cost * 0.92).toFixed(2)} (-8%)`,
                        support_break: `跌破 MA20 (${ma20Text}) 立即出場`,
                    },
                };
            }
            return {
                scenario: 'large_loss',
                recommendation: '立即出場',
                pnl_pct: Number(pnlPct.toFixed(2)),
                actions: [
                    `⚠️ 虧損 ${Math.abs(pnlPct).toFixed(1)}%，已超過停損範圍`,
                    '建議立即市價出場，保存本金',
                    '不要攤平，避免損失擴大',
                    `等價格站回 MA20 (${ma20Text}) 且出現買入信號再重新進場`,
                ],
                risk_level: '危險',
                exit_strategy: {
                    immediate: '市價出場，不猶豫',
                },
            };
        }

        // 買入準備度分數（對應 position_manager.calculate_buy_readiness_score）
        function calculateBuyReadinessScore(stock, tradingPlan) {
            const s = stock && typeof stock === 'object' ? stock : {};
            const tp = tradingPlan && typeof tradingPlan === 'object' ? tradingPlan : {};
            let score = 50;
            const factors = [];

            const currentPrice = numOr(s.current_price, 0) || 0;
            const ma20 = numOr(s.ma20, 0) || 0;
            let rsi = numOr(s.rsi, 50);
            if (rsi === null) rsi = 50;
            const entryType = tp.entry_type;

            const gapPct = ma20 > 0 ? ((currentPrice - ma20) / ma20) * 100 : 0;

            if (entryType === 'now' && gapPct >= -1 && gapPct <= 3) {
                score += 20; factors.push('價格在理想進場區間 (+20)');
            } else if (entryType === 'pullback' && gapPct >= -1 && gapPct <= 1) {
                score += 15; factors.push('價格接近 MA20 (+15)');
            } else if (gapPct > 5) {
                score -= 20; factors.push('乖離過大 (-20)');
            } else if (gapPct < -3) {
                score -= 10; factors.push('價格過低，可能續跌 (-10)');
            }

            if (rsi >= 40 && rsi <= 60) {
                score += 15; factors.push('RSI 中性 (+15)');
            } else if (rsi < 30) {
                score -= 10; factors.push('RSI 超賣，可能續跌 (-10)');
            } else if (rsi > 70) {
                score -= 15; factors.push('RSI 超買 (-15)');
            }

            const volume = numOr(s.volume);
            const avgVolume = numOr(s.volume_avg_5);
            if (volume !== null && avgVolume !== null && avgVolume > 0) {
                if (volume > avgVolume * 1.2) {
                    score += 10; factors.push('成交量放大 (+10)');
                } else if (volume < avgVolume * 0.7) {
                    score -= 5; factors.push('成交量萎縮 (-5)');
                }
            }

            score = Math.max(0, Math.min(100, score));

            let level, action;
            if (score >= 80) { level = '極佳'; action = '✅ 可立即進場'; }
            else if (score >= 60) { level = '良好'; action = '✅ 可進場，但需確認觸發條件'; }
            else if (score >= 40) { level = '普通'; action = '⏳ 建議等待更好的進場點'; }
            else { level = '不佳'; action = '❌ 不建議進場'; }

            return { score, level, action, factors };
        }

        // 卡片 1：🎯 進場觸發清單
        function renderEntryTriggers(stock, tradingPlan) {
            const triggers = generateEntryTriggers(stock, tradingPlan);
            const liAll = (arr) => arr.map(x => `<li>• ${escapeHTML(x)}</li>`).join('');

            return `
                <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100">
                    <h4 class="font-bold text-gray-800 mb-3">🎯 進場觸發清單</h4>
                    <p class="text-sm text-gray-600 mb-2"><span class="font-semibold">狀態：</span>${escapeHTML(triggers.status)}</p>
                    <p class="text-sm text-gray-600 mb-3"><span class="font-semibold">主要觸發：</span>${escapeHTML(triggers.primary_trigger)}</p>

                    <div class="space-y-2 mb-3">
                        <p class="text-xs font-semibold text-gray-700">✅ 確認信號（需滿足至少 2 項）：</p>
                        <ul class="text-xs text-gray-600 space-y-1 ml-4">${liAll(triggers.confirmation_signals)}</ul>
                    </div>

                    <div class="space-y-2 mb-3">
                        <p class="text-xs font-semibold text-gray-700">📈 K線形態（加分項）：</p>
                        <ul class="text-xs text-gray-600 space-y-1 ml-4">${liAll(triggers.kline_patterns)}</ul>
                    </div>

                    <div class="space-y-2 mb-3">
                        <p class="text-xs font-semibold text-red-700">⚠️ 避免情況（出現任一則不買）：</p>
                        <ul class="text-xs text-red-600 space-y-1 ml-4">${liAll(triggers.avoid_if)}</ul>
                    </div>

                    <div class="mt-4 p-3 bg-blue-50 rounded">
                        <p class="text-sm font-semibold text-blue-900">💡 行動建議：${escapeHTML(triggers.action)}</p>
                        ${triggers.patience_days ? `<p class="text-xs text-blue-700 mt-1">預期等待：${escapeHTML(triggers.patience_days)}</p>` : ''}
                        <p class="text-xs text-blue-700 mt-1">信心等級：${escapeHTML(triggers.confidence)}</p>
                    </div>
                </div>
            `;
        }

        // 卡片 2：💼 持倉管理策略（持有成本存 localStorage，僅存在使用者本機）
        function renderPositionStrategy(stock, tradingPlan, holdingCost = null) {
            const s = stock && typeof stock === 'object' ? stock : {};
            const cost = numOr(holdingCost);
            const strategy = generatePositionStrategy(s, tradingPlan, cost);

            const riskColors = {
                '低（已鎖定利潤）': 'bg-green-100 text-green-800',
                '中': 'bg-yellow-100 text-yellow-800',
                '高': 'bg-orange-100 text-orange-800',
                '危險': 'bg-red-100 text-red-800',
                '需評估': 'bg-gray-100 text-gray-800',
            };
            const riskClass = riskColors[strategy.risk_level] || 'bg-gray-100 text-gray-800';

            // code 用於 onclick 字串參數：先過濾非法字元（股票代碼僅含英數字），再 escapeHTML
            const rawCode = String(s.code ?? '').replace(/[^A-Za-z0-9]/g, '');
            const safeCode = escapeHTML(rawCode);
            const priceNum = numOr(s.current_price, 0);
            const hasCost = cost !== null && cost > 0;
            // 現價為 0（缺數 fallback）時數學上即 -100% 虧損，不應回傳 null
            // （否則下方 ${pnlPct.toFixed(2)} 會拋 TypeError 導致整表渲染失敗）
            const pnlPct = hasCost ? ((priceNum - cost) / cost) * 100 : null;

            const costBlock = hasCost ? `
                <div class="mb-3 p-3 bg-gray-50 rounded">
                    <div class="flex justify-between text-sm"><span class="text-gray-600">持有成本：</span><span class="font-semibold">${cost.toFixed(2)}</span></div>
                    <div class="flex justify-between text-sm"><span class="text-gray-600">現價：</span><span class="font-semibold">${priceNum.toFixed(2)}</span></div>
                    <div class="flex justify-between text-sm mt-2 pt-2 border-t"><span class="text-gray-600">損益：</span>
                        <span class="font-bold ${pnlPct >= 0 ? 'text-green-600' : 'text-red-600'}">${pnlPct.toFixed(2)}%</span>
                    </div>
                    <button onclick="promptHoldingCost('${safeCode}')" class="mt-2 text-xs underline text-blue-600">修改成本</button>
                </div>
            ` : `
                <div class="mb-3 p-3 bg-yellow-50 rounded">
                    <p class="text-xs text-yellow-800">⚠️ 未設定持有成本，顯示一般性建議。
                        <button onclick="promptHoldingCost('${safeCode}')" class="underline ml-2">輸入成本</button>
                    </p>
                </div>
            `;

            const exitBlock = strategy.exit_strategy ? `
                <div class="mt-4 p-3 bg-red-50 rounded">
                    <p class="text-xs font-semibold text-red-900 mb-2">🚨 出場條件：</p>
                    <ul class="text-xs text-red-700 space-y-1">
                        ${Object.values(strategy.exit_strategy).map(v => `<li>• ${escapeHTML(String(v))}</li>`).join('')}
                    </ul>
                </div>
            ` : '';

            return `
                <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100">
                    <h4 class="font-bold text-gray-800 mb-3">💼 持倉管理策略</h4>
                    ${costBlock}
                    <div class="mb-3">
                        <span class="inline-block px-3 py-1 rounded-full text-xs font-semibold ${riskClass}">風險等級：${escapeHTML(strategy.risk_level)}</span>
                    </div>
                    <div class="space-y-2">
                        <p class="text-sm font-semibold text-gray-700">建議操作：</p>
                        <ul class="text-sm text-gray-600 space-y-2 ml-4">
                            ${strategy.actions.map(a => `<li>• ${escapeHTML(a)}</li>`).join('')}
                        </ul>
                    </div>
                    ${exitBlock}
                </div>
            `;
        }

        // 輸入持有成本 → localStorage（本機儲存）→ 統一管線重渲染
        function promptHoldingCost(stockCode) {
            // 防禦：空代碼會使多筆缺 code 的股票共用 holding_cost_ key，互相覆蓋成本
            if (!stockCode) { alert('股票代碼異常，無法儲存成本'); return; }
            const input = prompt(`請輸入 ${stockCode} 的持有成本：`);
            if (input === null) return;
            const trimmed = String(input).trim();
            if (trimmed === '') {
                localStorage.removeItem(`holding_cost_${stockCode}`);
                applyTablePipeline();
                // 📋 #162：成本變動後立即刷新今日買賣行動清單（防呆：資料未載入時跳過）
                if (window.analysisData) renderTodayActionList(window.analysisData);
                return;
            }
            const val = parseFloat(trimmed);
            if (!isNaN(val) && val > 0) {
                localStorage.setItem(`holding_cost_${stockCode}`, String(val));
                applyTablePipeline();
                // 📋 #162：成本變動後立即刷新今日買賣行動清單（防呆：資料未載入時跳過）
                if (window.analysisData) renderTodayActionList(window.analysisData);
            } else {
                alert('請輸入有效的正數價格');
            }
        }

        // 卡片 3：📊 買入準備度分數
        function renderBuyReadinessScore(stock, tradingPlan) {
            const readiness = calculateBuyReadinessScore(stock, tradingPlan);
            const scoreColors = {
                '極佳': 'text-green-600',
                '良好': 'text-blue-600',
                '普通': 'text-yellow-600',
                '不佳': 'text-red-600',
            };
            const scoreColor = scoreColors[readiness.level] || 'text-gray-600';

            return `
                <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100">
                    <h4 class="font-bold text-gray-800 mb-3">📊 買入準備度</h4>
                    <div class="mb-3">
                        <div class="flex items-center justify-between mb-2">
                            <span class="text-3xl font-bold ${scoreColor}">${readiness.score}</span>
                            <span class="text-lg font-semibold ${scoreColor}">${escapeHTML(readiness.level)}</span>
                        </div>
                        <div class="w-full bg-gray-200 rounded-full h-2">
                            <div class="bg-gradient-to-r from-red-500 via-yellow-500 to-green-500 h-2 rounded-full" style="width: ${readiness.score}%"></div>
                        </div>
                    </div>
                    <div class="mt-3 p-3 bg-blue-50 rounded">
                        <p class="text-sm font-semibold text-blue-900">${escapeHTML(readiness.action)}</p>
                    </div>
                    <div class="mt-3 space-y-1">
                        <p class="text-xs font-semibold text-gray-700">評分因素：</p>
                        <ul class="text-xs text-gray-600 space-y-1 ml-4">
                            ${readiness.factors.map(f => `<li>• ${escapeHTML(f)}</li>`).join('') || '<li class="text-gray-400">• 無顯著加分／扣分因素</li>'}
                        </ul>
                    </div>
                </div>
            `;
        }

        // 3. 今日行動看板渲染
        function renderActionBanner(allResults) {
            const banner = document.getElementById('action-alert-banner');
            if (!banner) return;
            const perfectBuys = (allResults || []).filter(r =>
                r.trading_plan?.entry_type === 'now' &&
                // Sprint 1 防呆：後端 JSON 無 buy_readiness_score 欄位，
                // 一律以前端 calculateBuyReadinessScore（與 position_manager 同邏輯）現算
                (calculateBuyReadinessScore(r, r.trading_plan)?.score || 0) >= 80 &&
                r.signal_tag !== '長線配置/短期觀望'
            );

            if (perfectBuys.length === 0) {
                banner.className = 'mb-6 p-4 rounded-lg shadow-sm bg-gray-50 border-l-4 border-gray-300 text-gray-600 max-w-4xl mx-auto';
                banner.innerHTML = '✅ 今日紀律持倉，無緊急行動。';
                banner.classList.remove('hidden'); return;
            }

            const names = perfectBuys.slice(0, 3).map(r => `${r.code} ${r.name}`).join('、');
            banner.className = 'mb-6 p-4 rounded-lg shadow-md bg-yellow-50 border-l-4 border-yellow-400 max-w-4xl mx-auto';
            banner.innerHTML = `<div class="flex items-center gap-2"><span class="text-xl">🎯</span><span class="font-semibold text-yellow-800">今日完美買點觸發：${escapeHTML(names)} (現價已落入進場區間，準備度>=80)</span></div>`;
            banner.classList.remove('hidden');
        }

        // ==========================================
        // 🆕 Sprint 2 (#160) 族群暴露上限警示（前端 JS 快速版）
        // ==========================================
        // 產業字典（使用者可自行擴充 Top 50 熱門股）
        const SECTOR_MAP = {
            '2330': '半導體', '2308': '半導體', '2454': '半導體',
            '3017': 'AI伺服器', '3711': 'AI伺服器', '2382': 'AI伺服器',
            '2383': '光通訊', '3044': '光通訊'
        };

        function checkSectorExposure(allResults) {
            const counts = {};
            (allResults || []).forEach(r => {
                // 只統計被評為「買入」的股票
                if (r.recommendation === '積極買入' || r.recommendation === '謹慎買入') {
                    const sector = SECTOR_MAP[r.code] || '其他';
                    counts[sector] = (counts[sector] || 0) + 1;
                }
            });

            return Object.entries(counts)
                .filter(([sector, count]) => count >= 3 && sector !== '其他')
                .map(([sector, count]) => `⚠️ 族群集中警示：${sector} 已有 ${count} 檔入選，建議僅擇最優 1 檔，避免單一回撤風險。`);
        }

        // ========== 第一層：行動指揮中心（Issue #172：DCA 指令→5,000 派工→完美買點三段式）==========
        async function loadActionCenter() {
            const el = document.getElementById('action-center');
            if (!el) return;
            const [adv, dca, deep] = await Promise.all([
                fetchJSON('data/advice.json').catch(() => null),
                fetchJSON('data/dca_plan.json').catch(() => null),
                fetchJSON('data/deep_analysis.json').catch(() => null),
            ]);
            let html = '';
            if (dca && dca.action_items) {
                const auto = (dca.action_items.auto_dca || []).map(a =>
                    `<li>【定期定額】<b>${esc(a.code)}</b>：${esc(a.action)}</li>`).join('');
                const man = (dca.action_items.manual || []).map(m =>
                    `<li>🎯【手動零股】${esc(m.detail)}</li>`).join('') || '<li>🎯【手動零股】本月無需單筆突擊</li>';
                html += `<div class="ac-block"><p class="ac-title">1. 💼 投資組合與定期定額（${esc(dca.bond_mode_label || '')}）</p><ul>${auto}${man}</ul></div>`;
            }
            if (adv && adv.plan && adv.plan.length) {
                // 🆕 PR#173 review P3-5：先判「買」再判賣，混合動作（如「停利鴻海➔買入00687B」）用 🔄，避免誤標 🔴
                const iconOf = (label) => {
                    const hasBuy = /買/.test(label);
                    const hasSell = /停利|出清|賣/.test(label);
                    return (hasBuy && hasSell) ? '🔄' : hasSell ? '🔴' : '🟢';
                };
                const items = adv.plan.map(p =>
                    `<li>${iconOf(p.label || '')}【${esc(p.market)}】${esc(p.label)} → $${(p.alloc || 0).toLocaleString()} <span class="text-gray-500 text-xs">(${esc(p.detail)})</span></li>`).join('');
                const warn = (adv.warnings || []).map(w => `<li class="text-red-600">⚠️ ${esc(w)}</li>`).join('');
                html += `<div class="ac-block"><p class="ac-title">2. 💵 今日 ${(adv.capital || 5000).toLocaleString()} 元額度派工</p><ul>${items}${warn}</ul></div>`;
            } else if (adv) {
                html += `<div class="ac-block"><p class="ac-title">2. 💵 今日額度派工</p><ul><li>今日無符合情境：全數持現金</li></ul></div>`;
            } else {
                // 🆕 PR#173 review P3-6：advice.json 抓取失敗時不再整段消失
                html += `<div class="ac-block"><p class="ac-title">2. 💵 今日額度派工</p><ul><li class="text-gray-400">配置資料載入失敗（advice.json 無法讀取）</li></ul></div>`;
            }
            // 🆕 PR#173 review P1-1：補上 PR#159 風控降級濾網——被降為「長線配置/短期觀望」的衝突訊號
            //    不得在置頂指揮中心被標示為完美買點；並列建議徽章讓「AI 說觀望但價格在區間」一眼可辨。
            const nows = (deep && deep.all_results || []).filter(r =>
                r.trading_plan && r.trading_plan.entry_type === 'now' &&
                r.signal_tag !== '長線配置/短期觀望');
            html += `<div class="ac-block"><p class="ac-title">3. 🎯 個股完美買點掛單（現價已落入區間）</p><ul>` +
                (nows.length ? nows.map(r => { const t = r.trading_plan;
                    return `<li>• <b>${esc(r.code)} ${esc(r.name)}</b> (現價 $${r.current_price}) ➜ 買入 ${t.entry_zone[0]}~${t.entry_zone[1]}｜停損 ${t.stop_loss}｜停利 ${t.take_profit_1}/${t.take_profit_2} <span class="ml-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-xs font-semibold">${esc(r.recommendation || '')}</span></li>`;
                }).join('') : '<li>目前無個股落入買點區間，等待回踩訊號</li>') + `</ul></div>`;
            // 🆕 PR#173 review P2-2：第 4 段「持倉停損/停利檢查」佔位——內容由 renderTodayActionList（賣側）注入
            html += `<div class="ac-block"><p class="ac-title">4. 🛑 持倉停損/停利檢查（依瀏覽器記錄的持有成本）</p><div id="ac-holdings-slot"><p class="text-gray-400 text-sm">載入中...</p></div></div>`;
            el.innerHTML = html;
            const upEl = document.getElementById('ac-updated');
            if (upEl) upEl.innerText = '最後更新 ' + new Date().toLocaleTimeString('zh-TW', {hour:'2-digit',minute:'2-digit'});
        }

        // 🆕 #115：複製決策報告（純文字格式，方便貼到 LINE/Notion）
        // 依當前篩選條件（無篩選則全部）輸出前 10 檔：EV/建議/現價/MA20/交易計畫/理由
        function copyDecisionReport() {
            if (!window.analysisData || window.analysisData.length === 0) {
                alert('尚無分析數據');
                return;
            }

            const f = (window.__tableState && window.__tableState.filter) || '';
            const pool = f
                ? window.analysisData.filter(r => r.recommendation === f)
                : window.analysisData;

            let report = `🎯 狙擊手系統決策報告\n`;
            report += `生成時間：${new Date().toLocaleString('zh-TW')}\n`;
            report += `篩選條件：${f || '全部建議'}\n`;
            report += `共 ${pool.length} 檔\n\n`;

            pool.slice(0, 10).forEach((r, i) => {
                report += `${i + 1}. ${r.name ?? '-'} (${r.code ?? '-'})\n`;
                report += `   EV Score: ${r.ev_score ?? '-'} | 建議: ${r.recommendation ?? '-'}\n`;
                report += `   現價: ${r.current_price ?? '-'} | MA20: ${r.ma20 ?? '-'}\n`;
                const tp = r.trading_plan;
                if (tp && tp.entry_type !== 'none') {
                    const zone = Array.isArray(tp.entry_zone)
                        ? `${tp.entry_zone[0] ?? '-'}~${tp.entry_zone[1] ?? '-'}`
                        : '-';
                    report += `   狀態: ${tp.status ?? '-'}\n`;
                    report += `   買點: ${zone}\n`;
                    report += `   停損: ${tp.stop_loss ?? '-'} | 停利: ${tp.take_profit_1 ?? '-'}/${tp.take_profit_2 ?? '-'}\n`;
                    report += `   R/R: ${tp.risk_reward ?? '-'}\n`;
                }
                report += `   理由: ${r.reason ?? '-'}\n\n`;
            });

            const done = () => alert('✅ 已複製決策報告到剪貼簿');
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(report).then(done).catch(() => fallbackCopy(report, done));
            } else {
                fallbackCopy(report, done);
            }
        }

        // 💰 載入今日 5,000 元配置建議 v3（data/advice.json：統一資金分配器，含 Alpha 候選與權證載具）
        async function loadAdvice() {
            const el = document.getElementById('advice-box');
            if (!el) return;   // 🆕 Issue #172 防呆：獨立配置區塊已刪，內容併入行動指揮中心
            try {
                const res = await fetch(BASE + 'data/advice.json?v=' + Date.now());
                if (!res.ok) throw new Error(res.status);
                const a = await res.json();
                let html = `<p><b>市場狀態</b>：台股 ${escapeHTML(a.tw_regime || '-')}｜FNG ${a.fng ?? '-'}｜VIX ${a.vix ?? '-'}</p>`;
                (a.warnings || []).forEach(w => html += `<p class="text-red-600">${escapeHTML(w)}</p>`);
                if (!a.plan || a.plan.length === 0) {
                    html += '<p>今日無符合情境：<b>全數持現金</b></p>';
                } else {
                    a.plan.forEach(p => {
                        html += `<p>• <b>[${escapeHTML(p.market)}] ${escapeHTML(p.label)}</b> → ${p.alloc} 元<br>` +
                                `<span class="ml-4 text-gray-500">${escapeHTML(p.detail)}</span>`;
                        if (p.warrant_option) html += `<br><span class="ml-4 text-purple-600">🎟️ ${escapeHTML(p.warrant_option)}</span>`;
                        html += '</p>';
                    });
                }
                html += `<p>💵 <b>現金保留</b>：${a.cash?.alloc ?? 0} 元</p>`;
                el.innerHTML = html;
            } catch (e) {
                el.innerHTML = '<p class="text-gray-500">暫無建議資料</p>';
            }
        }
