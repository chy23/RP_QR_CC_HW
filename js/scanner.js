        // ==========================================
        // Tab 1: 掃描與統計 (Session-based)
        // ==========================================
        let currentStatSubject = '國語';

        function initScanner() {
            if(html5QrcodeScanner) return;
            // 提升掃描速度與範圍：
            // 1. 移除 qrbox，讓整個相機畫面都能進行掃描，不需要刻意瞄準中心框框。
            // 2. 請求較高解析度 (720p以上)，讓鏡頭拉高也能清晰辨識，免去一直抬高抬低手機的動作。
            html5QrcodeScanner = new Html5QrcodeScanner("reader", { 
                fps: 15, 
                videoConstraints: {
                    facingMode: "environment",
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                    advanced: [{ focusMode: "continuous" }]
                },
                formatsToSupport: (typeof Html5QrcodeSupportedFormats !== 'undefined') ? [Html5QrcodeSupportedFormats.QR_CODE] : undefined,
                experimentalFeatures: {
                    useBarCodeDetectorIfSupported: true
                }
            }, false);
            html5QrcodeScanner.render((qrText) => {
                processScan(qrText);
            }, (error) => {
                // Ignore errors
            });
            const statusEl = document.getElementById('scan-status');
            if (statusEl) statusEl.innerText = '掃描器啟動中...';
        }

        function stopScanner() {
            if(html5QrcodeScanner) {
                html5QrcodeScanner.clear();
                html5QrcodeScanner = null;
                const statusEl = document.getElementById('scan-status');
                if (statusEl) statusEl.innerText = '掃描器已暫停';
            }
        }
        let scanSession = { active: false, dateStr: '', tasks: [], records: [] };


        function copyGasCode(btn) {
            const code = document.getElementById('gas-code-block').innerText;
            navigator.clipboard.writeText(code).then(() => {
                const originalText = btn.innerText;
                btn.innerText = '✅ 已複製！';
                btn.classList.add('bg-green-500', 'hover:bg-green-600');
                btn.classList.remove('bg-blue-500', 'hover:bg-blue-600');
                setTimeout(() => {
                    btn.innerText = originalText;
                    btn.classList.remove('bg-green-500', 'hover:bg-green-600');
                    btn.classList.add('bg-blue-500', 'hover:bg-blue-600');
                }, 2000);
            });
        }
        
        // --- Date & Late Status Verification Helpers ---
        function parseDateToEndOfDay(dStr, fallbackYear) {
            if (!dStr) return null;
            const raw = dStr.toString().trim();
            // 1. 先檢驗完整的 YYYY-MM-DD 或 YYYY/MM/DD
            const mYMD = raw.match(/^(20\d{2})[-\/](\d{1,2})[-\/](\d{1,2})/);
            if (mYMD) {
                const m = parseInt(mYMD[2], 10);
                const d = parseInt(mYMD[3], 10);
                if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                    return new Date(parseInt(mYMD[1], 10), m - 1, d, 23, 59, 59, 999);
                }
            }
            // 2. 嚴格防止把「1-5」「1-10」「p.1-5」「10-12」等作業頁數/課次範圍誤判為 1月5日
            if (/^[pP]?\d+\s*[-~～至到]\s*\d+/.test(raw) && !raw.includes('/') && !raw.includes('月')) {
                return null;
            }
            // 3. 僅當原始字串包含明確日期符號（斜線 / 或「月」）時，才允許解析為 M/D 格式
            if (raw.includes('/') || raw.includes('月')) {
                const s = raw.replace(/\//g, '-').replace(/月/g, '-').replace(/日/g, '');
                const mMD = s.match(/(\d{1,2})-(\d{1,2})/);
                if (mMD) {
                    const m = parseInt(mMD[1], 10);
                    const d = parseInt(mMD[2], 10);
                    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                        const y = fallbackYear || new Date().getFullYear();
                        return new Date(y, m - 1, d, 23, 59, 59, 999);
                    }
                }
            }
            return null;
        }

        function parseScanDateTime(tsStr) {
            if (!tsStr) return null;
            let s = tsStr.toString().trim().replace(/\[遲交\]|\[已繳交\]|遲交|已交|已繳交/g, "").trim();
            s = s.replace(/\//g, "-");
            if (s.includes("T")) {
                const d = new Date(s);
                if (!isNaN(d.getTime())) return d;
            }
            const mYMDTime = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})/);
            if (mYMDTime) {
                return new Date(parseInt(mYMDTime[1], 10), parseInt(mYMDTime[2], 10) - 1, parseInt(mYMDTime[3], 10), parseInt(mYMDTime[4], 10), parseInt(mYMDTime[5], 10));
            }
            const mMDTime = s.match(/(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})/);
            if (mMDTime) {
                const y = new Date().getFullYear();
                return new Date(y, parseInt(mMDTime[1], 10) - 1, parseInt(mMDTime[2], 10), parseInt(mMDTime[3], 10), parseInt(mMDTime[4], 10));
            }
            const mYMD = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
            if (mYMD) {
                return new Date(parseInt(mYMD[1], 10), parseInt(mYMD[2], 10) - 1, parseInt(mYMD[3], 10), 0, 0, 0);
            }
            const mMD = s.match(/(\d{1,2})-(\d{1,2})/);
            if (mMD) {
                const y = new Date().getFullYear();
                return new Date(y, parseInt(mMD[1], 10) - 1, parseInt(mMD[2], 10), 0, 0, 0);
            }
            return null;
        }

        function isLateCheck(scanTimeStr, dueDateStr) {
            if (!scanTimeStr || !dueDateStr) return false;
            const sStr = scanTimeStr.toString().trim();
            if (sStr.includes("遲交") || sStr.toLowerCase().includes("late")) return true;
            const sc = parseScanDateTime(sStr);
            const dl = parseDateToEndOfDay(dueDateStr, sc ? sc.getFullYear() : undefined);
            if (sc && dl) {
                return sc.getTime() > dl.getTime();
            }
            return false;
        }
        window.parseDateToEndOfDay = parseDateToEndOfDay;
        window.parseScanDateTime = parseScanDateTime;
        window.isLateCheck = isLateCheck;

        // --- Google Sheets Sync Logic ---
        // (gasUrl and sheetUrl are dynamically managed via db.js window accessors)
        
        // Wait for DOM
        setTimeout(() => {
            const el = document.getElementById('global-gas-url') || document.getElementById('gas-url');
            if(el && !el.value) el.value = window.gasUrl || '';
            const elSheet = document.getElementById('sheet-url');
            if(elSheet && !elSheet.value) elSheet.value = window.sheetUrl || '';
        }, 500);

        
        function saveSheetUrl() {
            let url = document.getElementById('sheet-url').value.trim();
            if (url && url.includes('/edit')) {
                url = url.split('/edit')[0] + '/htmlembed?widget=true&headers=false';
            }
            appConfig.sheetUrl = url; saveAppConfig(); syncStudentsToGas();
            sheetUrl = url;
            document.getElementById('sheet-status').innerHTML = '<span class="text-green-600">✅ 網址已儲存！</span>';
            setTimeout(() => { document.getElementById('sheet-status').innerHTML = ''; }, 3000);
            renderSheetIframe();
        }
        
        function renderSheetIframe() {
            const container = document.getElementById('sheet-iframe-container');
            if (!container) return;
            if (sheetUrl) {
                container.innerHTML = `<iframe src="${sheetUrl}" class="w-full h-full border-0"></iframe>`;
            } else {
                container.innerHTML = `請先在「0. 資料建置」中設定 Google 試算表共用網址。`;
            }
        }

        

        function testGasUrl() {
            const gasInput = document.getElementById('global-gas-url') || document.getElementById('gas-url');
            if (!gasUrl && gasInput && gasInput.value.trim()) {
                window.gasUrl = gasInput.value.trim();
            }
            if(!gasUrl) {
                showAlert('提示', '請先填寫並儲存網址！'); return;
            }
            document.getElementById('gas-status').innerHTML = '<span class="text-blue-600">測試連線中...</span>';
            fetch(gasUrl, {
                method: 'POST',
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({ classPrefix: getActiveClassPrefix(), action: 'ping' })
            }).then(res => res.json())
              .then(data => {
                  if(data.status === 'success') {
                      document.getElementById('gas-status').innerHTML = '<span class="text-green-600">✅ 連線成功！試算表可正常接收資料。</span>';
                  } else {
                      document.getElementById('gas-status').innerHTML = '<span class="text-red-600">❌ 連線失敗：' + JSON.stringify(data) + '</span>';
                  }
              }).catch(err => {
                  document.getElementById('gas-status').innerHTML = '<span class="text-red-600">❌ 網路錯誤，請確保網址正確且 GAS 權限設為「所有人」。</span>';
              });
        }

        // ==========================================
        // 教室離線防斷線機制 (Offline Queue & Automatic Resync Engine)
        // ==========================================
        const OFFLINE_SYNC_QUEUE_KEY = 'rp_offline_sync_queue';
        let isFlushingOfflineQueue = false;

        function getOfflineQueue() {
            try {
                const raw = localStorage.getItem(OFFLINE_SYNC_QUEUE_KEY);
                return raw ? JSON.parse(raw) : [];
            } catch (e) {
                console.error('Failed to parse offline sync queue:', e);
                return [];
            }
        }

        function saveOfflineQueue(queue) {
            try {
                localStorage.setItem(OFFLINE_SYNC_QUEUE_KEY, JSON.stringify(queue || []));
            } catch (e) {
                console.error('Failed to save offline sync queue:', e);
            }
        }

        function updateSyncStatusBadge(state, count = 0) {
            const badge = document.getElementById('header-sync-badge');
            if (!badge) return;

            const gasInput = document.getElementById('global-gas-url') || document.getElementById('gas-url');
            const curGas = (window.gasUrl || (gasInput ? gasInput.value.trim() : '') || (typeof appConfig !== 'undefined' && appConfig.gasUrl));
            if (!curGas) {
                badge.classList.add('hidden');
                badge.classList.remove('inline-flex');
                return;
            }

            badge.classList.remove('hidden');
            badge.classList.add('inline-flex');

            if (state === 'offline' || count > 0) {
                badge.className = 'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-all active:scale-95 border bg-amber-50 text-amber-800 border-amber-300 shadow-xs';
                badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span><span>離線中 (${count} 筆待同步) 點擊補傳</span>`;
                badge.title = `目前離線或網路中斷，有 ${count} 筆清點紀錄已暫存本機，點擊可立即連線補傳`;
            } else if (state === 'syncing') {
                badge.className = 'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-all active:scale-95 border bg-blue-50 text-blue-700 border-blue-200';
                badge.innerHTML = `<svg class="animate-spin w-3 h-3 text-blue-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg><span>同步補傳中...</span>`;
                badge.title = '正在將紀錄補傳至 Google 試算表...';
            } else if (state === 'error') {
                badge.className = 'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-all active:scale-95 border bg-rose-50 text-rose-700 border-rose-200';
                badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-rose-500"></span><span>同步失敗 (點擊重試)</span>`;
                badge.title = '上次嘗試補傳雲端失敗，點擊重新嘗試連線';
            } else {
                badge.className = 'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-all active:scale-95 border bg-emerald-50 text-emerald-700 border-emerald-200/80';
                badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span><span>雲端已同步</span>`;
                badge.title = '雲端試算表連線正常，所有清點紀錄已即時同步（點擊可測試連線）';
            }
        }

        async function handleSyncBadgeClick() {
            const queue = getOfflineQueue();
            if (isFlushingOfflineQueue) {
                if (typeof showToast === 'function') showToast('正在與雲端試算表同步中，請稍候...', 'info');
                return;
            }
            if (queue.length > 0) {
                if (typeof showToast === 'function') showToast(`發現 ${queue.length} 筆待同步紀錄，立即為您補傳至雲端試算表...`, 'info');
                await flushOfflineSyncQueue(true);
            } else {
                const gasInput = document.getElementById('global-gas-url') || document.getElementById('gas-url');
                const curGas = (window.gasUrl || (gasInput ? gasInput.value.trim() : '') || (typeof appConfig !== 'undefined' && appConfig.gasUrl));
                if (!curGas) {
                    showAlert('提示', '尚未設定 Google Apps Script 試算表網址，請先至「0. 資料建置」設定！');
                    return;
                }
                updateSyncStatusBadge('syncing');
                try {
                    const res = await fetch(curGas, {
                        method: 'POST',
                        headers: { "Content-Type": "text/plain;charset=utf-8" },
                        body: JSON.stringify({ classPrefix: getActiveClassPrefix(), action: 'ping' })
                    });
                    const data = await res.json();
                    if (data && data.status === 'success') {
                        updateSyncStatusBadge('synced');
                        if (typeof showToast === 'function') showToast('✅ 雲端試算表連線正常，所有紀錄皆已即時同步！', 'success');
                    } else {
                        updateSyncStatusBadge('error');
                        showAlert('連線異常', '試算表回應異常：' + JSON.stringify(data));
                    }
                } catch (err) {
                    updateSyncStatusBadge('error');
                    showAlert('連線失敗', '無法連接 Google 試算表，請確認網路連線或 GAS 權限是否設定為「所有人」。\n' + (err.message || String(err)));
                }
            }
        }

        async function flushOfflineSyncQueue(isManual = false) {
            const gasInput = document.getElementById('global-gas-url') || document.getElementById('gas-url');
            if (!gasUrl && gasInput && gasInput.value.trim()) window.gasUrl = gasInput.value.trim();
            if (!gasUrl) {
                updateSyncStatusBadge('synced');
                return;
            }

            if (!navigator.onLine) {
                const qCount = getOfflineQueue().length;
                updateSyncStatusBadge('offline', qCount);
                if (isManual) {
                    showAlert('目前處於離線狀態', `裝置目前無網路連線。共有 ${qCount} 筆清點紀錄已安全暫存於本機，待連上網路時系統將自動補傳！`);
                }
                return;
            }

            syncToGoogleSheets([]);
        }

        function syncToGoogleSheets(newRecordsArray) {
            const gasInput = document.getElementById('global-gas-url') || document.getElementById('gas-url');
            if (!gasUrl && gasInput && gasInput.value.trim()) window.gasUrl = gasInput.value.trim();
            if (!gasUrl) return;
            
            // 1. Prepare delta records
            const deltaPayload = (newRecordsArray || []).map(r => {
                const student = db.students.find(s => s.id === r.studentId);
                const task = db.tasks.find(t => t.id === r.taskId);
                
                let recStatus = '已繳交';
                const taskDateStr = getTaskDate(r.taskId, r.noticeName);
                const deadlineStr = (task && task.deadline) ? task.deadline : taskDateStr;

                const rawTs = (r.timestamp || r.fullTimestamp || '').toString().trim();
                const statusName = getLeaveName(r.manualStatus) || (r.manualStatus ? r.manualStatus.toString() : '');
                const isMakeUp = statusName.includes('請假補交') || statusName.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');

                let finalTs = r.timestamp || r.fullTimestamp;
                if (isMakeUp) {
                    recStatus = '請假補交';
                    let tsOnly = rawTs.replace(/\[?請假補交\]?/g, '').replace(/\[?請假補繳交\]?/g, '').trim();
                    if (!tsOnly && r.fullTimestamp) {
                        const fDate = new Date(r.fullTimestamp);
                        if (!isNaN(fDate.getTime())) {
                            tsOnly = `${fDate.getMonth()+1}/${fDate.getDate()} ${fDate.getHours().toString().padStart(2,'0')}:${fDate.getMinutes().toString().padStart(2,'0')}`;
                        }
                    }
                    if (!tsOnly) {
                        const now = new Date();
                        tsOnly = `${now.getMonth()+1}/${now.getDate()} ${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
                    }
                    finalTs = `[請假補交] ${tsOnly}`;
                } else if (r.manualStatus === 'late') {
                    recStatus = '遲交';
                } else if (r.manualStatus === 'ontime') {
                    recStatus = '已繳交';
                } else if (r.manualStatus === 'missing') {
                    recStatus = (task && task.subject === '聯絡簿') ? '沒帶' : '缺交';
                } else if (isLeaveStatus(r.manualStatus) || ['事假', '病假', '公假', '喪假', '曠課', '遲到', '其他'].includes(r.manualStatus)) {
                    recStatus = getLeaveName(r.manualStatus) || r.manualStatus;
                } else if (r.manualStatus === 'late' || (r.timestamp && r.timestamp.includes('[遲交]')) || (r.fullTimestamp && r.fullTimestamp.includes('[遲交]'))) {
                    recStatus = '遲交';
                }

                return {
                    timestamp: finalTs,
                    className: (() => {
                        const cls = appConfig.classes.find(c => c.id === appConfig.activeClassId);
                        return cls ? cls.label : '';
                    })(),
                    studentName: student ? student.name : '未知學生',
                    subject: task ? task.subject : '',
                    taskName: task ? task.name : '未知作業',
                    range: r.noticeName || '',
                    status: recStatus
                };
            });

            // 2. 存入離線佇列 (Offline Queue)
            let queue = getOfflineQueue();
            if (deltaPayload.length > 0) {
                queue.push(...deltaPayload);
                saveOfflineQueue(queue);
            }

            // 3. 離線防護：若斷網則保留佇列並更新頂部徽章提示
            if (!navigator.onLine) {
                console.warn('目前離線中，已將紀錄暫存至本機佇列 (共 ' + queue.length + ' 筆)');
                updateSyncStatusBadge('offline', queue.length);
                return;
            }
            
            // 4. Prepare FULL 2D tables for exactly matching web view
            const fullSyncData = [];
            const allSubjectKeys = {};
            const subjects = getSubjects();
            subjects.forEach(sub => {
                const tasksInSub = db.tasks.filter(t => t.subject === sub);
                let uniqueTaskKeys = []; 
                tasksInSub.forEach(t => {
                    const hasBaseRecords = db.records.some(r => r.taskId === t.id && !r.noticeName);
                    const hasSubRecords = db.records.some(r => r.taskId === t.id && r.noticeName);
                    const hasSubRanges = (db.ranges || []).some(r => r.taskId === t.id && r.noticeName);
                    if (hasBaseRecords || (!hasSubRecords && !hasSubRanges)) {
                        uniqueTaskKeys.push({ taskId: t.id, noticeName: '', label: `${t.name}` });
                    }
                });
                if (db.ranges) {
                    db.ranges.forEach(r => {
                        if (r.noticeName) {
                            const t = tasksInSub.find(t => t.id === r.taskId);
                            if (t) {
                                const exists = uniqueTaskKeys.find(k => k.taskId === r.taskId && k.noticeName === r.noticeName);
                                if (!exists) {
                                    uniqueTaskKeys.push({ taskId: t.id, noticeName: r.noticeName, label: t.name });
                                }
                            }
                        }
                    });
                }
                db.records.forEach(r => {
                    if(r.noticeName) {
                        const t = tasksInSub.find(t => t.id === r.taskId);
                        if(t) {
                            const exists = uniqueTaskKeys.find(k => k.taskId === r.taskId && k.noticeName === r.noticeName);
                            if(!exists) {
                                uniqueTaskKeys.push({ taskId: t.id, noticeName: r.noticeName, label: t.name });
                            }
                        }
                    }
                });

                
                // 過濾條件：已經登記過的作業才匯出 (有設定範圍或日期，或者有學生繳交紀錄)
                uniqueTaskKeys = uniqueTaskKeys.filter(k => {
                    const hasRange = (db.ranges || []).some(r => r.taskId === k.taskId && r.noticeName === k.noticeName && (r.range || r.date));
                    const hasRecords = (db.records || []).some(r => r.taskId === k.taskId && r.noticeName === k.noticeName);
                    return hasRange || hasRecords;
                });
                allSubjectKeys[sub] = uniqueTaskKeys;

                if (uniqueTaskKeys.length === 0) return;
                const aoa = [];
                const rowTask = ['作業名稱'];
                const rowDate = ['應繳交日期'];
                const rowRange = ['姓名 \ 範圍'];
                uniqueTaskKeys.forEach(k => {
                    rowTask.push(k.label);
                    rowDate.push(getTaskDate(k.taskId, k.noticeName) || new Date().toISOString().split('T')[0]);
                    rowRange.push(getTaskRange(k.taskId, k.noticeName) || '');
                });
                aoa.push(rowTask);
                aoa.push(rowDate);
                aoa.push(rowRange);
                db.students.forEach(s => {
                    const row = [s.name];
                    uniqueTaskKeys.forEach(k => {
                        const record = db.records.find(r => r.studentId === s.id && r.taskId === k.taskId && (r.noticeName || '') === (k.noticeName || ''));
                        const loopTaskDef = db.tasks.find(t => t.id === k.taskId);
                        const loopMissingText = (loopTaskDef && loopTaskDef.subject === '聯絡簿') ? '沒帶' : '缺交';
                        let cellValue = loopMissingText;
                        if (record) {
                            const rawTs = (record.timestamp || '').toString().trim();
                            const statusName = getLeaveName(record.manualStatus) || (record.manualStatus ? record.manualStatus.toString() : '');
                            const isMakeUp = statusName.includes('請假補交') || statusName.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');

                            if (isMakeUp) {
                                let tsOnly = rawTs.replace(/\[?請假補交\]?/g, '').replace(/\[?請假補繳交\]?/g, '').trim();
                                if (!tsOnly && record.fullTimestamp) {
                                    const fDate = new Date(record.fullTimestamp);
                                    if (!isNaN(fDate.getTime())) {
                                        tsOnly = `${fDate.getMonth()+1}/${fDate.getDate()} ${fDate.getHours().toString().padStart(2,'0')}:${fDate.getMinutes().toString().padStart(2,'0')}`;
                                    }
                                }
                                if (!tsOnly) {
                                    const now = new Date();
                                    tsOnly = `${now.getMonth()+1}/${now.getDate()} ${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
                                }
                                cellValue = `[請假補交] ${tsOnly}`;
                            } else if (isLeaveStatus(record.manualStatus) || record.manualStatus === '其他假別' || ['事假', '病假', '公假', '喪假', '曠課', '遲到', '其他', '請假', '免交'].includes(record.manualStatus)) {
                                cellValue = getLeaveName(record.manualStatus) || record.manualStatus || '請假';
                            } else if (record.manualStatus === 'missing') {
                                cellValue = loopMissingText;
                            } else if (/^1970[-\/]/.test(rawTs)) {
                                // 自動修復曾被舊版 1970-01-01T00:00:00 覆寫之請假資料
                                cellValue = isLeaveStatus(record.manualStatus) ? (getLeaveName(record.manualStatus) || '請假') : '請假';
                            } else {
                                let isLate = false;
                                const hasLateTag = rawTs.includes('[遲交]') || (record.fullTimestamp && record.fullTimestamp.includes('[遲交]'));
                                if (hasLateTag || record.manualStatus === 'late') {
                                    isLate = true;
                                } else if (record.manualStatus === 'ontime') {
                                    isLate = false;
                                }
                                
                                if (isLate) {
                                    cellValue = `[遲交] ${rawTs.replace(/\[遲交\]/g, '').trim()}`;
                                } else {
                                    cellValue = rawTs.replace(/\[遲交\]/g, '').trim();
                                }
                            }
                        }
                        row.push(cellValue);
                    });
                    aoa.push(row);
                });
                const sheetName = sub; // 直接使用科目名稱，不再附加上班級後綴
                fullSyncData.push({ name: sheetName, data: aoa });
            });
            
            // ======= 產生統計報表 =======
            const statsAoa = [];
            const statHeaders = ['姓名'];
            const statsFuncs = []; // Array of functions to calculate each column for a student
            const leavesToExempt = ['事假', '病假', '公假', '喪假', '曠課', '其他'];

            subjects.forEach(sub => {
                const keys = allSubjectKeys[sub] || [];
                if (keys.length === 0) return;
                
                // Group keys by taskId for sub-task stats
                const tasksGrouped = {};
                keys.forEach(k => {
                    if(!tasksGrouped[k.taskId]) tasksGrouped[k.taskId] = { label: k.label, keys: [] };
                    tasksGrouped[k.taskId].keys.push(k);
                });

                // Function to generate stats for a set of keys
                const addStatColumns = (prefix, targetKeys, showLeaveStats = false) => {
                    statHeaders.push(`${prefix}_繳交率`);
                    statHeaders.push(`${prefix}_準時率`);
                    statHeaders.push(`${prefix}_缺交率`);
                    if (showLeaveStats) {
                        statHeaders.push(`${prefix}_事假率`);
                        statHeaders.push(`${prefix}_病假率`);
                        statHeaders.push(`${prefix}_公假率`);
                        statHeaders.push(`${prefix}_喪假率`);
                        statHeaders.push(`${prefix}_遲到率`);
                        statHeaders.push(`${prefix}_曠課率`);
                        statHeaders.push(`${prefix}_其他率`);
                    }

                    statsFuncs.push((studentId) => {
                        const student = db.students.find(s => s.id === studentId);
                        const studentCreatedAt = student ? (student.createdAt || 0) : 0;
                        
                        let totalAssigned = 0;
                        let onTime = 0;
                        let late = 0;
                        let missing = 0;
                        
                        let leaveCounts = {
                            '事假': 0, '病假': 0, '公假': 0, 
                            '喪假': 0, '遲到': 0, '曠課': 0, '其他': 0
                        };
                        let exemptLeaves = 0;

                        targetKeys.forEach(k => {
                            // Find the time this session was recorded
                            const sessionRecords = db.records.filter(r => r.taskId === k.taskId && r.noticeName === k.noticeName);
                            let sessionTime = 0;
                            if (sessionRecords.length > 0) {
                                let minTime = Infinity;
                                for(const r of sessionRecords) {
                                    let t = 0;
                                    if (r.fullTimestamp) {
                                        t = new Date(r.fullTimestamp).getTime();
                                    } else {
                                        let scanDate = (r.timestamp.includes('T') || r.timestamp.includes('-')) ? new Date(r.timestamp) : new Date();
                                        t = scanDate.getTime();
                                    }
                                    if (t && !isNaN(t) && t < minTime) minTime = t;
                                }
                                sessionTime = minTime === Infinity ? 0 : minTime;
                            }
                            
                            // 轉學生防呆：如果這項作業的登記時間「早於」這個學生被加進系統的時間，該生不計入這項作業的應交名單
                            if (sessionTime > 0 && studentCreatedAt > 0 && sessionTime < studentCreatedAt) {
                                return; // Skip this task for this student
                            }
                            
                            totalAssigned++;

                            const r = db.records.find(rec => rec.studentId === studentId && rec.taskId === k.taskId && (rec.noticeName || '') === (k.noticeName || ''));
                            if (r) {
                                const rawTs = (r.timestamp || r.fullTimestamp || '').toString().trim();
                                const statusName = getLeaveName(r.manualStatus) || (r.manualStatus ? r.manualStatus.toString() : '');
                                const isMakeUp = statusName.includes('請假補交') || statusName.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');

                                if (isMakeUp) {
                                    onTime++; // 請假補交視為準時繳交
                                    if (leaveCounts['請假補交'] === undefined) leaveCounts['請假補交'] = 0;
                                    leaveCounts['請假補交']++;
                                } else if (isLeaveStatus(r.manualStatus) || r.manualStatus === '其他假別' || leavesToExempt.includes(r.manualStatus)) {
                                    const lName = getLeaveName(r.manualStatus) || r.manualStatus;
                                    if (leaveCounts[lName] === undefined) leaveCounts[lName] = 0;
                                    leaveCounts[lName]++;
                                    
                                    if (lName === '遲到') {
                                        onTime++; // 遲到算有交
                                    } else if (lName === '曠課') {
                                        missing++;
                                    } else if (lName.includes('補交') || lName.includes('繳交')) {
                                        onTime++; // 將補交類 (請假補交、一般補交等) 算在準時繳交中
                                    } else {
                                        exemptLeaves++; // 其餘假別 (病假、事假等) 免計入分母
                                    }
                                } else {
                                    const isRecLate = (r.manualStatus === 'late') ||
                                                      (r.timestamp && r.timestamp.includes('[遲交]')) ||
                                                      (r.fullTimestamp && r.fullTimestamp.includes('[遲交]'));

                                    if (isRecLate && r.manualStatus !== 'ontime') {
                                        late++;
                                    } else if (r.manualStatus === 'missing') {
                                        missing++;
                                    } else {
                                        onTime++;
                                    }
                                }
                            } else {
                                missing++;
                            }
                        });

                        const effectiveTotal = Math.max(0, totalAssigned - exemptLeaves);
                        const formatPct = (num, den) => den === 0 ? '-' : (Math.round((num / den) * 1000) / 10) + '%';
                        
                        const submittedRate = formatPct(onTime + late, effectiveTotal);
                        const onTimeRate = formatPct(onTime, effectiveTotal);
                        const missingRate = formatPct(missing, effectiveTotal);
                        
                        const res = [submittedRate, onTimeRate, missingRate];
                        
                        if (showLeaveStats) {
                            res.push(formatPct(leaveCounts['事假'] || 0, totalAssigned));
                            res.push(formatPct(leaveCounts['病假'] || 0, totalAssigned));
                            res.push(formatPct(leaveCounts['公假'] || 0, totalAssigned));
                            res.push(formatPct(leaveCounts['喪假'] || 0, totalAssigned));
                            res.push(formatPct(leaveCounts['遲到'] || 0, totalAssigned));
                            res.push(formatPct(leaveCounts['曠課'] || 0, totalAssigned));
                            res.push(formatPct(leaveCounts['其他'] || 0, totalAssigned));
                        }
                        
                        return res;
                    });
                };

                const showLeaveStats = (sub === '聯絡簿');
                addStatColumns(`${sub}整體`, keys, showLeaveStats);
                
                for (const tId in tasksGrouped) {
                    if (Object.keys(tasksGrouped).length > 1 || showLeaveStats) {
                        addStatColumns(`${sub}_${tasksGrouped[tId].label}`, tasksGrouped[tId].keys, showLeaveStats);
                    }
                }
            });

            statsAoa.push(statHeaders);
            db.students.forEach(s => {
                let row = [s.name];
                statsFuncs.forEach(func => {
                    row = row.concat(func(s.id));
                });
                statsAoa.push(row);
            });
            
            if (statsAoa.length > 1 && statsAoa[0].length > 1) {
                fullSyncData.push({ name: '統計報表', data: statsAoa });
            }
            // ============================

            updateSyncStatusBadge('syncing');
            isFlushingOfflineQueue = true;
            const authSec = (typeof getGasAuthSecret === 'function') ? getGasAuthSecret() : ((typeof appConfig !== 'undefined' && appConfig.gasSecret) || localStorage.getItem('gas_auth_secret') || '');
            fetch(gasUrl, {
                method: 'POST',
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({
                    classPrefix: getActiveClassPrefix(),
                    action: 'full_sync',
                    records: queue,
                    sheets: fullSyncData,
                    authSecret: authSec,
                    deviceId: (typeof getDeviceId === 'function') ? getDeviceId() : '',
                    deviceLabel: (typeof getDeviceLabel === 'function') ? getDeviceLabel() : ''
                })
            }).then(res => res.json()).then(data => {
                isFlushingOfflineQueue = false;
                if (data && data.status === 'success') {
                    const count = queue.length;
                    saveOfflineQueue([]);
                    updateSyncStatusBadge('synced');
                    if (typeof markCloudSynced === 'function') {
                        markCloudSynced(
                            data.lastDeviceInfo || { deviceId: (typeof getDeviceId === 'function' ? getDeviceId() : ''), timestamp: Date.now() },
                            data.serverTime || Date.now()
                        );
                    }
                    if (count > 0 && typeof showToast === 'function') {
                        showToast(`✅ 雲端同步完成！已成功送出 ${count} 筆清點紀錄至試算表。`, 'success');
                    }
                } else {
                    console.error("GAS Sync Response Error:", data);
                    updateSyncStatusBadge('offline', queue.length);
                }
            }).catch(err => {
                isFlushingOfflineQueue = false;
                console.error("GAS Sync Error:", err);
                updateSyncStatusBadge('offline', queue.length);
            });
        }

        
        function updateContactBookRange() {
            const dateVal = document.getElementById('scan-session-date').value;
            if (!dateVal) return;
            const contactTask = db.tasks.find(t => t.name === '聯絡簿' && t.type === 'fixed');
            if (contactTask) {
                const input = document.getElementById(`range-input-${contactTask.id}`);
                const cb = document.querySelector(`.scan-task-checkbox[value="${contactTask.id}"]`);
                if (input && cb && cb.checked) {
                    input.value = dateVal.replace(/-/g, '/');
                    const floatingInput = document.getElementById(`floating-range-input-${contactTask.id}`);
                    if (floatingInput) floatingInput.value = input.value;
                }
            }
        }

        function handleTaskCheckboxChange(cb, taskId, taskName, taskType) {
            const input = document.getElementById(`range-input-${taskId}`);
            if (cb.checked) {
                input.style.display = 'block';
                updateContactBookRange();
            } else {
                input.style.display = 'none';
                updateContactBookRange();
            }
            updateSelectedTasksPreviewUI();
        }

        // ==========================================
        // 待掃描作業預覽小對話框與即時統計模組
        // ==========================================
        function getSelectedTasksList() {
            const checkboxes = document.querySelectorAll('.scan-task-checkbox:checked');
            return Array.from(checkboxes).map(cb => {
                const taskDef = db.tasks.find(t => t.id === cb.value);
                const rangeInput = document.getElementById(`range-input-${cb.value}`);
                const rangeVal = rangeInput ? rangeInput.value.trim() : '';
                return {
                    id: cb.value,
                    name: taskDef ? taskDef.name : cb.value,
                    subject: taskDef ? taskDef.subject : '作業',
                    type: taskDef ? taskDef.type : 'custom',
                    range: rangeVal
                };
            });
        }

        let isFloatingTasksMinimized = false;
        let lastRenderedTaskIds = '';

        function onFloatingRangeInput(taskId, val) {
            const mainInput = document.getElementById(`range-input-${taskId}`);
            if (mainInput) {
                mainInput.value = val;
            }
        }

        function onMainRangeInput(taskId, val) {
            const floatingInput = document.getElementById(`floating-range-input-${taskId}`);
            if (floatingInput && floatingInput !== document.activeElement) {
                floatingInput.value = val;
            }
        }

        function minimizeFloatingTasks() {
            isFloatingTasksMinimized = true;
            updateSelectedTasksPreviewUI();
        }

        function expandFloatingTasks() {
            isFloatingTasksMinimized = false;
            updateSelectedTasksPreviewUI();
        }

        function toggleFloatingTasks() {
            isFloatingTasksMinimized = !isFloatingTasksMinimized;
            updateSelectedTasksPreviewUI();
        }

        function updateSelectedTasksPreviewUI() {
            const selected = getSelectedTasksList();
            const count = selected.length;
            
            // 1. 更新標題旁的徽章按鈕
            const countBadge = document.getElementById('selected-tasks-count-badge');
            if (countBadge) countBadge.innerText = count;
            
            const btnPreview = document.getElementById('btn-preview-selected-tasks');
            if (btnPreview) {
                if (count > 0) {
                    btnPreview.className = "text-xs bg-blue-600 hover:bg-blue-700 text-white font-bold px-2.5 py-0.5 rounded-full shadow-sm transition-all duration-150 active:scale-95 flex items-center gap-1 cursor-pointer";
                } else {
                    btnPreview.className = "text-xs bg-gray-100 hover:bg-blue-100 text-gray-600 hover:text-blue-700 font-bold px-2 py-0.5 rounded-full border border-gray-200 hover:border-blue-300 transition-all duration-150 active:scale-95 flex items-center gap-1 shadow-2xs cursor-pointer";
                }
            }
            
            // 2. 懸浮視窗 (自動懸浮在旁邊，不需點開，可即時修改備註)
            const floatingPanel = document.getElementById('floating-selected-tasks');
            const minimizedPill = document.getElementById('floating-selected-minimized-pill');
            const floatingCount = document.getElementById('floating-selected-count');
            const minCount = document.getElementById('minimized-selected-count');
            
            if (floatingCount) floatingCount.innerText = count;
            if (minCount) minCount.innerText = count;

            const tab1 = document.getElementById('tab-1');
            const scanSetupArea = document.getElementById('scan-setup-area');
            const isTab1Active = tab1 && tab1.classList.contains('active');
            const isSetupVisible = scanSetupArea && !scanSetupArea.classList.contains('hidden');

            if (count > 0 && isTab1Active && isSetupVisible) {
                if (isFloatingTasksMinimized) {
                    if (floatingPanel) floatingPanel.classList.add('hidden');
                    if (minimizedPill) minimizedPill.classList.remove('hidden');
                } else {
                    if (floatingPanel) floatingPanel.classList.remove('hidden');
                    if (minimizedPill) minimizedPill.classList.add('hidden');
                }
                renderFloatingSelectedTasksList(selected);
            } else {
                if (floatingPanel) floatingPanel.classList.add('hidden');
                if (minimizedPill) minimizedPill.classList.add('hidden');
                lastRenderedTaskIds = '';
            }
        }

        function renderFloatingSelectedTasksList(selected) {
            const currentTaskIds = selected.map(t => t.id).join(',');
            const listContainer = document.getElementById('floating-selected-list');
            if (!listContainer) return;

            if (currentTaskIds !== lastRenderedTaskIds) {
                lastRenderedTaskIds = currentTaskIds;
                listContainer.innerHTML = selected.map((t, idx) => {
                    const escapedRange = (t.range || '').replace(/"/g, '&quot;');
                    return `
                        <div class="bg-gray-50/90 hover:bg-blue-50/40 rounded-xl p-2.5 border border-gray-200 transition-colors shadow-2xs" data-task-id="${t.id}">
                            <div class="flex items-center justify-between mb-1.5">
                                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                    <span class="text-[11px] font-bold text-gray-400 font-mono">#${idx + 1}</span>
                                    <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">${t.subject}</span>
                                    <span class="font-bold text-gray-800 text-sm truncate">${t.name}</span>
                                </div>
                                <button type="button" onclick="uncheckScanTask('${t.id}')" class="text-gray-400 hover:text-red-600 hover:bg-red-50 p-1 rounded transition-all duration-150 active:scale-95 cursor-pointer flex-shrink-0" title="取消此作業勾選">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                                </button>
                            </div>
                            <div class="flex items-center gap-1.5">
                                <label class="text-xs text-gray-500 whitespace-nowrap font-medium flex-shrink-0">範圍/備註：</label>
                                <input type="text"
                                       id="floating-range-input-${t.id}"
                                       value="${escapedRange}"
                                       oninput="onFloatingRangeInput('${t.id}', this.value)"
                                       placeholder="例如：第一課 (選填)"
                                       class="flex-grow bg-white border border-gray-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-2.5 py-1 text-xs text-gray-800 shadow-2xs outline-none transition-all">
                            </div>
                        </div>
                    `;
                }).join('');
            } else {
                selected.forEach(t => {
                    const input = document.getElementById(`floating-range-input-${t.id}`);
                    if (input && input !== document.activeElement) {
                        input.value = t.range || '';
                    }
                });
            }
        }

        function uncheckScanTask(taskId) {
            const cb = document.querySelector(`.scan-task-checkbox[value="${taskId}"]`);
            if (cb) {
                cb.checked = false;
                handleTaskCheckboxChange(cb, taskId);
            }
            updateSelectedTasksPreviewUI();
        }

        function clearAllSelectedScanTasks() {
            const checkboxes = document.querySelectorAll('.scan-task-checkbox:checked');
            checkboxes.forEach(cb => {
                cb.checked = false;
                handleTaskCheckboxChange(cb, cb.value);
            });
            updateSelectedTasksPreviewUI();
            if (typeof showToast === 'function') {
                showToast('已清空所有勾選作業', 'info');
            }
        }

        window.getSelectedTasksList = getSelectedTasksList;
        window.updateSelectedTasksPreviewUI = updateSelectedTasksPreviewUI;
        window.onFloatingRangeInput = onFloatingRangeInput;
        window.onMainRangeInput = onMainRangeInput;
        window.minimizeFloatingTasks = minimizeFloatingTasks;
        window.expandFloatingTasks = expandFloatingTasks;
        window.toggleFloatingTasks = toggleFloatingTasks;
        window.uncheckScanTask = uncheckScanTask;
        window.clearAllSelectedScanTasks = clearAllSelectedScanTasks;

        function getTodayDateStr() {
            const tzoffset = (new Date()).getTimezoneOffset() * 60000;
            return (new Date(Date.now() - tzoffset)).toISOString().split('T')[0];
        }
        window.getTodayDateStr = getTodayDateStr;
        window._pageLoadDateStr = getTodayDateStr();
        window._pageLoadTimestamp = Date.now();

        function refreshBeforeScan() {
            try {
                const selected = getSelectedTasksList().map(t => ({
                    id: t.id,
                    range: (t.name === '聯絡簿' && t.type === 'fixed') ? getTodayDateStr().replace(/-/g, '/') : (t.range || '')
                }));
                sessionStorage.setItem('rp_pre_scan_state', JSON.stringify({
                    tab: 1,
                    tasks: selected,
                    refreshedAt: Date.now()
                }));
            } catch (e) {}
            window.location.reload();
        }
        window.refreshBeforeScan = refreshBeforeScan;

        async function restorePreScanRefreshState() {
            try {
                const raw = sessionStorage.getItem('rp_pre_scan_state');
                if (!raw) return;
                sessionStorage.removeItem('rp_pre_scan_state');
                const state = JSON.parse(raw);
                window._lastPreScanRefreshAt = state.refreshedAt || Date.now();
                const todayStr = getTodayDateStr();
                const dateInput = document.getElementById('scan-session-date');
                if (dateInput) {
                    dateInput.value = todayStr;
                }
                if (state.tab === 1 && typeof switchTab === 'function') {
                    switchTab(1);
                }

                const restoreSelectedTasks = () => {
                    if (Array.isArray(state.tasks)) {
                        state.tasks.forEach(item => {
                            const cb = document.querySelector(`.scan-task-checkbox[value="${item.id}"]`);
                            const input = document.getElementById(`range-input-${item.id}`);
                            const taskDef = (db.tasks || []).find(t => t.id === item.id);
                            if (cb) {
                                cb.checked = true;
                                if (input) {
                                    input.style.display = 'block';
                                    input.value = (taskDef && taskDef.name === '聯絡簿' && taskDef.type === 'fixed')
                                        ? todayStr.replace(/-/g, '/')
                                        : (item.range || '');
                                }
                            }
                        });
                        updateContactBookRange();
                        updateSelectedTasksPreviewUI();
                    }
                };

                const currentGasUrl = (typeof getGasUrl === 'function') ? getGasUrl() : (window.gasUrl || '');
                if (currentGasUrl) {
                    let syncOk = false;
                    let authErrorMsg = '';
                    try {
                        if (typeof showLoading === 'function') showLoading();
                        const loadingTextEl = document.getElementById('loading-text');
                        if (loadingTextEl) {
                            loadingTextEl.innerText = '正在同步雲端最新名單、作業與跨裝置紀錄...';
                        }

                        const authSec = (typeof getGasAuthSecret === 'function') ? getGasAuthSecret() : '';
                        const prefixVal = (typeof getActiveClassPrefix === 'function') ? getActiveClassPrefix() : '';

                        // 1. 同步雲端最新學生名單與作業項目 (get_students)
                        let ctrl = null;
                        let tId = null;
                        try {
                            if (typeof AbortController !== 'undefined') {
                                ctrl = new AbortController();
                                tId = setTimeout(() => ctrl.abort(), 10000);
                            }
                            const stuResp = await fetch(currentGasUrl, {
                                method: 'POST',
                                headers: { "Content-Type": "text/plain;charset=utf-8" },
                                signal: ctrl ? ctrl.signal : undefined,
                                body: JSON.stringify({
                                    action: 'get_students',
                                    classPrefix: prefixVal,
                                    authSecret: authSec
                                })
                            });
                            if (tId) clearTimeout(tId);
                            const stuData = await stuResp.json();
                            if (stuData && stuData.code === 'UNAUTHORIZED') {
                                authErrorMsg = stuData.message || 'API 通行暗碼驗證失敗！';
                            } else if (stuData && stuData.status === 'success') {
                                if (stuData.students && stuData.students.length > 0) {
                                    db.students = stuData.students;
                                }
                                if (stuData.config && stuData.config.tasks) {
                                    db.tasks = stuData.config.tasks;
                                }
                                if (stuData.config && stuData.config.classes && typeof appConfig !== 'undefined') {
                                    appConfig.classes = stuData.config.classes;
                                    if (!appConfig.activeClassId || !appConfig.classes.some(c => c.id === appConfig.activeClassId)) {
                                        appConfig.activeClassId = stuData.config.activeClassId || (appConfig.classes[0] ? appConfig.classes[0].id : null);
                                    }
                                    if (typeof saveAppConfig === 'function') saveAppConfig();
                                }
                                if (typeof saveData === 'function') saveData();
                                if (typeof initAllSelects === 'function') initAllSelects();
                                if (typeof renderClassManager === 'function') renderClassManager();
                                const noStuBanner = document.getElementById('no-students-banner');
                                if (noStuBanner && db.students && db.students.length > 0) {
                                    noStuBanner.classList.add('hidden');
                                }
                            }
                        } catch (stuErr) {
                            if (tId) clearTimeout(tId);
                            console.warn('Pre-scan get_students sync warning:', stuErr);
                        }

                        // 2. 拉取雲端最新掃描與請假紀錄 (pull_sync)，並更新跨裝置同步時間戳
                        if (!authErrorMsg && typeof syncFromGoogleSheets === 'function') {
                            const pullResult = await Promise.race([
                                syncFromGoogleSheets(true),
                                new Promise((resolve) => setTimeout(() => resolve(false), 12000))
                            ]);
                            syncOk = !!pullResult;
                        }
                    } finally {
                        if (typeof hideLoading === 'function') hideLoading();
                    }

                    // 還原日期與勾選作業（在同步完最新作業清單後還原，避免被覆蓋）
                    if (dateInput) dateInput.value = todayStr;
                    restoreSelectedTasks();
                    if (typeof updateHeaderClassInfo === 'function') updateHeaderClassInfo();

                    if (authErrorMsg) {
                        if (typeof showAlert === 'function') showAlert('雲端同步失敗', authErrorMsg);
                    } else if (typeof showToast === 'function') {
                        if (syncOk) {
                            showToast(`✅ 已重整並完成雲端同步！日期已更新為今日 (${todayStr})，名單與紀錄皆為最新`, 'success');
                        } else {
                            showToast(`⚠️ 已更新為今日 (${todayStr})，但雲端同步逾時或失敗，請檢查網路狀態`, 'warning');
                        }
                    }
                } else {
                    restoreSelectedTasks();
                    if (typeof showToast === 'function') {
                        setTimeout(() => {
                            showToast(`✅ 已重整更新！掃描日期已同步為今日 (${todayStr})`, 'success');
                        }, 300);
                    }
                }
            } catch (e) {
                console.warn('restorePreScanRefreshState error:', e);
                if (typeof hideLoading === 'function') hideLoading();
            }
        }
        window.restorePreScanRefreshState = restorePreScanRefreshState;

        function initScanSessionDropdown() {
            const container = document.getElementById('scan-session-tasks');
            if(!container) return;
            container.innerHTML = '';
            db.tasks.forEach(t => {
                const row = document.createElement('div');
                // Always use flex-col because this component is inside a narrow sidebar (col-span-1)
                row.className = "flex flex-col hover:bg-blue-50 p-2 rounded w-full border-b last:border-0 transition-colors gap-2";
                row.innerHTML = `
                    <label class="flex items-center space-x-3 cursor-pointer w-full">
                        <input type="checkbox" value="${t.id}" class="scan-task-checkbox flex-shrink-0 h-5 w-5 cursor-pointer rounded text-blue-600" onchange="handleTaskCheckboxChange(this, '${t.id}', '${t.name}', '${t.type}')"> 
                        <span class="text-base font-semibold text-gray-700 select-none leading-tight" title="${t.name}">[${t.subject}] ${t.name}</span>
                    </label>
                    <input type="text" id="range-input-${t.id}" class="border p-2 rounded text-sm w-full shadow-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500" style="display: none;" placeholder="範圍/備註 (選填)" oninput="onMainRangeInput('${t.id}', this.value)">
                `;
                container.appendChild(row);
            });
            const dateInput = document.getElementById('scan-session-date');
            if(dateInput && !dateInput.value) {
                dateInput.value = getTodayDateStr();
            }
            updateSelectedTasksPreviewUI();
        }

        async function startScanSession() {
            let dateVal = document.getElementById('scan-session-date').value;
            const checkboxes = document.querySelectorAll('.scan-task-checkbox:checked');
            
            if(!dateVal || checkboxes.length === 0) {
                showAlert('提示', '請先選擇日期與【至少一項】作業！');
                return;
            }
            
            const selectedTasks = Array.from(checkboxes).map(cb => {
                const taskDef = db.tasks.find(t => t.id === cb.value);
                const rangeVal = document.getElementById(`range-input-${taskDef.id}`).value.trim();
                return { id: taskDef.id, name: taskDef.name, range: rangeVal, type: taskDef.type };
            });

            // 檢查漏填的固定作業
            const missingTasks = selectedTasks.filter(t => t.type === 'fixed' && t.name !== '聯絡簿' && !t.range);
            
            if (missingTasks.length > 0) {
                const container = document.getElementById('range-prompt-list');
                container.innerHTML = '';
                missingTasks.forEach(t => {
                    container.innerHTML += `
                        <div class="flex flex-col gap-1">
                            <label class="font-bold text-sm text-gray-700">${t.name}</label>
                            <input type="text" id="modal-range-${t.id}" class="border p-2 rounded shadow-sm focus:ring-2 focus:ring-blue-500" placeholder="例如：第一課 (若無可留白)">
                        </div>
                    `;
                });
                document.getElementById('range-prompt-modal').style.display = 'flex';
                window._pendingSelectedTasks = selectedTasks;
                return; // 暫停，等待使用者在 Modal 中確認
            }

            await preScanRefreshAndOverlapCheck(selectedTasks);
        }

        async function confirmRangePrompts() {
            const tasks = window._pendingSelectedTasks;
            if (!tasks) return;
            
            tasks.forEach(t => {
                const input = document.getElementById(`modal-range-${t.id}`);
                if (input) {
                    const val = input.value.trim();
                    t.range = val;
                    const realInput = document.getElementById(`range-input-${t.id}`);
                    if (realInput) realInput.value = val;
                }
            });
            
            document.getElementById('range-prompt-modal').style.display = 'none';
            await preScanRefreshAndOverlapCheck(tasks);
        }

        async function checkCrossDeviceBeforeScan() {
            const currentGasUrl = (typeof getGasUrl === 'function') ? getGasUrl() : (window.gasUrl || '');
            if (!currentGasUrl) return { isCrossDevice: false };

            const myDevId = (typeof getDeviceId === 'function') ? getDeviceId() : '';
            const syncMeta = (typeof getLocalCloudSyncMeta === 'function') ? getLocalCloudSyncMeta() : { localSyncedAt: 0, cloudTimestamp: 0, lastDeviceId: '' };
            const authSec = (typeof getGasAuthSecret === 'function') ? getGasAuthSecret() : '';

            let controller = null;
            let timerId = null;
            try {
                if (typeof AbortController !== 'undefined') {
                    controller = new AbortController();
                    timerId = setTimeout(() => controller.abort(), 3500);
                }
                const resp = await fetch(currentGasUrl, {
                    method: 'POST',
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    signal: controller ? controller.signal : undefined,
                    body: JSON.stringify({
                        action: 'ping',
                        classPrefix: (typeof getActiveClassPrefix === 'function') ? getActiveClassPrefix() : '',
                        authSecret: authSec
                    })
                });
                if (timerId) clearTimeout(timerId);
                const data = await resp.json();

                if (data && data.hasSecret && data.isAuthValid === false) {
                    return { authFailed: true };
                }

                if (data && data.status === 'success' && data.lastDeviceInfo && data.lastDeviceInfo.deviceId) {
                    const cloudDev = data.lastDeviceInfo;
                    const cloudTs = Number(cloudDev.timestamp) || 0;
                    const localSyncedCloudTs = Number(syncMeta.cloudTimestamp) || 0;
                    if (cloudDev.deviceId !== myDevId && (!localSyncedCloudTs || cloudTs > localSyncedCloudTs)) {
                        return {
                            isCrossDevice: true,
                            reason: 'cloud_other_device',
                            deviceInfo: cloudDev
                        };
                    }
                    return { isCrossDevice: false };
                }
            } catch (e) {
                if (timerId) clearTimeout(timerId);
                console.warn('Pre-scan cross-device check skipped:', e && e.message ? e.message : e);
            }

            // 備援偵測：若此裝置從未執行過雲端同步，且本機沒有任何掃描紀錄（常見於新裝置/剛切換設備）
            if (!syncMeta.localSyncedAt && (!db.records || db.records.length === 0)) {
                return {
                    isCrossDevice: true,
                    reason: 'never_synced_device',
                    deviceInfo: null
                };
            }
            return { isCrossDevice: false };
        }

        function formatDeviceSyncTime(ts) {
            if (!ts) return '';
            const d = new Date(Number(ts));
            if (isNaN(d.getTime())) return '';
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            const hh = String(d.getHours()).padStart(2, '0');
            const mm = String(d.getMinutes()).padStart(2, '0');
            return `${y}/${m}/${day} ${hh}:${mm}`;
        }

        async function preScanRefreshAndOverlapCheck(selectedTasks) {
            let syncedJustNow = false;

            // 0. 掃描前偵測是否為跨裝置掃描
            const currentGasUrl = (typeof getGasUrl === 'function') ? getGasUrl() : (window.gasUrl || '');
            if (currentGasUrl && typeof Swal !== 'undefined') {
                const crossCheck = await checkCrossDeviceBeforeScan();
                if (crossCheck.authFailed) {
                    const isStudentMode = !!(window.IS_STUDENT_HELPER_MODE || document.getElementById('student-gas-config-card'));
                    await Swal.fire({
                        icon: 'error',
                        title: '🔒 API 通行暗碼驗證失敗',
                        text: isStudentMode
                            ? '請先點擊右上方「🔄 同步雲端名單」輸入正確的 API 通行暗碼，再開始掃描。'
                            : '請先至「0. 資料建置」確認 API 通行暗碼與雲端試算表一致，再開始掃描。',
                        confirmButtonText: '我知道了'
                    });
                    return;
                }

                if (crossCheck.isCrossDevice) {
                    const devLabel = (crossCheck.deviceInfo && crossCheck.deviceInfo.deviceLabel) ? crossCheck.deviceInfo.deviceLabel : '其他裝置';
                    const devTime = (crossCheck.deviceInfo && crossCheck.deviceInfo.timestamp) ? formatDeviceSyncTime(crossCheck.deviceInfo.timestamp) : '';
                    const detailHtml = crossCheck.reason === 'cloud_other_device'
                        ? `<div class="bg-red-50 border border-red-300 text-red-900 p-3 rounded-xl text-sm text-left space-y-1.5">
                               <div class="font-bold text-red-700">🚨 偵測到其他裝置剛剛更新過雲端資料！</div>
                               <div class="text-xs text-slate-700 bg-white/80 border border-red-200 rounded-lg p-2 space-y-0.5">
                                   <div>📱 <strong>最後操作裝置：</strong><span class="text-blue-700 font-bold">${devLabel}</span></div>
                                   ${devTime ? `<div>🕒 <strong>雲端更新時間：</strong><span class="font-mono font-bold">${devTime}</span></div>` : ''}
                               </div>
                               <p class="text-xs leading-relaxed">您目前正在使用<strong>不同裝置</strong>進行掃描。若未先同步直接開掃，可能遺漏另一台裝置的掃描紀錄或造成試算表資料覆蓋，<strong>強烈建議立即進行雲端同步！</strong></p>
                           </div>`
                        : `<div class="bg-amber-50 border border-amber-300 text-amber-900 p-3 rounded-xl text-sm text-left space-y-1.5">
                               <div class="font-bold text-amber-800">📱 偵測到跨裝置／首次於此裝置掃描！</div>
                               <p class="text-xs leading-relaxed">此裝置目前尚未與雲端試算表同步最新掃描紀錄。為避免與其他電腦或平板的紀錄衝突或覆蓋，<strong>強烈建議先執行「雲端同步」再開始掃描！</strong></p>
                           </div>`;

                    const crossRes = await Swal.fire({
                        title: '⚠️ 跨裝置掃描警示',
                        html: detailHtml,
                        icon: 'warning',
                        showDenyButton: true,
                        showCancelButton: true,
                        confirmButtonText: '☁️ 立即雲端同步 (推薦)',
                        denyButtonText: '略過同步，直接繼續',
                        cancelButtonText: '返回修改',
                        confirmButtonColor: '#2563eb',
                        denyButtonColor: '#64748b'
                    });

                    if (crossRes.isConfirmed) {
                        if (typeof syncFromGoogleSheets === 'function') {
                            const ok = await syncFromGoogleSheets(false);
                            if (ok) {
                                syncedJustNow = true;
                            } else {
                                return; // 同步失敗時停留在原地，避免覆蓋資料
                            }
                        }
                    } else if (!crossRes.isDenied) {
                        return; // 使用者取消
                    }
                }
            }

            const todayStr = getTodayDateStr();
            const dateInput = document.getElementById('scan-session-date');
            const dateVal = dateInput ? dateInput.value : todayStr;
            const isDateMismatch = (dateVal !== todayStr) || (window._pageLoadDateStr && window._pageLoadDateStr !== todayStr);
            const justRefreshedRecently = (window._lastPreScanRefreshAt && (Date.now() - window._lastPreScanRefreshAt < 180000)) || syncedJustNow;

            // 檢查所選作業與範圍是否已有舊紀錄 (可能造成資料重疊)
            const overlapDetails = [];
            selectedTasks.forEach(t => {
                const existingCount = (db.records || []).filter(r => r.taskId === t.id && (r.noticeName || '') === (t.range || '')).length;
                if (existingCount > 0) {
                    overlapDetails.push(`${t.name}${t.range ? ' (' + t.range + ')' : ''}：已有 ${existingCount} 筆紀錄`);
                }
            });

            if (typeof Swal !== 'undefined' && (!justRefreshedRecently || isDateMismatch || overlapDetails.length > 0)) {
                const taskListHtml = selectedTasks.map(t => `<span class="inline-block bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded text-xs font-bold mr-1 mb-1">${t.name}${t.range ? ' (' + t.range + ')' : ''}</span>`).join('');
                const dateWarnHtml = isDateMismatch
                    ? `<div class="bg-red-50 border border-red-300 text-red-800 p-2.5 rounded-lg text-xs mb-2 text-left">
                        <strong>⚠️ 注意：目前選擇的日期 (${dateVal}) 與今日 (${todayStr}) 不同！</strong><br>
                        若網頁跨日未重整，直接掃描可能會覆蓋到舊日期的資料欄位。強烈建議點擊下方「🔄 重整並更新為今日」按鈕！
                       </div>`
                    : `<div class="bg-amber-50 border border-amber-200 text-amber-900 p-2.5 rounded-lg text-xs mb-2 text-left">
                        <strong>💡 掃描前防重疊提醒：</strong><br>
                        開始掃描前，若您剛才尚未按「重新整理」，建議先點選<strong>「🔄 重整更新網頁」</strong>，確保掃描時間更新為今日且雲端請假/繳交資料同步最新，避免資料重疊。
                       </div>`;
                const overlapHtml = overlapDetails.length > 0
                    ? `<div class="bg-orange-50 border border-orange-200 text-orange-800 p-2.5 rounded-lg text-xs mb-2 text-left">
                        <strong>📌 偵測到相同範圍已有紀錄（共 ${overlapDetails.length} 項）：</strong><br>
                        ${overlapDetails.join('、')}<br>
                        <span class="text-[11px] text-orange-700">（若為同日補掃或繼續掃描可放心繼續；若為新的一天請先重整更新日期）</span>
                       </div>`
                    : '';

                const res = await Swal.fire({
                    title: isDateMismatch ? '⚠️ 掃描日期未更新提醒' : '📋 掃描前確認（防資料重疊）',
                    html: `
                        <div class="text-left text-sm space-y-2">
                            <div class="bg-slate-50 border border-slate-200 p-2.5 rounded-lg">
                                <div class="text-xs text-slate-500">目前設定應繳日期：</div>
                                <div class="font-bold text-base ${isDateMismatch ? 'text-red-600' : 'text-blue-700'}">${dateVal} ${isDateMismatch ? `(今日為 ${todayStr})` : '(今日)'}</div>
                                <div class="text-xs text-slate-500 mt-1.5">待掃描作業與範圍：</div>
                                <div class="mt-1">${taskListHtml}</div>
                            </div>
                            ${dateWarnHtml}
                            ${overlapHtml}
                        </div>
                    `,
                    icon: isDateMismatch ? 'warning' : 'info',
                    showDenyButton: true,
                    showCancelButton: true,
                    confirmButtonText: '🔄 重整更新網頁 (推薦)',
                    denyButtonText: isDateMismatch ? `仍以 ${dateVal} 開始掃描` : '✅ 已確認最新，開始掃描',
                    cancelButtonText: '返回修改',
                    confirmButtonColor: '#f59e0b',
                    denyButtonColor: '#2563eb'
                });

                if (res.isConfirmed) {
                    refreshBeforeScan();
                    return;
                }
                if (!res.isDenied) {
                    return;
                }
            }

            await continueStartScanSession(selectedTasks, syncedJustNow);
        }

        async function continueStartScanSession(selectedTasks, skipInitialSync = false) {
            try {
                if (gasUrl && !skipInitialSync) {
                    showLoading();
                    const loadingTextEl = document.getElementById('loading-text');
                    if (loadingTextEl) {
                        loadingTextEl.innerText = '防呆：正從雲端拉取最新資料...';
                    }
                    // 加入 10 秒 Timeout 防呆，避免 fetch 永遠 hang 住
                    const syncPromise = syncFromGoogleSheets(true);
                    const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 10000));
                    await Promise.race([syncPromise, timeoutPromise]);
                }
            } catch (err) {
                console.error("continueStartScanSession Error: ", err);
                showAlert('提示', "拉取資料發生例外錯誤，但仍將繼續啟動掃描。");
            } finally {
                hideLoading();
            }
            
            const dateVal = document.getElementById('scan-session-date').value;
            const existingRecords = (scanSession && scanSession.active) 
                ? scanSession.records.filter(r => selectedTasks.some(t => t.id === r.taskId)) 
                : [];
                
            scanSession = {
                active: true,
                dateStr: dateVal,
                tasks: selectedTasks,
                records: existingRecords
            };
            
            document.getElementById('scan-setup-area').classList.add('hidden');
            document.getElementById('scan-active-area').classList.remove('hidden');
            document.getElementById('scan-active-area').classList.add('flex');
            updateSelectedTasksPreviewUI();
            
            const taskNames = selectedTasks.map(t => `${t.name}${t.range ? '('+t.range+')' : ''}`).join(', ');
            let info = `日期：${dateVal}<br>作業：${taskNames}`;
            document.getElementById('active-session-info').innerHTML = info;
            
            renderSessionBuffer();
            renderStatistics();
            setTimeout(() => document.getElementById('scanner-input').focus(), 100);
        }

        function renderSessionBuffer() {
            document.getElementById('session-buffer-count').innerText = scanSession.records.length;
            const list = document.getElementById('session-buffer-list');
            list.innerHTML = '';
            
            // 排序: 先依照作業種類 (taskId)，再依照學生 ID (座號小到大)
            const sortedRecords = [...scanSession.records].sort((a, b) => {
                if (a.taskId !== b.taskId) {
                    return a.taskId.localeCompare(b.taskId);
                }
                return a.studentId - b.studentId;
            });
            
            let currentTaskContext = null;
            
            sortedRecords.forEach(r => {
                const s = db.students.find(st => st.id === r.studentId);
                const t = db.tasks.find(tsk => tsk.id === r.taskId);
                const sessionTask = scanSession.tasks.find(tsk => tsk.id === r.taskId);
                const rangeText = sessionTask && sessionTask.range ? `(${sessionTask.range})` : '';
                
                const taskLabel = `${t ? t.name : '?'}${rangeText}`;
                
                // 加入群組標題
                if (currentTaskContext !== taskLabel) {
                    const countInTask = scanSession.records.filter(rec => rec.taskId === r.taskId && rec.noticeName === r.noticeName).length;
                    list.innerHTML += `<li class="text-sm font-bold text-blue-700 mt-2 border-b border-blue-200 pb-1 flex justify-between items-center">
                        <span>${taskLabel}</span>
                        <span class="text-xs font-normal bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">${countInTask} 人</span>
                    </li>`;
                    currentTaskContext = taskLabel;
                }
                
                list.innerHTML += `<li class="flex justify-between items-center bg-white p-1 rounded border border-gray-100 shadow-sm ml-2">
                    <span class="font-bold text-gray-700">${s ? s.name : '未知'}</span>
                    <span class="text-xs text-gray-400">${r.timeOnly}</span>
                </li>`;
            });
        }

                function goBackToScanSetup() {
            stopScanner();
            document.getElementById('scan-active-area').classList.add('hidden');
            document.getElementById('scan-active-area').classList.remove('flex');
            document.getElementById('scan-setup-area').classList.remove('hidden');
            if(document.body.classList.contains('immersive-active')) toggleImmersiveMode();
            updateSelectedTasksPreviewUI();
        }

        async function cancelScanSession() {
            if (scanSession.records.length > 0) {
                const result = await showConfirm('確定要取消本次掃描嗎？', '已掃描的紀錄將被清空！', 'warning', '取消掃描', '返回');
                if(!result.isConfirmed) return;
            }
            scanSession = { active: false, dateStr: '', tasks: [], records: [] };
            document.getElementById('session-buffer-list').innerHTML = '';
            document.getElementById('session-buffer-count').innerText = '0';
            
            stopScanner();
            document.getElementById('scan-active-area').classList.add('hidden');
            document.getElementById('scan-active-area').classList.remove('flex');
            document.getElementById('scan-setup-area').classList.remove('hidden');
            if(document.body.classList.contains('immersive-active')) toggleImmersiveMode();
            updateSelectedTasksPreviewUI();
        }

        function endScanSession() {
            const taskNames = scanSession.tasks.map(t => `${t.name}${t.range ? '('+t.range+')' : ''}`).join(', ');
            document.getElementById('session-summary-task').innerText = taskNames;
            document.getElementById('session-summary-date').innerText = scanSession.dateStr;
            
            const resultsContainer = document.getElementById('session-modal-results');
            resultsContainer.innerHTML = '';
            
            scanSession.tasks.forEach(task => {
                // 這次新掃描的學生
                const currentSubmittedIds = scanSession.records.filter(r => r.taskId === task.id).map(r => r.studentId);
                
                // 以前已經繳交過的學生 (避免老師以為沒掃到就會被覆蓋為缺交)
                const taskRange = task.range || '';
                const previouslySubmittedIds = db.records.filter(r => r.taskId === task.id && r.noticeName === taskRange).map(r => r.studentId);
                
                // 總共已繳交的學生
                const allSubmittedIds = [...new Set([...previouslySubmittedIds, ...currentSubmittedIds])];
                
                const missingStudents = db.students.filter(s => !allSubmittedIds.includes(s.id));
                const submittedStudents = db.students.filter(s => allSubmittedIds.includes(s.id));
                
                const taskSection = document.createElement('div');
                taskSection.className = 'border border-gray-200 bg-white p-3 rounded shadow-sm';
                taskSection.innerHTML = `
                    <h4 class="font-bold text-lg mb-2 border-b pb-1 text-indigo-700">📝 ${task.name} ${task.range ? '<span class="text-sm text-gray-500">('+task.range+')</span>' : ''}</h4>
                    <div class="mb-3">
                        <div class="font-bold text-green-700 text-sm mb-1">✅ 已繳交 (${submittedStudents.length})</div>
                        <div class="text-xs flex flex-wrap gap-1">
                            ${submittedStudents.map(s => `<span class="bg-green-100 text-green-800 px-1.5 py-0.5 rounded border border-green-200">${s.name}</span>`).join('')}
                        </div>
                    </div>
                    <div>
                        <div class="font-bold text-red-600 text-sm mb-1">❌ ${(task.subject === '聯絡簿') ? '沒帶' : '缺交'} (${missingStudents.length})</div>
                        <div class="text-xs flex flex-wrap gap-1">
                            ${missingStudents.map(s => `<span class="bg-red-100 text-red-800 px-1.5 py-0.5 rounded border border-red-200">${s.name}</span>`).join('')}
                        </div>
                    </div>
                `;
                resultsContainer.appendChild(taskSection);
            });
            
            document.getElementById('session-modal').style.display = 'flex';
        }

        function closeSessionModal() {
            document.getElementById('session-modal').style.display = 'none';
            setTimeout(() => document.getElementById('scanner-input').focus(), 100);
        }

        function confirmScanSession() {
            try {
            if(!scanSession.active) return;
            
            if (!db.ranges) db.ranges = [];
            scanSession.tasks.forEach(task => {
                if (task.range) {
                    const existingRange = db.ranges.find(r => r.taskId === task.id && r.noticeName === task.range);
                    if (!existingRange) {
                        db.ranges.push({ taskId: task.id, noticeName: task.range, range: task.range, date: scanSession.dateStr });
                    } else {
                        if (!existingRange.range) existingRange.range = task.range;
                        if (!existingRange.date) existingRange.date = scanSession.dateStr;
                    }
                }
            });

            scanSession.records.forEach(r => {
                const taskDef = scanSession.tasks.find(t => t.id === r.taskId);
                // 優先使用 QR code 夾帶的 noticeName，否則才使用介面上輸入的範圍
                const taskRange = (r.noticeName && r.noticeName !== '') ? r.noticeName : (taskDef ? taskDef.range : '');
                
                // 動態註冊這個範圍到 db.ranges，讓系統知道這是一個獨立的欄位
                if (taskRange && taskRange !== '') {
                    const existingRange = db.ranges.find(rg => rg.taskId === r.taskId && (rg.noticeName || '') === taskRange);
                    if (!existingRange) {
                        db.ranges.push({ taskId: r.taskId, noticeName: taskRange, range: taskRange, date: scanSession.dateStr });
                    }
                }
                
                const existing = db.records.findIndex(rec => rec.studentId === r.studentId && rec.taskId === r.taskId && (rec.noticeName || '') === taskRange);
                if(existing !== -1) {
                    db.records[existing].timestamp = r.fullTimestamp;
                    db.records[existing].fullTimestamp = r.fullTimestamp;
                    delete db.records[existing].manualStatus;
                } else {
                    db.records.push({
                        studentId: r.studentId,
                        taskId: r.taskId,
                        noticeName: taskRange,
                        timestamp: r.fullTimestamp,
                        fullTimestamp: r.fullTimestamp
                    });
                }
                
                // 將最終確定的 noticeName 寫回 r，這樣底下的 recordsToSync 也會拿到正確的值
                r.finalNoticeName = taskRange;
            });

            saveData();
            renderStatistics();
            
            // Sync to Google Sheets
            const recordsToSync = scanSession.records.map(r => {
                return {
                    studentId: r.studentId,
                    taskId: r.taskId,
                    noticeName: r.finalNoticeName || '',
                    timestamp: r.fullTimestamp
                };
            });
            syncToGoogleSheets(recordsToSync);
            
            // 儲存剛才掃描的作業清單，供「僅顯示剛才掃描的作業」過濾使用
            db.lastSessionTasks = scanSession.tasks.map(t => ({ taskId: t.id, noticeName: t.range || '' }));
            
            scanSession.active = false;
            document.getElementById('session-modal').style.display = 'none';
            document.getElementById('scan-setup-area').classList.remove('hidden');
            document.getElementById('scan-active-area').classList.add('hidden');
            document.getElementById('scan-active-area').classList.remove('flex');
            
            document.querySelectorAll('input[id^="range-input-"]').forEach(el => el.value = '');
            document.querySelectorAll('.scan-task-checkbox').forEach(el => el.checked = false);
            document.querySelectorAll('input[id^="range-input-"]').forEach(el => el.style.display = 'none');
            updateSelectedTasksPreviewUI();
            } catch (err) {
                showAlert('提示', "confirmScanSession Error: " + err.stack);
                console.error(err);
            }
        }

        function handleManualScan() {
            const input = document.getElementById('manual-scan-input');
            const qrText = input.value.trim();
            if (qrText) {
                processScan(qrText);
                input.value = '';
            }
        }

        function processScan(qrText) {
            const parsed = parseQRText(qrText);
            if (!parsed) return;
            
            const student = db.students.find(s => s.token === parsed.token);
            const task = db.tasks.find(t => t.id === parsed.taskId);

            if (!student || !task) {
                console.warn('Scan failed: student or task not found', qrText);
                playBeep('error');
                showAlert('提示', "❌ 條碼辨識失敗！\n這張條碼對應的學生或作業在目前的系統中找不到。");
                return;
            }

            // 防偽驗證 (自動相容與自我修復暗碼，絕不阻擋正常作業清點)
            if (parsed.salt && student.salt !== parsed.salt) {
                console.log('[Scanner] 自動校正學生防偽暗碼:', student.name, '舊:', student.salt, '新:', parsed.salt);
                student.salt = parsed.salt;
                if (typeof saveData === 'function') saveData(true);
            }

            if (scanSession.active) {
                // 若這張條碼指定的作業不在批次清單中，則阻擋
                const sessionTask = scanSession.tasks.find(t => t.id === task.id);
                if (!sessionTask) {
                    playBeep('error');
                    showAlert('提示', `錯誤：您現在掃描的是「${task.name}」，但此作業不在您勾選的掃描清單中！`);
                    return;
                }
                
                const existingInSession = scanSession.records.find(r => r.studentId === student.id && r.taskId === task.id);
                if (existingInSession) return; // 已經掃過
                
                const now = new Date();
                const timeString = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
                
                scanSession.records.unshift({
                    studentId: student.id,
                    taskId: task.id,
                    noticeName: parsed.noticeName || '', // 優先記錄條碼上夾帶的附註範圍
                    timeOnly: timeString,
                    fullTimestamp: `${now.getMonth()+1}/${now.getDate()} ${timeString}`
                });
                
                playBeep('success');
                renderSessionBuffer();
            } else {
                playBeep('error');
                showAlert('提示', '請先選擇日期與作業，點擊「開始掃描」後再進行掃描！');
            }
        }

                
        function setStatSubject(subject) {
            currentStatSubject = subject;
            renderStatistics();
        }
        
        function editSubject(oldSub) {
            const newSub = prompt('請輸入新的分頁(科目)名稱：', oldSub);
            if(newSub && newSub.trim() !== '' && newSub !== oldSub) {
                db.tasks.forEach(t => { if(t.subject === oldSub) t.subject = newSub.trim(); });
                if(currentStatSubject === oldSub) currentStatSubject = newSub.trim();
                saveData();
                renderStatistics();
            }
        }
        
        async function deleteSubject(sub) {
            const result = await showConfirm(`確定要刪除「${sub}」分頁嗎？`, '這會刪除該分頁下的所有作業設定與紀錄！', 'warning', '刪除', '取消');
            if(result.isConfirmed) {
                saveStateForUndo();
                const tasksToDelete = db.tasks.filter(t => t.subject === sub).map(t => t.id);
                db.tasks = db.tasks.filter(t => t.subject !== sub);
                db.records = db.records.filter(r => !tasksToDelete.includes(r.taskId));
                if(db.ranges) db.ranges = db.ranges.filter(r => !tasksToDelete.includes(r.taskId));
                if(currentStatSubject === sub) currentStatSubject = '';
                saveData();
                renderStatistics();
                showUndoToast(`已刪除科目「${sub}」。`);
            }
        }
        
        function addSubject() {
            const newSub = prompt('請輸入新的分頁(科目)名稱：');
            if(newSub && newSub.trim() !== '') {
                const id = 't_dummy_' + Date.now();
                db.tasks.push({ id: id, subject: newSub.trim(), name: '新作業', type: 'fixed' });
                currentStatSubject = newSub.trim();
                saveData();
                renderStatistics();
            }
        }

        function addSubColumn(taskId) {
            const noticeName = prompt('請輸入新欄位的範圍/備註 (例如: 第二課)：');
            if (noticeName && noticeName.trim() !== '') {
                if (!db.ranges) db.ranges = [];
                const existing = db.ranges.find(r => r.taskId === taskId && r.noticeName === noticeName.trim());
                if (!existing) {
                    db.ranges.push({ taskId: taskId, noticeName: noticeName.trim(), range: '' });
                    saveData();
                    renderStatistics();
                } else {
                    showAlert('提示', '這個欄位已經存在了！');
                }
            }
        }


        function updateTaskRange(taskId, noticeName, rangeValue) {
            if (!db.ranges) db.ranges = [];
            const existing = db.ranges.find(r => r.taskId === taskId && r.noticeName === noticeName);
            if (existing) {
                existing.range = rangeValue;
            } else {
                db.ranges.push({ taskId, noticeName, range: rangeValue });
            }
            saveData();
            syncToGoogleSheets([]);
        }

        
        function updateTaskDate(taskId, noticeName, dateValue) {
            if (!db.ranges) db.ranges = [];
            const existing = db.ranges.find(r => r.taskId === taskId && r.noticeName === noticeName);
            if (existing) {
                existing.date = dateValue;
            } else {
                db.ranges.push({ taskId, noticeName, range: '', date: dateValue });
            }
            saveData();
            syncToGoogleSheets([]);
        }

        
        async function removeSubColumn(taskId, noticeName) {
            const result = await showConfirm('確定要刪除這個作業欄位嗎？', '這會刪除其所有繳交紀錄！', 'warning', '刪除', '取消');
            if(!result.isConfirmed) return;
            
            saveStateForUndo();
            
            // Remove related records
            db.records = db.records.filter(r => !(r.taskId === taskId && r.noticeName === noticeName));
            
            // Remove from ranges
            if (db.ranges) {
                db.ranges = db.ranges.filter(r => !(r.taskId === taskId && r.noticeName === noticeName));
            }
            
            // Remove from last session tasks
            if (db.lastSessionTasks) {
                db.lastSessionTasks = db.lastSessionTasks.filter(t => !(t.taskId === taskId && t.noticeName === noticeName));
            }
            
            saveData();
            renderStatistics();
            showUndoToast('已刪除欄位。');
            syncToGoogleSheets([]);
        }
function getTaskDate(taskId, noticeName) {
            if (!db.ranges) return '';
            const existing = db.ranges.find(r => r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
            return existing ? (existing.date || '') : '';
        }
function getTaskRange(taskId, noticeName) {
            if (!db.ranges) return noticeName || '';
            const existing = db.ranges.find(r => r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
            if (existing && existing.range) return existing.range;
            return noticeName || '';
        }

function getSubjects() {
            const subjects = new Set();
            db.tasks.forEach(t => {
                if (t.subject) subjects.add(t.subject);
            });
            return Array.from(subjects);
        }

function renderStatistics() {
            const thead = document.getElementById('stat-thead');
            const tbody = document.getElementById('stat-tbody');
            if(!thead || !tbody) return;

            // 取得目前有效的 tasks (可能帶有 noticeName)
            const uniqueTaskKeys = []; 
            
            // 先加入所有 db.tasks
            db.tasks.forEach(t => {
                // 只加入 base column (noticeName='') 如果該 task 有不帶 noticeName 的紀錄，或者它是固定作業且沒有任何帶 noticeName 的紀錄
                const hasBaseRecords = db.records.some(r => r.taskId === t.id && !r.noticeName);
                const hasSubRecords = db.records.some(r => r.taskId === t.id && r.noticeName);
                const hasSubRanges = (db.ranges || []).some(r => r.taskId === t.id && r.noticeName);
                if (hasBaseRecords || (!hasSubRecords && !hasSubRanges)) {
                    uniqueTaskKeys.push({ taskId: t.id, noticeName: '', label: `${t.name}` });
                }
            });

            // 補充 ranges 中手動新增的子欄位
            if (db.ranges) {
                db.ranges.forEach(r => {
                    if (r.noticeName) {
                        const t = db.tasks.find(t => t.id === r.taskId);
                        if (t) {
                            const exists = uniqueTaskKeys.find(k => k.taskId === r.taskId && k.noticeName === r.noticeName);
                            if (!exists) {
                                uniqueTaskKeys.push({ taskId: t.id, noticeName: r.noticeName, label: t.name });
                            }
                        }
                    }
                });
            }

            // 補充 records 中有附帶 noticeName 的
            db.records.forEach(r => {
                if(r.noticeName) {
                    const t = db.tasks.find(t => t.id === r.taskId);
                    if(t) {
                        const exists = uniqueTaskKeys.find(k => k.taskId === r.taskId && k.noticeName === r.noticeName);
                        if(!exists) {
                            uniqueTaskKeys.push({ taskId: t.id, noticeName: r.noticeName, label: r.noticeName });
                        }
                    }
                }
            });

            // 嚴格過濾：只顯示當次 scanSession 正在掃描的作業
            let finalTaskKeys = uniqueTaskKeys.filter(k => {
                if (!scanSession.active && scanSession.tasks.length === 0) return false;
                return scanSession.tasks.some(st => st.id === k.taskId);
            });
            
            const emptyMsg = document.getElementById('stat-empty-msg');
            const tableContainer = document.getElementById('stat-table-container');
            if (finalTaskKeys.length === 0) {
                if (emptyMsg) emptyMsg.style.display = 'block';
                if (tableContainer) tableContainer.style.display = 'none';
                return;
            } else {
                if (emptyMsg) emptyMsg.style.display = 'none';
                if (tableContainer) tableContainer.style.display = 'block';
            }

            // 生成 Header (包含手動輸入範圍)
            let headHTML = '<tr><th class="p-2 border align-bottom min-w-[80px]">姓名</th>';
            finalTaskKeys.forEach(k => {
                const rangeVal = getTaskRange(k.taskId, k.noticeName);
                headHTML += `<th class="p-2 border text-center max-w-[120px] align-top">
                                <div class="flex items-center justify-center gap-1 mb-1">
                                    <span class="font-bold truncate" title="${k.label}">${k.label}</span>
                                    <button onclick="toggleRecord(null, '${k.taskId}', '${k.noticeName}')" class="text-gray-500 hover:text-blue-600 text-base" title="整欄批次設定">⚙️</button>
                                    <button onclick="addSubColumn('${k.taskId}')" class="text-green-600 hover:text-green-700 text-base font-bold" title="新增同作業的下一個欄位 (如: 第二課)">➕</button>
                                </div>
                                <input type="text" placeholder="輸入範圍..." value="${rangeVal}" 
                                       onchange="updateTaskRange('${k.taskId}', '${k.noticeName}', this.value)" 
                                       class="border text-xs p-1 w-full rounded font-normal bg-gray-50 focus:bg-white text-center">
                             </th>`;
            });
            headHTML += '</tr>';
            thead.innerHTML = headHTML;

            // 生成 Body
            let bodyHTML = '';
            db.students.forEach(s => {
                bodyHTML += `<tr><td class="p-2 border font-semibold whitespace-nowrap">${s.name}</td>`;
                finalTaskKeys.forEach(k => {
                    const taskDef = db.tasks.find(t => t.id === k.taskId);
                    const taskDateStr = getTaskDate(k.taskId, k.noticeName);
                    const deadlineStr = (taskDef && taskDef.deadline) ? taskDef.deadline : taskDateStr;
                    const record = db.records.find(r => r.studentId === s.id && r.taskId === k.taskId && (r.noticeName || '') === (k.noticeName || ''));
                    const missingText = (taskDef && taskDef.subject === '聯絡簿') ? '沒帶' : '缺交';
                    let mark = `<span class="text-red-700 font-bold text-xs bg-red-50 border border-red-200 px-1 rounded block">${missingText}</span>`;
                    if (record) {
                        // 判斷是否遲交
                        let isLate = false;
                        const hasLateTag = (record.timestamp && record.timestamp.includes('[遲交]')) || (record.fullTimestamp && record.fullTimestamp.includes('[遲交]'));
                        if (hasLateTag || record.manualStatus === 'late') {
                            isLate = true;
                        } else if (record.manualStatus === 'ontime') {
                            isLate = false;
                        }

                        const rawTs = (record.timestamp || record.fullTimestamp || '').toString().trim();
                        const statusName = getLeaveName(record.manualStatus) || (record.manualStatus ? record.manualStatus.toString() : '');
                        const isMakeUpLeave = statusName.includes('請假補交') || statusName.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');

                        if (isMakeUpLeave) {
                            let displayTs = rawTs.replace(/\[?請假補交\]?/g, '').replace(/\[?請假補繳交\]?/g, '').trim();
                            mark = `<span class="text-teal-700 font-bold text-xs bg-teal-50 border border-teal-200 px-1 rounded block truncate" title="請假補交: ${record.timestamp || rawTs}">補交:${displayTs || '準時'}</span>`;
                        } else if (isLeaveStatus(record.manualStatus)) {
                            const lName = getLeaveName(record.manualStatus);
                            mark = `<span class="text-blue-700 font-bold text-xs bg-blue-100 border border-blue-200 px-1 rounded block truncate" title="${lName}">${lName}</span>`;
                        } else if (isLate) {
                            mark = `<span class="text-yellow-700 font-bold text-xs bg-yellow-100 border border-yellow-200 px-1 rounded block truncate" title="遲交: ${record.timestamp}">遲交:${record.timestamp}</span>`;
                        } else {
                            mark = `<span class="text-green-700 font-bold text-xs bg-green-100 px-1 rounded block truncate" title="準時: ${record.timestamp}">${record.timestamp}</span>`;
                        }
                    }
                    bodyHTML += `<td class="p-2 border text-center align-middle cursor-pointer hover:bg-gray-100" onclick="toggleRecord(${s.id}, '${k.taskId}', '${k.noticeName}')">${mark}</td>`;
                });
                bodyHTML += '</tr>';
            });
            tbody.innerHTML = bodyHTML;
        }

        
function isLeaveStatus(status) {
    if (!status) return false;
    if (status.startsWith('leave_')) return true;
    return ['病假', '事假', '公假', '喪假', '其他假別', '曠課', '遲到', '其他', '請假', '免交', '請假補交'].includes(status);
}
function getLeaveName(status) {
    if (!status) return '';
    if (status.startsWith('leave_custom_')) return status.replace('leave_custom_', '');
    if (status.startsWith('leave_')) return status.replace('leave_', '');
    return status;
}

// Global handler for leave select
window.handleLeaveSelect = function(selectEl, studentId, taskId, noticeName) {
    if (!selectEl.value) return;
    let val = selectEl.value;
    if (val === '其他假別') {
        const custom = prompt("請輸入自訂假別名稱 (例如: 生理假, 檢定等)：");
        if (custom && custom.trim() !== '') {
            val = 'leave_custom_' + custom.trim();
        } else {
            selectEl.value = '';
            return;
        }
    } else if (val === '請假補交' || val.includes('請假補交')) {
        val = 'leave_custom_請假補交';
    } else {
        val = 'leave_' + val;
    }
    
    if (studentId === null) {
        setManualStatus(val);
    } else {
        updateStudentTaskStatus(studentId, taskId, noticeName, val);
    }
    selectEl.value = '';
};

let currentTargetRecord = null;
        
        function toggleRecord(studentId, taskId, noticeName) {
            if (studentId === null) {
                currentTargetRecord = { studentId, taskId, noticeName };
                document.getElementById('status-modal-title').innerText = '整欄批次手動設定';
                
                const tDef = db.tasks.find(t => t.id === taskId);
                const leaveContainer = document.getElementById('status-modal-leave-container');
                if (leaveContainer) {
                    if (tDef && tDef.subject === '聯絡簿' && tDef.name === '聯絡簿') {
                        leaveContainer.style.display = 'block';
                    } else {
                        leaveContainer.style.display = 'none';
                    }
                }
                
                document.getElementById('status-modal').style.display = 'flex';
                return;
            }
            
            // 單個學生格子的點擊切換邏輯 (順序: 缺交 -> 準時 -> 遲交 -> 缺交)
            const index = db.records.findIndex(r => r.studentId === studentId && r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
            const now = new Date();
            const timeString = `${now.getMonth()+1}/${now.getDate()} ${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
            
            if (index === -1) {
                // 缺交 -> 準時
                db.records.push({
                    studentId, taskId, noticeName,
                    timestamp: timeString,
                    manualStatus: 'ontime',
                    fullTimestamp: now.toISOString()
                });
            } else {
                const record = db.records[index];
                const taskDef = db.tasks.find(t => t.id === taskId);
                const taskDateStr = getTaskDate(taskId, noticeName);
                const deadlineStr = (taskDef && taskDef.deadline) ? taskDef.deadline : taskDateStr;
                
                let isLate = false;
                if (record.manualStatus === 'late' || (record.timestamp && record.timestamp.includes('[遲交]'))) isLate = true;
                else if (record.manualStatus === 'ontime') isLate = false;

                if (!isLate && record.manualStatus !== 'missing' && (!isLeaveStatus(record.manualStatus))) {
                    // 準時 -> 遲交
                    record.manualStatus = 'late';
                    record.timestamp = `[遲交] ${timeString}`;
                    record.fullTimestamp = now.toISOString();
                } else {
                    // 遲交或假別 -> 缺交
                    db.records.splice(index, 1);
                }
            }
            
            saveData();
            renderStatistics();
            // 找出新狀態同步 (即使是刪除也要觸發完整同步，才能將雲端試算表上的格子清空)
            const newRec = db.records.find(r => r.studentId === studentId && r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
            syncToGoogleSheets(newRec ? [newRec] : []);
        }

        function openChangelogModal() {
            const m = document.getElementById('changelog-modal');
            if (m) m.classList.remove('hidden');
        }

        function closeChangelogModal() {
            const m = document.getElementById('changelog-modal');
            if (m) m.classList.add('hidden');
        }
        
        function openOnboardingModal() {
            const m = document.getElementById('onboarding-modal');
            if (m) m.classList.remove('hidden');
        }

        function closeOnboardingModal() {
            const m = document.getElementById('onboarding-modal');
            if (m) m.classList.add('hidden');
            localStorage.setItem('hasSeenOnboarding', 'true');
        }

        function closeStatusModal() {
            document.getElementById('status-modal').style.display = 'none';
            currentTargetRecord = null;
        }

        function setManualStatus(statusType) {
            if(!currentTargetRecord) return;
            const { studentId, taskId, noticeName } = currentTargetRecord;
            
            const now = new Date();
            const timeString = `${now.getMonth()+1}/${now.getDate()} ${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
            const isMakeUpLeave = statusType && (statusType.includes('請假補交') || statusType.includes('請假補繳交') || (statusType.includes('補交') && !statusType.includes('遲交') && !statusType.includes('缺交')));
            const isLeave = isLeaveStatus(statusType);
            let recordTs;
            if (isMakeUpLeave) {
                recordTs = `[請假補交] ${timeString}`;
            } else if (isLeave) {
                recordTs = getLeaveName(statusType) || statusType;
            } else if (statusType === 'late') {
                recordTs = `[遲交] ${timeString}`;
            } else {
                recordTs = timeString;
            }

            if (studentId === null) {
                // Batch operation
                db.students.forEach(student => {
                    const index = db.records.findIndex(r => r.studentId === student.id && r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
                    if (statusType === 'missing') {
                        if (index !== -1) db.records.splice(index, 1);
                    } else {
                        if (index !== -1) {
                            db.records[index].manualStatus = statusType;
                            db.records[index].timestamp = recordTs;
                            db.records[index].fullTimestamp = now.toISOString();
                        } else {
                            db.records.push({ studentId: student.id, taskId, noticeName, timestamp: recordTs, manualStatus: statusType, fullTimestamp: now.toISOString() });
                        }
                    }
                });
            } else {
                // Individual operation
                const index = db.records.findIndex(r => r.studentId === studentId && r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
                if (statusType === 'missing') {
                    if (index !== -1) db.records.splice(index, 1);
                } else {
                    if (index !== -1) {
                        db.records[index].manualStatus = statusType;
                        db.records[index].timestamp = recordTs;
                        db.records[index].fullTimestamp = now.toISOString();
                    } else {
                        db.records.push({ studentId, taskId, noticeName, timestamp: recordTs, manualStatus: statusType, fullTimestamp: now.toISOString() });
                    }
                }
            }
            
            saveData();
            renderStatistics();
            closeStatusModal();
            syncToGoogleSheets([]);
        }

        // ==========================================
        // 批改與退回功能 (Tab 8)
        // ==========================================
        async function loadGradingData() {
            await syncFromGoogleSheets(false);
            renderGradingTab();
        }

                let activeGradingSubject = null;
        let activeGradingTaskValue = null; // "taskId:::noticeName"
        let gradingTaskGroups = {};

        function renderGradingTab() {
            // 找出所有 uniqueTaskKeys (已登記或有紀錄的作業)
            const subjects = new Set(db.tasks.map(t => t.subject));
            gradingTaskGroups = {};
            
            Array.from(subjects).forEach(sub => {
                let uniqueTaskKeys = [];
                const tasksInSub = db.tasks.filter(t => t.subject === sub);
                tasksInSub.forEach(t => {
                    const hasBaseRecords = db.records.some(r => r.taskId === t.id && !r.noticeName);
                    const hasSubRecords = db.records.some(r => r.taskId === t.id && r.noticeName);
                    const hasSubRanges = (db.ranges || []).some(r => r.taskId === t.id && r.noticeName);
                    if (hasBaseRecords || (!hasSubRecords && !hasSubRanges)) {
                        uniqueTaskKeys.push({ taskId: t.id, noticeName: '', label: `${sub} - ${t.name}` });
                    }
                });
                if (db.ranges) {
                    db.ranges.forEach(r => {
                        if (r.noticeName) {
                            const t = tasksInSub.find(t => t.id === r.taskId);
                            if (t) {
                                const exists = uniqueTaskKeys.find(k => k.taskId === r.taskId && k.noticeName === r.noticeName);
                                if (!exists) {
                                    uniqueTaskKeys.push({ taskId: t.id, noticeName: r.noticeName, label: `${sub} - ${t.name} (${r.noticeName})` });
                                }
                            }
                        }
                    });
                }
                db.records.forEach(r => {
                    if(r.noticeName) {
                        const t = tasksInSub.find(t => t.id === r.taskId);
                        if(t) {
                            const exists = uniqueTaskKeys.find(k => k.taskId === r.taskId && k.noticeName === r.noticeName);
                            if(!exists) {
                                uniqueTaskKeys.push({ taskId: t.id, noticeName: r.noticeName, label: `${sub} - ${t.name} (${r.noticeName})` });
                            }
                        }
                    }
                });
                
                // 過濾並排序
                uniqueTaskKeys = uniqueTaskKeys.filter(k => {
                    const hasRange = (db.ranges || []).some(r => r.taskId === k.taskId && r.noticeName === k.noticeName && (r.range || r.date));
                    const hasRecords = (db.records || []).some(r => r.taskId === k.taskId && r.noticeName === k.noticeName);
                    return hasRange || hasRecords;
                });
                
                if (uniqueTaskKeys.length > 0) {
                    gradingTaskGroups[sub] = uniqueTaskKeys;
                }
            });
            
            const validSubjects = Object.keys(gradingTaskGroups);
            if (!validSubjects.includes(activeGradingSubject)) {
                activeGradingSubject = validSubjects.length > 0 ? validSubjects[0] : null;
            }
            
            renderGradingSubjects();
        }

        function renderGradingSubjects() {
            const container = document.getElementById('grading-subject-tabs');
            if (!container) return;
            
            const subjects = Object.keys(gradingTaskGroups);
            if (subjects.length === 0) {
                container.innerHTML = '<span class="text-gray-500 mb-2">目前沒有可批改的作業。</span>';
                document.getElementById('grading-task-buttons').innerHTML = '';
                document.getElementById('grading-student-list').innerHTML = '<tr><td colspan="3" class="p-4 text-center text-gray-500">沒有可批改的作業</td></tr>';
                return;
            }

            let html = '';
            subjects.forEach(sub => {
                const isActive = (sub === activeGradingSubject);
                const baseCls = "px-6 py-2 rounded-t-lg font-bold border-t border-l border-r cursor-pointer transition-colors";
                const activeCls = isActive ? "bg-white text-blue-700 border-gray-300 border-b-0 -mb-[1px] shadow-sm relative z-10" : "bg-gray-100 text-gray-600 border-gray-300 hover:bg-gray-200 border-b";
                html += `<div class="${baseCls} ${activeCls}" onclick="selectGradingSubject('${sub}')">${sub}</div>`;
            });
            container.innerHTML = html;

            renderGradingTasks();
        }

        function selectGradingSubject(sub) {
            activeGradingSubject = sub;
            renderGradingSubjects();
        }

        window.gradingSearchQuery = '';
        function handleGradingSearch() {
            const input = document.getElementById('grading-search-input');
            window.gradingSearchQuery = input ? input.value.trim().toLowerCase() : '';
            renderGradingTasks();
        }

        window.selectGradingTaskBase = function(taskId) {
            activeGradingTaskValue = `${taskId}:::DUMMY_FORCE_RESET`;
            renderGradingTasks();
        }

        function renderGradingTasks() {
            const container = document.getElementById('grading-task-buttons');
            if (!activeGradingSubject || !gradingTaskGroups[activeGradingSubject]) {
                container.innerHTML = '<span class="text-gray-500">請先選擇上方科目</span>';
                renderGradingList();
                return;
            }

            // 反轉順序，讓最新建立的作業排在最上面
            let tasks = [...gradingTaskGroups[activeGradingSubject]].reverse();
            
            // 處理搜尋過濾
            const searchQ = window.gradingSearchQuery || '';
            let tasksMatchingSearch = [];
            if (searchQ) {
                tasksMatchingSearch = tasks.filter(k => {
                    const taskDef = db.tasks.find(t=>t.id===k.taskId);
                    const displayLabel = k.noticeName ? `${taskDef?.name} (${k.noticeName})` : taskDef?.name;
                    const createdDate = taskDef?.created || '';
                    return displayLabel.toLowerCase().includes(searchQ) || createdDate.includes(searchQ);
                });
                if (tasksMatchingSearch.length > 0) {
                    tasks = tasksMatchingSearch;
                }
            }
            
            if (tasks.length === 0) {
                container.innerHTML = '<span class="text-gray-500">沒有符合搜尋的作業</span>';
                activeGradingTaskValue = null;
                renderGradingList();
                return;
            }

            // 群組化 tasks by taskId
            const taskGroups = {};
            const baseTasksOrder = [];
            tasks.forEach(k => {
                if (!taskGroups[k.taskId]) {
                    taskGroups[k.taskId] = [];
                    baseTasksOrder.push(k.taskId);
                }
                taskGroups[k.taskId].push(k);
            });

            let currentTaskId = activeGradingTaskValue ? activeGradingTaskValue.split(':::')[0] : null;
            
            if (currentTaskId && !taskGroups[currentTaskId]) {
                currentTaskId = null;
                activeGradingTaskValue = null;
            }
            
            if (!activeGradingTaskValue && tasks.length > 0) {
                currentTaskId = baseTasksOrder[0];
                const firstTask = taskGroups[currentTaskId][0];
                activeGradingTaskValue = `${firstTask.taskId}:::${firstTask.noticeName}`;
            } else if (currentTaskId && taskGroups[currentTaskId]) {
                // Ensure the specific noticeName is still available
                const stillExists = taskGroups[currentTaskId].some(k => `${k.taskId}:::${k.noticeName}` === activeGradingTaskValue);
                if (!stillExists) {
                    const firstTask = taskGroups[currentTaskId][0];
                    activeGradingTaskValue = `${firstTask.taskId}:::${firstTask.noticeName}`;
                }
            }

            let html = '<div class="flex flex-col sm:flex-row gap-2">';
            
            // 1. Base Task Select
            html += `
                <div class="relative w-full sm:w-48 inline-block flex-shrink-0">
                    <select onchange="selectGradingTaskBase(this.value)" class="w-full pl-4 pr-10 py-2.5 rounded-lg border border-gray-300 shadow-sm text-gray-800 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white cursor-pointer appearance-none text-base">
            `;
            baseTasksOrder.forEach(tid => {
                const taskDef = db.tasks.find(t=>t.id===tid);
                const isSelected = (tid === currentTaskId) ? 'selected' : '';
                html += `<option value="${tid}" ${isSelected}>${taskDef?.name}</option>`;
            });
            html += `
                    </select>
                    <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-500">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                    </div>
                </div>
            `;
            
            // 2. Range Select (NoticeName)
            const currentGroup = taskGroups[currentTaskId] || [];
            const hasRealRanges = currentGroup.length > 1 || (currentGroup.length === 1 && currentGroup[0].noticeName !== "");
            
            if (hasRealRanges) {
                html += `
                    <div class="relative w-full sm:w-48 inline-block flex-shrink-0">
                        <select onchange="selectGradingTask('${currentTaskId}:::' + this.value)" class="w-full pl-4 pr-10 py-2.5 rounded-lg border border-gray-300 shadow-sm text-gray-800 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white cursor-pointer appearance-none text-base">
                `;
                currentGroup.forEach(k => {
                    const isSelected = (`${k.taskId}:::${k.noticeName}` === activeGradingTaskValue) ? 'selected' : '';
                    const displayLabel = k.noticeName ? k.noticeName : '全部範圍';
                    html += `<option value="${k.noticeName}" ${isSelected}>${displayLabel}</option>`;
                });
                html += `
                        </select>
                        <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-500">
                            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                        </div>
                    </div>
                `;
            }
            
            html += `
                <button onclick="promptNewGradingRange('${currentTaskId}')" class="ml-2 px-3 py-2 bg-blue-50 text-blue-600 font-bold rounded-lg hover:bg-blue-100 transition shadow-sm border border-blue-200" style="white-space: nowrap;">
                    ➕ 新增登記欄位
                </button>
            `;
            
            html += '</div>';
            container.innerHTML = html;
            
            renderGradingList();
        }

        function promptNewGradingRange(taskId) {
            const taskDef = db.tasks.find(t => t.id === taskId);
            let defaultVal = '';
            
            if (taskDef && taskDef.subject === '聯絡簿') {
                const tmr = new Date();
                tmr.setDate(tmr.getDate() + 1);
                defaultVal = `${tmr.getFullYear()}/${(tmr.getMonth()+1).toString().padStart(2,'0')}/${tmr.getDate().toString().padStart(2,'0')}`;
            }

            const noticeName = prompt(`為「${taskDef ? taskDef.name : ''}」新增一個批改範圍/日期：\n(如為聯絡簿，可直接使用預設的明日日期)`, defaultVal);
            if (noticeName && noticeName.trim() !== '') {
                const val = noticeName.trim();
                if (!db.ranges) db.ranges = [];
                const existing = db.ranges.find(r => r.taskId === taskId && r.noticeName === val);
                if (!existing) {
                    // 設定 date 為 val，這樣 buildGradingKeys 才會判定 hasRange = true
                    db.ranges.push({ taskId: taskId, noticeName: val, range: '', date: val });
                    saveData();
                    
                    activeGradingTaskValue = `${taskId}:::${val}`;
                    renderGradingTab(); 
                    
                    showUndoToast(`已建立「${val}」，您可以開始預先登記了！`);
                } else {
                    showAlert('提示', '這個欄位/日期已經存在囉！');
                    activeGradingTaskValue = `${taskId}:::${val}`;
                    renderGradingTasks();
                }
            }
        }

        function selectGradingTask(val) {
            activeGradingTaskValue = val;
            renderGradingTasks();
        }

        function renderGradingList() {
            const tbody = document.getElementById('grading-student-list');
            if(!activeGradingTaskValue) {
                tbody.innerHTML = '<tr><td colspan="3" class="p-4 text-center text-gray-500">請選擇上方作業以進行批改</td></tr>';
                return;
            }
            
            const [taskId, noticeName] = activeGradingTaskValue.split(':::');
            
            const taskDef = db.tasks.find(t => t.id === taskId);
            const taskDateStr = getTaskDate(taskId, noticeName);
            const deadlineStr = (taskDef && taskDef.deadline) ? taskDef.deadline : taskDateStr;
            
            let bodyHTML = '';
            
            // 處理學生搜尋過濾
            const searchQ = window.gradingSearchQuery || '';
            let filteredStudents = db.students;
            
            if (searchQ) {
                const studentsMatchingSearch = db.students.filter(s => {
                    const studentIdStr = s.id.toString();
                    const studentName = s.name.toLowerCase();
                    return studentIdStr.includes(searchQ) || studentName.includes(searchQ);
                });
                
                const displayLabel = noticeName ? `${taskDef?.name} (${noticeName})` : taskDef?.name;
                const createdDate = taskDef?.created || '';
                const taskMatchesSearch = (displayLabel && displayLabel.toLowerCase().includes(searchQ)) || createdDate.includes(searchQ);
                
                if (studentsMatchingSearch.length > 0) {
                    // 有匹配的學生，過濾名單
                    filteredStudents = studentsMatchingSearch;
                } else if (taskMatchesSearch) {
                    // 沒有匹配的學生，但匹配目前的作業 (表示使用者是在搜尋這項作業)，所以保留所有學生
                    filteredStudents = db.students;
                } else {
                    // 兩者皆不匹配，找不到資料
                    filteredStudents = [];
                }
            }

            if (filteredStudents.length === 0) {
                tbody.innerHTML = '<tr><td colspan="3" class="p-4 text-center text-gray-500">找不到符合條件的學生</td></tr>';
                return;
            }

            filteredStudents.forEach(s => {
                const record = db.records.find(r => r.studentId === s.id && r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
                
                let missingText = (taskDef?.subject === '聯絡簿') ? '沒帶' : '缺交';
                let statusHTML = `<span class="text-red-700 font-bold bg-red-50 px-2 py-1 rounded border border-red-200 shadow-sm">${missingText}</span>`;
                let currentStatusType = 'missing';
                
                if (record) {
                    let isLate = false;
                    const hasLateTag = (record.timestamp && record.timestamp.includes('[遲交]')) || (record.fullTimestamp && record.fullTimestamp.includes('[遲交]'));
                    if (hasLateTag || record.manualStatus === 'late') isLate = true;
                    else if (record.manualStatus === 'ontime') isLate = false;
                    
                    const rawTs = (record.timestamp || record.fullTimestamp || '').toString().trim();
                    const statusName = getLeaveName(record.manualStatus) || (record.manualStatus ? record.manualStatus.toString() : '');
                    const isMakeUpLeave = statusName.includes('請假補交') || statusName.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');

                    if (isMakeUpLeave) {
                        statusHTML = `<span class="text-teal-700 font-bold bg-teal-50 px-2 py-1 rounded border border-teal-200 shadow-sm">請假補交 (${record.timestamp || rawTs})</span>`;
                        currentStatusType = 'leave_custom_請假補交';
                    } else if (isLeaveStatus(record.manualStatus)) {
                        const lName = getLeaveName(record.manualStatus);
                        statusHTML = `<span class="text-blue-700 font-bold bg-blue-100 px-2 py-1 rounded border border-blue-200 shadow-sm">${lName}</span>`;
                        currentStatusType = record.manualStatus;
                    } else if (isLate) {
                        statusHTML = `<span class="text-yellow-700 font-bold bg-yellow-100 px-2 py-1 rounded border border-yellow-200 shadow-sm">遲交 (${record.timestamp})</span>`;
                        currentStatusType = 'late';
                    } else {
                        statusHTML = `<span class="text-green-700 font-bold bg-green-100 px-2 py-1 rounded border border-green-200 shadow-sm">準時 (${record.timestamp})</span>`;
                        currentStatusType = 'ontime';
                    }
                }
                
                bodyHTML += `
                <tr class="hover:bg-gray-50">
                    <td class="p-3 border-b font-semibold text-lg">${s.name}</td>
                    <td class="p-3 border-b">${statusHTML}</td>
                    <td class="p-3 border-b flex gap-2 flex-wrap">
                        <button onclick="updateStudentTaskStatus(${s.id}, '${taskId}', '${noticeName}', 'missing')" class="px-4 py-2 rounded font-bold shadow-sm transition-colors ${currentStatusType === 'missing' ? 'bg-gray-200 text-gray-400 cursor-not-allowed border' : 'bg-red-100 hover:bg-red-200 text-red-800 border border-red-200'}" ${currentStatusType === 'missing' ? 'disabled' : ''}>${taskDef?.subject === '聯絡簿' ? '沒帶' : '退回 (缺交)'}</button>
                        <button onclick="updateStudentTaskStatus(${s.id}, '${taskId}', '${noticeName}', 'late')" class="px-4 py-2 rounded font-bold shadow-sm transition-colors ${currentStatusType === 'late' ? 'bg-gray-200 text-gray-400 cursor-not-allowed border' : 'bg-yellow-100 hover:bg-yellow-200 text-yellow-800 border border-yellow-200'}" ${currentStatusType === 'late' ? 'disabled' : ''}>改為遲交</button>
                        <button onclick="updateStudentTaskStatus(${s.id}, '${taskId}', '${noticeName}', 'ontime')" class="px-4 py-2 rounded font-bold shadow-sm transition-colors ${currentStatusType === 'ontime' ? 'bg-gray-200 text-gray-400 cursor-not-allowed border' : 'bg-green-100 hover:bg-green-200 text-green-800 border border-green-200'}" ${currentStatusType === 'ontime' ? 'disabled' : ''}>標為準時</button>
                        ${(function(){
                            const tDef = db.tasks.find(t => t.id === taskId);
                            if (tDef && tDef.subject === '聯絡簿' && tDef.name === '聯絡簿') {
                                return `<div class="relative">
                                    <select onchange="handleLeaveSelect(this, ${s.id}, '${taskId}', '${noticeName}')" class="px-4 py-2 rounded font-bold shadow-sm transition-colors text-center cursor-pointer appearance-none outline-none ${isLeaveStatus(currentStatusType) ? 'bg-blue-600 text-white' : 'bg-blue-500 hover:bg-blue-600 text-white'}">
                                        <option value="" disabled selected>${isLeaveStatus(currentStatusType) ? '變更假別 ▼' : '設定請假 ▼'}</option>
                                        <option value="病假" class="text-black bg-white">病假</option>
                                        <option value="事假" class="text-black bg-white">事假</option>
                                        <option value="公假" class="text-black bg-white">公假</option>
                                        <option value="喪假" class="text-black bg-white">喪假</option>
                                        <option value="請假補交" class="text-teal-800 bg-white font-bold">請假補交</option>
                                        <option value="其他假別" class="text-black bg-white">其他假別</option>
                                    </select>
                                </div>`;
                            }
                            return '';
                        })()}
                    </td>
                </tr>`;
            });
            
            tbody.innerHTML = bodyHTML;
        }

        function updateStudentTaskStatus(studentId, taskId, noticeName, statusType) {
            const now = new Date();
            const timeString = `${now.getMonth()+1}/${now.getDate()} ${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
            const isMakeUpLeave = statusType && (statusType.includes('請假補交') || statusType.includes('請假補繳交') || (statusType.includes('補交') && !statusType.includes('遲交') && !statusType.includes('缺交')));
            const isLeave = isLeaveStatus(statusType);
            let recordTs;
            if (isMakeUpLeave) {
                recordTs = `[請假補交] ${timeString}`;
            } else if (isLeave) {
                recordTs = getLeaveName(statusType) || statusType;
            } else if (statusType === 'late') {
                recordTs = `[遲交] ${timeString}`;
            } else {
                recordTs = timeString;
            }
            
            const index = db.records.findIndex(r => r.studentId === studentId && r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
            
            if (statusType === 'missing') {
                if (index !== -1) db.records.splice(index, 1);
            } else {
                if (index !== -1) {
                    db.records[index].manualStatus = statusType;
                    db.records[index].timestamp = recordTs;
                    db.records[index].fullTimestamp = now.toISOString();
                } else {
                    db.records.push({ studentId, taskId, noticeName, timestamp: recordTs, manualStatus: statusType, fullTimestamp: now.toISOString() });
                }
            }
            
            saveData();
            // 更新本頁面清單
            renderGradingList();
            // 同步更新統計表
            renderStatistics();
            
            // 單向即時寫入雲端
            const newRec = db.records.find(r => r.studentId === studentId && r.taskId === taskId && (r.noticeName || '') === (noticeName || ''));
            syncToGoogleSheets(newRec ? [newRec] : []);
        }

        // ==========================================
        // 離線狀態與網路恢復自動監聽
        // ==========================================
        window.addEventListener('online', () => {
            console.log('網路連線已恢復，自動補傳離線佇列...');
            if (typeof flushOfflineSyncQueue === 'function') flushOfflineSyncQueue(false);
        });
        window.addEventListener('offline', () => {
            console.log('偵測到離線狀態');
            if (typeof updateSyncStatusBadge === 'function') updateSyncStatusBadge('offline', getOfflineQueue().length);
        });
        if (typeof document !== 'undefined') {
            document.addEventListener('DOMContentLoaded', () => {
                setTimeout(() => {
                    if (typeof restorePreScanRefreshState === 'function') {
                        restorePreScanRefreshState();
                    }
                    if (typeof updateSyncStatusBadge === 'function') {
                        const qCount = getOfflineQueue().length;
                        if (qCount > 0) {
                            updateSyncStatusBadge('offline', qCount);
                            if (navigator.onLine) flushOfflineSyncQueue(false);
                        } else {
                            updateSyncStatusBadge('synced');
                        }
                    }
                }, 800);
            });
        }

