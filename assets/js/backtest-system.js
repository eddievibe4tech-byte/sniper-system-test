/* assets/js/backtest-system.js — 第四層：系統效能、準確率分析、Groq 勝率、近期預測紀錄（loadDashboard 與分析表管線）
 * 純搬移自 index.html 原 inline <script>，無邏輯變更；以一般 <script src> 依序載入（非 ES module）。 */

        // 🆕 P2-2（Issue #110）：渲染「規則引擎 vs Groq」勝率面板。
        // 資料來源：performance_metrics.json 的 model_stats（後端 update_performance_metrics 產生）。
        // 分母＝已驗證筆數；無已驗證樣本時 accuracy 為 null → 顯示「資料不足」。
        function renderModelStats(metricsData) {
            const panel = document.getElementById('model-stats-panel');
            if (!panel) return;
            const ms = metricsData && metricsData.model_stats;
            if (!ms || Object.keys(ms).length === 0) {
                panel.innerHTML = '<div class="text-sm text-gray-400">📭 尚無模型統計資料（需至少一筆含 model 欄位的預測紀錄）</div>';
                return;
            }
            const labels = { 'rule-based-engine': '🤖 規則引擎（免 AI）', 'groq': '🧠 AI（Groq）' };
            panel.innerHTML = Object.entries(ms).map(([key, st]) => {
                const accText = (st.accuracy === null || st.accuracy === undefined)
                    ? '資料不足' : st.accuracy + '%';
                return `
                <div class="bg-gray-50 border rounded-lg p-4">
                    <p class="text-sm font-medium text-gray-700">${escapeHTML(labels[key] || key)}</p>
                    <p class="text-2xl font-bold ${st.accuracy !== null && st.accuracy >= 50 ? 'text-green-600' : 'text-orange-500'}">${escapeHTML(accText)}</p>
                    <p class="text-xs text-gray-500 mt-1">預測 ${st.predictions} 筆｜已驗證 ${st.verified} 筆｜正確 ${st.correct} 筆</p>
                </div>`;
            }).join('');
        }

        async function loadDashboard() {
            // 🟢 P3 防護：確保統一表格狀態已初始化（DOMContentLoaded 順序上本已成立，此處加強健壯性）
            window.__tableState = window.__tableState || { sortBy: 'ev_score', filter: '' };

            const tableBody = document.getElementById('predictions-table');
            tableBody.innerHTML = getLoadingHtml('載入數據中...');

            try {
                // 🟢 P0 Patch 1: 使用統一的 fetchJSON helper，錯誤時顯示檔名
                const [poolRes, deepRes, metricsRes, telemetryRes] = await Promise.allSettled([
                    fetchJSON('data/stock_pool.json').catch(e => ({ error: e.message })),
                    fetchJSON('data/deep_analysis.json').catch(e => ({ error: e.message })),
                    fetchJSON('data/performance_metrics.json').catch(e => ({ error: e.message })),
                    fetchJSON('data/telemetry.json').catch(e => ({ error: e.message }))
                ]);

                // 處理股票池數據
                let pool = null;
                if (poolRes.status === 'fulfilled' && !poolRes.value.error) {
                    pool = poolRes.value;
                } else if (poolRes.status === 'fulfilled' && poolRes.value.error) {
                    console.warn('stock_pool.json 載入失敗:', poolRes.value.error);
                }

                // 處理今日分析數據
                let deep = null;
                if (deepRes.status === 'fulfilled' && !deepRes.value.error) {
                    deep = deepRes.value;
                } else if (deepRes.status === 'fulfilled' && deepRes.value.error) {
                    console.warn('deep_analysis.json 載入失敗:', deepRes.value.error);
                }

                // 渲染股票池表格
                if (pool && pool.stocks) {
                    document.getElementById('stock-pool-table').innerHTML = pool.stocks.map(s => `
                        <tr>
                            <td class="px-4 py-3 text-sm">${escapeHTML(s.code)}</td>
                            <td class="px-4 py-3 text-sm font-medium">${escapeHTML(s.name)}</td>
                            <td class="px-4 py-3 text-sm">${escapeHTML(s.industry)}</td>
                            <td class="px-4 py-3 text-sm">${escapeHTML(s.topic || '-')}</td>
                        </tr>`).join('') ||
                        '<tr><td colspan="4" class="px-4 py-4 text-center text-gray-500">股票池為空</td></tr>';
                } else {
                    document.getElementById('stock-pool-table').innerHTML = '<tr><td colspan="4" class="px-4 py-4 text-center text-gray-500">暫無股票池數據</td></tr>';
                }

                // 渲染今日分析表格
                if (deep && deep.all_results) {
                    console.log("Deep analysis data:", deep);
                    
                    // 儲存數據供統一表格管線（排序＋篩選）使用
                    window.analysisData = deep.all_results;

                    // 🟡 P2：依實際資料動態產生篩選選項（謹慎買入／回檔觀察等不再缺項、不漂移）
                    rebuildFilterOptions();

                    // 渲染表格（統一管線：排序與篩選同時生效）
                    applyTablePipeline();

                    // 📋 #162 盤前速覽：今日買賣行動清單（以全量資料判定，不受篩選影響）
                    renderTodayActionList(deep.all_results);

                    // 🆕 Sprint 1.4 (#160)：啟動今日緊急行動看板（以全量資料判定，不受篩選影響）
                    if (deep.all_results && deep.all_results.length > 0) {
                        renderActionBanner(deep.all_results);
                    }
                    // ❌ 已移除：calculateAccuracyStats(metricsData, telemetryData); - 移至變數宣告後
                } else {
                    const at = document.getElementById('analysis-table');   // 🆕 Issue #172 防呆：舊表格已移除
                    if (at) at.innerHTML = '<tr><td colspan="10" class="px-4 py-4 text-center text-gray-500">暫無分析數據</td></tr>';
                }

                // 🟢 P0 Patch 2: 頂部卡 fallback - 讀不到 metrics 就用 telemetry 現算
                let metricsData = null;
                if (metricsRes.status === 'fulfilled' && !metricsRes.value.error) {
                    metricsData = metricsRes.value;
                } else if (metricsRes.status === 'fulfilled' && metricsRes.value.error) {
                    console.warn('performance_metrics.json 載入失敗:', metricsRes.value.error);
                }

                // 處理 Telemetry 數據
                let telemetryData = null;
                if (telemetryRes.status === 'fulfilled' && !telemetryRes.value.error) {
                    telemetryData = telemetryRes.value;
                } else if (telemetryRes.status === 'fulfilled' && telemetryRes.value.error) {
                    console.warn('telemetry.json 載入失敗:', telemetryRes.value.error);
                }
                
                // Fallback: 如果 metrics 讀不到，用 telemetry 現算
                if (!metricsData && telemetryData) {
                    const recs = telemetryData.records || [];
                    const verified = recs.filter(r => r.actual_result);
                    metricsData = {
                        total_predictions: recs.length,
                        accuracy_rate: verified.length >= 10
                            ? Math.round(verified.filter(r => r.actual_result.was_correct).length / verified.length * 100)
                            : null,  // 樣本不足 → 顯示「資料不足」
                        current_version: 1,
                        last_updated: recs.length ? recs[recs.length - 1].timestamp : null
                    };
                    console.log('使用 telemetry fallback 計算 metrics');
                }

                // ✅ 修正：變數已定義後才計算準確率統計
                //    傳 null 強制走 telemetry 路徑（performance_metrics.json 目前沒有 correct_count 欄位）
                // 🟡 P1 修正：改傳 metricsData（後端已發佈 correct/incorrect/pending_count），
                //    metrics 讀不到時自動降級走 telemetry 現算路徑。
                calculateAccuracyStats(metricsData, telemetryData);

                // 1. 更新卡片數據
                if (metricsData) {
                    // 🟡 修正：準確率顯示邏輯優化
                    // 當 verified_count 為 0 時，顯示「等待驗證中」而非 0% 或資料不足
                    const accRate = metricsData.accuracy_rate;
                    const verifiedCount = metricsData.verified_count || 0;
                    
                    if (verifiedCount === 0) {
                        // 還沒有任何驗證完成的預測
                        document.getElementById('accuracy').innerText = '⏳ 等待驗證中';
                        document.getElementById('accuracy').className = 'text-3xl font-bold text-gray-500';
                    } else if (accRate === null || accRate === undefined) {
                        // 有驗證但樣本不足（理論上不會發生，因為 verified_count > 0 時應該有 accRate）
                        document.getElementById('accuracy').innerText = '資料不足';
                        document.getElementById('accuracy').className = 'text-3xl font-bold text-gray-500';
                    } else {
                        // 正常顯示準確率
                        document.getElementById('accuracy').innerText = accRate.toFixed(1) + '%';
                        document.getElementById('accuracy').className = accRate >= 60 
                            ? 'text-3xl font-bold text-green-600' 
                            : 'text-3xl font-bold text-red-600';
                    }
                    
                    document.getElementById('total-preds').innerText = metricsData.total_predictions || 0;
                    document.getElementById('prompt-version').innerText = 'V' + (metricsData.current_version || 1);
                    
                    const updateTime = metricsData.last_updated ? new Date(metricsData.last_updated).toLocaleString('zh-TW') : '未知';
                    document.getElementById('last-updated').innerText = `最後更新時間：${updateTime}`;
                    
                    // 🟡 新增：在準確率下方增加提示文字
                    // 🆕 Verification v2.1：优先显示「准确度定义」（对沖基金级 Net/Alpha/Hurdle 规则），
                    //    并於卡片下方追加期望值（Expectancy）一行——北极星指标。
                    let accuracyHint = document.getElementById('accuracy-hint');
                    if (!accuracyHint) {
                        const hintEl = document.createElement('p');
                        hintEl.id = 'accuracy-hint';
                        hintEl.className = 'text-xs text-gray-500 mt-1';
                        hintEl.innerText = metricsData.accuracy_definition
                            ? metricsData.accuracy_definition
                            : '預測需經過 5 個交易日才會自動驗證';
                        document.querySelector('#accuracy').parentNode.appendChild(hintEl);
                    } else if (metricsData.accuracy_definition) {
                        accuracyHint.innerText = metricsData.accuracy_definition;
                    }
                    // 🆕 v2.1 alpha_stats：顯示買入訊號期望值（>0 代表系統具正期望）
                    const as = metricsData.alpha_stats;
                    let expEl = document.getElementById('expectancy-line');
                    if (as && as.graded_records) {
                        if (!expEl) {
                            expEl = document.createElement('p');
                            expEl.id = 'expectancy-line';
                            expEl.className = 'text-xs font-semibold mt-1';
                            document.querySelector('#accuracy').parentNode.appendChild(expEl);
                        }
                        const e = as.expectancy_pct;
                        expEl.innerText = `📊 買入期望值 ${e > 0 ? '+' : ''}${e}%｜命中率 ${as.trade_hit_rate_pct}%｜平均α ${as.avg_alpha_pct === null ? 'N/A' : (as.avg_alpha_pct > 0 ? '+' : '') + as.avg_alpha_pct + '%'}`;
                        expEl.className = 'text-xs font-semibold mt-1 ' + (e > 0 ? 'text-green-600' : 'text-red-600');
                    } else if (expEl) {
                        expEl.remove();
                    }
                } else {
                    document.getElementById('last-updated').innerText = '最後更新時間：暫無數據 (檔案可能尚未生成)';
                    document.getElementById('accuracy').innerText = '⏳ 等待驗證中';
                    document.getElementById('accuracy').className = 'text-3xl font-bold text-gray-500';
                    document.getElementById('total-preds').innerText = telemetryData ? (telemetryData.records || []).length : 0;
                }
                
                // 2. 渲染近期預測紀錄（🟡 快取資料＋儲存過濾函數，供「僅看已驗證」切換即時重渲染）
                if (telemetryData && telemetryData.records) {
                    window.__recentRecordsData = telemetryData.records;
                    window.__rerenderRecentRecords = () => renderRecentRecords(window.__recentRecordsData);
                    renderRecentRecords(telemetryData.records);
                } else {
                    document.getElementById('predictions-table').innerHTML = '<tr><td colspan="5" class="px-4 py-4 text-center text-gray-500">暫無預測紀錄</td></tr>';
                }

                // 2.5 🆕 P2-2（Issue #110）：渲染「規則引擎 vs Groq」勝率面板
                renderModelStats(metricsData);

                // 3. 繪製圖表
                const ctx = document.getElementById('accuracyChart').getContext('2d');
                let labels = [];
                let accuracyData = [];
                
                // 檢查 version_stats 是否存在
                if (metricsData && metricsData.version_stats) {
                    // 判斷是 Array 還是 Object
                    if (Array.isArray(metricsData.version_stats)) {
                        metricsData.version_stats.forEach(stat => {
                            labels.push('V' + stat.version);
                            // 🔴 P0 修正：無已驗證樣本時 stat.accuracy 為 null，保留 null 而非填 0
                            accuracyData.push(stat.accuracy === null || stat.accuracy === undefined ? null : stat.accuracy);
                        });
                    } else {
                        // 如果是 Object (e.g., {"1": {...}, "2": {...}})
                        Object.entries(metricsData.version_stats).forEach(([version, stats]) => {
                            labels.push('V' + version);
                            // 🟢 修正：分母改用 verified（與頂部卡片一致），不再用 correct/predictions
                            const denom = stats.verified !== undefined ? stats.verified : stats.predictions;
                            const acc = (stats.accuracy !== undefined && stats.accuracy !== null)
                                ? stats.accuracy
                                : (denom ? stats.correct / denom * 100 : null);
                            accuracyData.push(acc);
                        });
                        
                        // 🟡 顯式排序確保趨勢線正確 (V1 -> V2 -> V3...)
                        let combined = labels.map((label, index) => ({ label, data: accuracyData[index] }));
                        combined.sort((a, b) => parseInt(a.label.replace('V', '')) - parseInt(b.label.replace('V', '')));
                        labels = combined.map(c => c.label);
                        accuracyData = combined.map(c => c.data);
                    }
                }

                // 🔴 P0 修正：儀表板上不該存在任何模擬數字。
                // 原本「無數據就畫 V1(模擬) 50%」的假資料 fallback 已移除，
                // 改為accuracyData 全空／全 null 時顯示「資料不足」。
                const hasRealData = labels.length > 0 && accuracyData.some(v => v !== null && v !== undefined);
                if (!hasRealData) {
                    // 🟡 P2 重構：改用 if/else 取代 early return，避免長函數中跳過後續代碼的誤解
                    if (accuracyChartInstance) {
                        accuracyChartInstance.destroy();
                        accuracyChartInstance = null;
                    }
                    document.getElementById('accuracy-chart-empty').classList.remove('hidden');
                } else {
                document.getElementById('accuracy-chart-empty').classList.add('hidden');

                // 銷毀舊圖表避免衝突
                if (accuracyChartInstance) {
                    accuracyChartInstance.destroy();
                }

                accuracyChartInstance = new Chart(ctx, {
                    type: 'line',
                    data: {
                        labels: labels,
                        datasets: [{
                            label: '準確率 (%)',
                            data: accuracyData,
                            borderColor: 'rgb(59, 130, 246)',
                            backgroundColor: 'rgba(59, 130, 246, 0.1)',
                            fill: true,
                            tension: 0.3
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { display: false }
                        },
                        scales: {
                            y: {
                                beginAtZero: true,
                                max: 100,
                                ticks: { callback: (val) => val + '%' }
                            }
                        }
                    }
                });
                } // end else (hasRealData)


            } catch (error) {
                console.error("Dashboard Error:", error);
                tableBody.innerHTML = '<tr><td colspan="5" class="px-4 py-4 text-center text-red-500">載入失敗，請檢查網路或 Repo 權限</td></tr>';
            }
        }

        // 1. 部位規模計算機（固定風險法）
        function calcPosition(code, price, stopLoss) {
            const risk = parseFloat(document.getElementById(`risk-${code}`).value) || 0;
            const unitEl = document.getElementById(`unit-${code}`);
            const unit = unitEl ? parseInt(unitEl.value) : 1000;
            const resultEl = document.getElementById(`pos-result-${code}`);
            if (!resultEl) return;

            if (!(price > 0) || !(stopLoss > 0) || price <= stopLoss) {
                resultEl.innerHTML = `<span class="text-red-600">⚠️ 停損價異常，無法計算</span>`;
                resultEl.classList.remove('hidden'); return;
            }
            if (risk <= 0) {
                resultEl.innerHTML = `<span class="text-red-600">⚠️ 請輸入有效的最大虧損金額</span>`;
                resultEl.classList.remove('hidden'); return;
            }
            const riskPerShare = price - stopLoss;
            const shares = Math.floor((risk / riskPerShare) / unit) * unit;
            const cost = shares * price;
            const actualRisk = shares * riskPerShare;

            resultEl.innerHTML = shares === 0
                ? `風險 ${risk} 元不足以買進 1 個交易單位（每股風險 ${riskPerShare.toFixed(1)} 元 × ${unit} 股），請改用零股或提高風險額度`
                : `建議買進：<b class="text-blue-700">${shares.toLocaleString()}</b> 股<br>` +
                  `預估成本：<b>${cost.toLocaleString()}</b> 元<br>` +
                  `若觸發停損，實際虧損：<b class="text-red-600">${actualRisk.toFixed(0)}</b> 元`;
            resultEl.classList.remove('hidden');
        }

        // 2. 券商智慧單產生器
        function copySmartOrder(code) {
            const data = window.stockDataMap[code];
            if (!data || !data.tp) return alert('資料載入中，請稍候...');
            const tp = data.tp;

            const entry = Array.isArray(tp.entry_zone) && tp.entry_zone.length >= 2
                ? `${fmtNum(tp.entry_zone[0])} ~ ${fmtNum(tp.entry_zone[1])}` : '市價';
            const sl = tp.stop_loss ? fmtNum(tp.stop_loss) : '無';
            const tp1 = tp.take_profit_1 ? fmtNum(tp.take_profit_1) : '無';

            const text = `【${code} ${data.name} 智慧單參數】\n` +
                         `1. 進場觸發：限價買進 ${entry}\n` +
                         `2. OCO 停損停利：\n` +
                         `   - 觸發停損：市價賣出 <= ${sl}\n` +
                         `   - 觸發停利：限價賣出 >= ${tp1}`;

            navigator.clipboard.writeText(text).then(() => {
                alert('✅ 已複製智慧單參數！請貼上至券商 APP 預約掛單。');
            }).catch(() => alert('複製失敗，請手動複製：\n\n' + text));
        }

        function renderAnalysisTable(data) {
            const tableBody = document.getElementById('analysis-table');
            if (!tableBody) return;   // 🆕 Issue #172：舊表格已移至狙擊看板 Tabs，避免 null 報錯

            // 🆕 遞增世代：即使空資料也作廢所有舊排程（其 canvas 將被 innerHTML 清空銷毀）
            const thisGeneration = ++__tableRenderGeneration;

            // 🆕 Sprint 2 (#160)：族群暴露上限警示 — 每次渲染同步更新（篩選/排序時即時反映）
            const sectorWarnEl = document.getElementById('sector-warnings');
            if (sectorWarnEl) {
                const sectorWarnings = checkSectorExposure(window.analysisData || data);
                sectorWarnEl.innerHTML = sectorWarnings.length > 0
                    ? `<div class="mb-4 p-3 bg-orange-50 border-l-4 border-orange-400 text-sm text-orange-800">` +
                      sectorWarnings.map(w => `<div>${escapeHTML(w)}</div>`).join('') + `</div>`
                    : '';
            }

            if (!data || data.length === 0) {
                // 改善空狀態提示：篩選為空是「正常訊號」，避免誤以為系統壞掉
                const f = window.__tableState && window.__tableState.filter;
                const msg = f
                    ? `目前沒有「${escapeHTML(f)}」建議的股票（正常：代表系統今天未發出此訊號）`
                    : '無數據';
                tableBody.innerHTML = `<tr><td colspan="10" class="px-4 py-4 text-center text-gray-500">${msg}</td></tr>`;
                return;
            }

            tableBody.innerHTML = data.map(r => {
                const rowId = `detail-${r.code}`;

                // 🆕 (#158) 時間維度標籤：讀取後端 signal_tag，渲染成顏色區分的 Badge
                const tagStyleMap = {
                    '長線配置': 'bg-blue-100 text-blue-800 border-blue-300',
                    '短線狙擊': 'bg-orange-100 text-orange-800 border-orange-300',
                    '長線配置/短期觀望': 'bg-yellow-100 text-yellow-800 border-yellow-300' // 衝突降級專用色
                };
                const signalTag = r.signal_tag || '短線狙擊';
                const tagColorClass = tagStyleMap[signalTag] || 'bg-gray-100 text-gray-800 border-gray-300';
                // 如果有被降級，顯示原本的 AI 建議（透明度：讓使用者知道 AI 原本的想法）
                const originalRecNote = r.original_recommendation
                    ? `<span class="text-xs text-gray-400 ml-2">(原AI建議: ${escapeHTML(r.original_recommendation)})</span>`
                    : '';
                const signalTagBadge = `<span class="ml-2 px-2.5 py-1 text-[11px] font-bold tracking-wider rounded-full border ${tagColorClass}" title="時間維度標籤">[ ${escapeHTML(signalTag)} ]</span>`;

                // 🆕 Sprint 1 (#160)：存入全域 Map，供智慧單按鈕呼叫（避免 HTML 跳脫問題）
                window.stockDataMap[r.code] = { tp: r.trading_plan, name: r.name };
                
                // 摘要行
                const summaryRow = `
                    <tr onclick="toggleDetail('${rowId}')" class="hover:bg-blue-50 cursor-pointer transition-colors border-b border-gray-100">
                        <td class="px-4 py-3 text-sm font-medium text-gray-900">
                            ${escapeHTML(r.code)} ${escapeHTML(r.name)} 
                            <!-- 數據來源標籤 -->
                            <span class="ml-2 px-2 py-0.5 text-xs rounded ${
                                r.data_source === 'yahoo' ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800'
                            }" title="${r.data_source === 'yahoo' ? 'Yahoo Finance 備援' : 'FinMind 主力'}">
                                ${r.data_source === 'yahoo' ? 'Yahoo' : 'FinMind'}
                            </span>
                            ${signalTagBadge}${originalRecNote}
                            <span class="text-xs text-blue-500 ml-1">🔍</span>
                        </td>
                        <td class="px-4 py-3 text-sm text-gray-700">$${r.current_price ? r.current_price.toFixed(2) : '-'}</td>
                        <td class="px-4 py-3 text-sm ${((r.change_5d||0) >= 0) ? 'text-green-600' : 'text-red-600'}">
                            ${r.change_5d ? (r.change_5d >= 0 ? '+' : '') + r.change_5d.toFixed(2) + '%' : '-'}
                        </td>
                        <td class="px-4 py-3 text-sm text-gray-700">${r.volatility ? r.volatility.toFixed(1) + '%' : '-'}</td>
                        <td class="px-4 py-3 text-sm font-bold ${(r.ev_score||0) >= 70 ? 'text-green-600' : ((r.ev_score||0) < 40 ? 'text-red-600' : 'text-gray-700')}">
                            ${r.ev_score || '-'}
                        </td>
                        <td class="px-4 py-3 text-sm">
                            <span class="px-2 py-1 rounded-full text-xs font-medium ${
                                r.recommendation === '積極買入' ? 'bg-green-100 text-green-800' :
                                r.recommendation === '避開' ? 'bg-red-100 text-red-800' :
                                'bg-yellow-100 text-yellow-800'
                            }">${escapeHTML(r.recommendation) || '-'}</span>
                        </td>
                        <td class="px-4 py-3 text-sm">
                            ${renderTradingPlan(r.trading_plan, r.current_price)}
                        </td>
                        <td class="px-4 py-3 text-sm">${escapeHTML(r.risk_level) || '-'}</td>
                        <td class="px-4 py-3 text-sm text-gray-600 max-w-xs truncate" title="${escapeHTML(r.reason)}">
                            ${escapeHTML(r.reason) ? escapeHTML(r.reason).substring(0, 20) + '...' : '-'}
                        </td>
                        <!-- 外部工具連結 -->
                        <td class="px-4 py-3 text-sm">
                            <div class="flex gap-1 flex-wrap">
                                <a href="https://www.tradingview.com/chart/?symbol=TWSE:${escapeHTML(r.code)}" target="_blank" class="px-2 py-1 bg-blue-100 text-blue-800 rounded hover:bg-blue-200 text-xs whitespace-nowrap">📈 TV</a>
                                <a href="https://goodinfo.tw/tw/StockDetail.jsp?STOCK_ID=${escapeHTML(r.code)}" target="_blank" class="px-2 py-1 bg-green-100 text-green-800 rounded hover:bg-green-200 text-xs whitespace-nowrap">💰 籌碼</a>
                                <a href="https://www.perplexity.ai/search?q=${encodeURIComponent(`${escapeHTML(r.name)}(${escapeHTML(r.code)}) 財報 營收 目標價`)}" target="_blank" class="px-2 py-1 bg-purple-100 text-purple-800 rounded hover:bg-purple-200 text-xs whitespace-nowrap">🤖 DD</a>
                            </div>
                        </td>
                    </tr>
                `;
                
                // 詳細資訊行
                // 🆕 (#120) 以三張新卡片取代原純文字 planCard：
                //   1. 📊 價格地圖（Canvas 視覺化買點/停損/停利相對位置）
                //   2. 📌 買入操作指引（情境化決策樹）
                //   3. 💰 賣的策略（持倉管理：分階段出場＋移動停利）
                const tp = r.trading_plan;
                // 🆕 (PR#127 review) fmtNum 已提升為全域單一定義（見 script 頂層）
                const priceChartCard = (tp && tp.entry_type !== 'none' && Array.isArray(tp.entry_zone)) ? `
                    <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100 md:col-span-3">
                        <h4 class="font-bold text-gray-800 mb-3">📊 價格地圖</h4>
                        <canvas id="price-chart-${r.code}" class="w-full" style="height: 120px;"></canvas>
                        <div class="mt-2 flex flex-wrap gap-3 text-xs text-gray-600">
                            <span>🔵 現價 ${fmtNum(r.current_price)}</span>
                            <span>🟢 買點 ${fmtNum(tp.entry_zone[0])}~${fmtNum(tp.entry_zone[1])}</span>
                            <span>🔴 停損 ${fmtNum(tp.stop_loss)}</span>
                            <span>🟡 +10% ${fmtNum(tp.take_profit_1)}</span>
                            <span>🟢 +20% ${fmtNum(tp.take_profit_2)}</span>
                        </div>
                    </div>` : '';

                const actionGuideCard = `
                    <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100 md:col-span-3">
                        <h4 class="font-bold text-gray-800 mb-3">📌 買入操作指引</h4>
                        ${renderActionGuide(r)}
                    </div>`;

                const exitStrategyCard = (tp && tp.exit_strategy) ? `
                    <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100 md:col-span-3">
                        <h4 class="font-bold text-gray-800 mb-3">💰 賣的策略（持倉管理）</h4>
                        ${renderExitStrategy(r)}
                    </div>` : '';

                const detailRow = `
                    <tr id="${rowId}" class="hidden bg-gray-50">
                        <td colspan="10" class="px-6 py-5 border-b border-gray-200">
                            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                                
                                <!-- 卡片 1：基本面數據 -->
                                <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100">
                                    <h4 class="font-bold text-gray-800 mb-3 flex items-center">
                                        📊 基本面數據
                                    </h4>
                                    <ul class="space-y-2 text-sm text-gray-600">
                                        <li class="flex justify-between"><span>營收年增率：</span><span class="font-medium ${r.revenue_yoy >= 0 ? 'text-green-600' : 'text-red-600'}">${r.revenue_yoy ? r.revenue_yoy.toFixed(2) + '%' : '-'}</span></li>
                                        <li class="flex justify-between"><span>毛利率：</span><span class="font-medium">${r.gross_margin ? r.gross_margin.toFixed(2) + '%' : '-'}</span></li>
                                        <li class="flex justify-between"><span>淨利率：</span><span class="font-medium">${r.net_margin ? r.net_margin.toFixed(2) + '%' : '-'}</span></li>
                                        <li class="flex justify-between"><span>EPS：</span><span class="font-medium">${r.eps ? r.eps.toFixed(2) : '-'}</span></li>
                                    </ul>
                                </div>

                                <!-- 卡片 2：技術面指標 -->
                                <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100">
                                    <h4 class="font-bold text-gray-800 mb-3 flex items-center">
                                        📈 技術面指標
                                    </h4>
                                    <ul class="space-y-2 text-sm text-gray-600">
                                        <li class="flex justify-between"><span>MA5 / MA20：</span><span class="font-medium">$${r.ma5 ? r.ma5.toFixed(0) : '-'} / $${r.ma20 ? r.ma20.toFixed(0) : '-'}</span></li>
                                        <li class="flex justify-between"><span>RSI (14)：</span><span class="font-medium ${r.rsi > 70 ? 'text-red-600' : r.rsi < 30 ? 'text-green-600' : ''}">${r.rsi ? r.rsi.toFixed(2) : '-'}</span></li>
                                        <li class="flex justify-between"><span>MACD：</span><span class="font-medium ${r.macd > 0 ? 'text-green-600' : 'text-red-600'}">${r.macd ? r.macd.toFixed(2) : '-'}</span></li>
                                        <li class="flex justify-between"><span>股價位置：</span><span class="font-medium">${r.price_above_ma20 ? 'MA20 之上 🟢' : 'MA20 之下 🔴'}</span></li>
                                    </ul>
                                </div>

                                <!-- 卡片 3：籌碼面與 AI 完整分析 -->
                                <div class="bg-white p-4 rounded-lg shadow-sm border border-gray-100 md:col-span-1">
                                    <h4 class="font-bold text-gray-800 mb-3 flex items-center">
                                         籌碼與 AI 分析
                                    </h4>
                                    <div class="space-y-3">
                                        <div class="text-sm text-gray-600 space-y-1 border-b pb-2">
                                            <div class="flex justify-between"><span>投信連買：</span><span class="font-medium">${r.inst_buy_days} 天</span></div>
                                            <div class="flex justify-between"><span>融資增減：</span><span class="font-medium ${r.margin_change >= 0 ? 'text-red-600' : 'text-green-600'}">${r.margin_change} 張</span></div>
                                        </div>
                                        <div>
                                            <p class="text-xs text-gray-500 mb-1">AI 完整理由：</p>
                                            <p class="text-sm text-gray-800 leading-relaxed bg-blue-50 p-2 rounded">
                                                ${escapeHTML(r.reason) || '暫無詳細分析'}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                ${priceChartCard}
                                ${actionGuideCard}
                                ${exitStrategyCard}

                                <!-- 🆕 (#128) 進場觸發清單／持倉管理策略／買入準備度 -->
                                ${renderEntryTriggers(r, tp)}
                                ${renderPositionStrategy(r, tp, localStorage.getItem(`holding_cost_${r.code}`))}
                                ${renderBuyReadinessScore(r, tp)}

                                <!-- 🆕 Sprint 1 (#160) 實戰工具箱 (部位計算 + 智慧單) -->
                                <div class="mt-6 pt-4 border-t border-gray-200 grid grid-cols-1 md:grid-cols-2 gap-4 md:col-span-3">
                                    <div class="bg-blue-50 p-3 rounded-lg">
                                        <h5 class="text-sm font-bold text-blue-800 mb-2">💰 部位規模計算 (固定風險法)</h5>
                                        <div class="flex items-center gap-2 mb-2">
                                            <label class="text-xs text-gray-600">單筆最大虧損：</label>
                                            <input type="number" id="risk-${r.code}" value="2000" class="w-20 px-2 py-1 border rounded text-sm" onclick="event.stopPropagation()" /> 元
                                        </div>
                                        <div class="flex items-center gap-2 mb-2">
                                            <label class="text-xs text-gray-600">交易單位：</label>
                                            <select id="unit-${r.code}" class="px-2 py-1 border rounded text-sm" onclick="event.stopPropagation()">
                                                <option value="1000">整股 (1000股)</option>
                                                <option value="1">零股 (1股)</option>
                                            </select>
                                        </div>
                                        <button onclick="calcPosition('${r.code}', ${r.current_price || 0}, ${tp?.stop_loss || 0})"
                                                class="w-full bg-blue-600 text-white text-xs py-1.5 rounded hover:bg-blue-700">計算建議股數</button>
                                        <div id="pos-result-${r.code}" class="mt-2 text-xs text-gray-800 font-mono bg-white p-2 rounded hidden"></div>
                                    </div>

                                    <div class="bg-green-50 p-3 rounded-lg">
                                        <h5 class="text-sm font-bold text-green-800 mb-2">📋 券商智慧單參數</h5>
                                        <p class="text-xs text-gray-600 mb-2">一鍵複製，盤後預約掛單，隔天自動執行。</p>
                                        <button onclick="copySmartOrder('${r.code}')"
                                                class="w-full bg-green-600 text-white text-xs py-1.5 rounded hover:bg-green-700">複製條件單參數</button>
                                    </div>
                                </div>

                            </div>
                        </td>
                    </tr>
                `;
                
                return summaryRow + detailRow;
            }).join('');

            // 🆕 繪製價格圖表（延遲執行確保 DOM 已渲染；避開類無 canvas 自動跳過）
            // 🆕 (PR#121 review P0) generation check：若期間又觸發了新的渲染，舊排程直接作廢，
            //    避免用過期的 data 繪製已被替換的 Canvas。
            setTimeout(() => {
                if (thisGeneration !== __tableRenderGeneration) {
                    console.log(`Skipping canvas draw: generation ${thisGeneration} < current ${__tableRenderGeneration}`);
                    return;
                }
                data.forEach(r => {
                    const canvas = document.getElementById(`price-chart-${r.code}`);
                    if (canvas && r.trading_plan) {
                        renderPriceChart(canvas, r.trading_plan, r.current_price);
                    }
                });
            }, 100);
        }

        // 計算準確率統計（接收 telemetryRes 參數）
        function calculateAccuracyStats(metricsRes, telemetryRes) {
            // 🟡 P2 重構：統一為單一計算邏輯——一律以 telemetry records 現算，
            //    避免 metrics／telemetry 雙路徑分母不一致（46.9% vs 19.7% 的根因）。
            //    metricsRes 仍保留供卡片其他欄位使用，此處不再作為統計來源。
            const records = (telemetryRes && Array.isArray(telemetryRes.records)) ? telemetryRes.records : [];
            const verified = records.filter(r => r.actual_result && !r.legacy);
            const correct = verified.filter(r => r.actual_result.was_correct === true).length;
            const incorrect = verified.length - correct;
            // 🟡 待驗證排除 legacy（無 entry_price、永遠無法驗證的舊記錄），數字才真實
            const pending = records.filter(r => !r.actual_result && !r.legacy).length;

            document.getElementById('correct-count').innerText = correct;
            document.getElementById('incorrect-count').innerText = incorrect;
            document.getElementById('pending-count').innerText = pending;
            document.getElementById('avg-accuracy').innerText =
                verified.length >= 10 ? ((correct / verified.length) * 100).toFixed(1) + '%' : '資料不足';
        }

        // 切換詳細資訊行的顯示/隱藏
        function toggleDetail(rowId) {
            const detailRow = document.getElementById(rowId);
            if (detailRow) {
                detailRow.classList.toggle('hidden');
                
                // 改變摘要行的背景色作為視覺回饋
                const summaryRow = detailRow.previousElementSibling;
                if (summaryRow) {
                    if (detailRow.classList.contains('hidden')) {
                        summaryRow.classList.remove('bg-blue-100');
                    } else {
                        summaryRow.classList.add('bg-blue-100');
                    }
                }
            }
        }

        // 🆕 統一渲染管線：先依目前篩選條件過濾，再依目前排序鍵排序，最後一次渲染
        function applyTablePipeline() {
            if (!window.analysisData) return;
            let rows = [...window.analysisData];

            // 1. 先篩選
            const f = window.__tableState.filter;
            if (f) rows = rows.filter(r => r.recommendation === f);

            // 2. 再排序
            const s = window.__tableState.sortBy;
            if (s === 'ev_score')        rows.sort((a, b) => (b.ev_score || 0) - (a.ev_score || 0));
            else if (s === 'rsi')        rows.sort((a, b) => (a.rsi || 0) - (b.rsi || 0));
            else if (s === 'change_5d')  rows.sort((a, b) => (b.change_5d || 0) - (a.change_5d || 0));
            else if (s === 'volatility') rows.sort((a, b) => (b.volatility || 0) - (a.volatility || 0));

            renderAnalysisTable(rows);
        }

        // 排序功能（僅更新狀態，交由統一管線渲染）
        function sortTable() {
            const sel = document.getElementById('sort-by');
            if (!sel) return;   // 🆕 Issue #172 防呆：舊排序 select 已隨分析表移除
            window.__tableState.sortBy = sel.value;
            applyTablePipeline();
        }

        // 篩選功能（僅更新狀態，交由統一管線渲染）
        function filterTable() {
            const sel = document.getElementById('filter-recommendation');
            if (!sel) return;   // 🆕 Issue #172 防呆：舊篩選 select 已隨分析表移除
            window.__tableState.filter = sel.value;
            applyTablePipeline();
        }

        // 🟡 P2：依實際資料動態產生篩選選項（避免建議詞彙表漂移：
        // v2/規則引擎有「謹慎買入」、v1 舊記錄有「回檔觀察」，寫死選項會缺項且隨 prompt 改動漂移）
        function rebuildFilterOptions() {
            const sel = document.getElementById('filter-recommendation');
            if (!sel) return;
            const current = window.__tableState.filter;
            const values = [...new Set((window.analysisData || [])
                .map(r => r.recommendation).filter(Boolean))];
            sel.innerHTML = '<option value="">全部建議</option>' +
                values.map(v => `<option value="${escapeHTML(v)}">${escapeHTML(v)}</option>`).join('');
            sel.value = values.includes(current) ? current : '';
            window.__tableState.filter = sel.value;
        }

        // 渲染近期預測紀錄表格（在 loadDashboard 中呼叫）
        function renderRecentRecords(records) {
            const tableBody = document.getElementById('predictions-table');
            
            if (!records || records.length === 0) {
                tableBody.innerHTML = '<tr><td colspan="5" class="px-4 py-4 text-center text-gray-500">暫無預測紀錄</td></tr>';
                return;
            }
            
            // 🟡 UX 修正：「僅看已驗證」切換——預設顯示最新 10 筆（多半全是待驗證），
            //    勾選後改為顯示最近 10 筆「已驗證」，可直接看到對錯明細。
            const toggle = document.getElementById('only-verified-toggle');
            const onlyVerified = !!(toggle && toggle.checked);
            const pool = onlyVerified
                ? records.filter(r => r.actual_result || (r.accuracy !== null && r.accuracy !== undefined))
                : records;

            if (pool.length === 0) {
                tableBody.innerHTML = '<tr><td colspan="5" class="px-4 py-4 text-center text-gray-500">' + (onlyVerified ? '尚無已驗證的預測紀錄' : '暫無預測紀錄') + '</td></tr>';
                return;
            }

            // 取最近 10 筆
            const recent = pool.slice(-10).reverse();
            
            tableBody.innerHTML = recent.map(r => {
                // 🟢 P1: 從多個來源讀取股票代碼/名稱
                const stockCode = r.prediction?.stock_code || r.input?.code || r.stock_code || '-';
                const stockName = r.prediction?.stock_name || r.input?.name || r.stock_name || '-';
                
                // 🟢 P1: 從多個來源讀取建議
                let recommendation = r.prediction?.recommendation || r.operation_suggestion || '-';
                if (recommendation === '-' && r.prediction?.ev_score !== undefined) {
                    // 如果還是沒有，用 ev_score 推斷
                    if (r.prediction.ev_score >= 75) recommendation = '積極買入';
                    else if (r.prediction.ev_score >= 55) recommendation = '回檔觀察';
                    else recommendation = '避開';
                }
                
                // 🟢 P1: 結果欄位使用 actual_result.was_correct
                let resultText = '待驗證';
                let resultClass = 'text-gray-500';
                
                if (r.actual_result) {
                    if (r.actual_result.was_correct === true) {
                        resultText = '✅ 正確';
                        resultClass = 'text-green-600';
                    } else if (r.actual_result.was_correct === false) {
                        resultText = '❌ 錯誤';
                        resultClass = 'text-red-600';
                    }
                } else if (r.accuracy !== null && r.accuracy !== undefined) {
                    // 舊版相容：使用 accuracy 欄位
                    if (r.accuracy === 1 || r.accuracy === 80 || r.accuracy === 100) {
                        resultText = '✅ 正確';
                        resultClass = 'text-green-600';
                    } else if (r.accuracy === 0 || r.accuracy === 20) {
                        resultText = '❌ 錯誤';
                        resultClass = 'text-red-600';
                    }
                }
                
                // 時間格式化
                let timeText = '-';
                if (r.timestamp) {
                    try {
                        const dt = new Date(r.timestamp);
                        timeText = dt.toLocaleString('zh-TW', { 
                            month: '2-digit', 
                            day: '2-digit', 
                            hour: '2-digit', 
                            minute: '2-digit' 
                        });
                    } catch (e) {
                        timeText = r.timestamp;
                    }
                }
                
                return `
                    <tr>
                        <td class="px-4 py-3 text-sm text-gray-700">${timeText}</td>
                        <td class="px-4 py-3 text-sm font-medium">${escapeHTML(stockCode)}</td>
                        <td class="px-4 py-3 text-sm">${escapeHTML(stockName)}</td>
                        <td class="px-4 py-3 text-sm">
                            <span class="px-2 py-1 rounded-full text-xs font-medium ${
                                recommendation === '積極買入' ? 'bg-green-100 text-green-800' :
                                recommendation === '避開' ? 'bg-red-100 text-red-800' :
                                'bg-yellow-100 text-yellow-800'
                            }">${escapeHTML(recommendation)}</span>
                        </td>
                        <td class="px-4 py-3 text-sm ${resultClass}">${resultText}</td>
                    </tr>
                `;
            }).join('');
        }
