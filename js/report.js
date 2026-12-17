// js/report.js

window._reportStyle = 'warm'; // 'warm' (溫馨正向通知單) | 'compact' (簡潔統計表)
window._reportPeriodMode = 'all'; // 'all' | 'range' | 'months'

function escapeReportHtml(str) {
    return (str === null || str === undefined ? '' : String(str))
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function setReportStyle(style) {
    window._reportStyle = (style === 'compact') ? 'compact' : 'warm';
    const btnWarm = document.getElementById('report-style-warm');
    const btnCompact = document.getElementById('report-style-compact');
    if (btnWarm && btnCompact) {
        if (window._reportStyle === 'warm') {
            btnWarm.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-150 active:scale-95 bg-white text-amber-800 shadow-xs cursor-pointer';
            btnCompact.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 active:scale-95 text-slate-600 hover:text-slate-900 cursor-pointer';
        } else {
            btnCompact.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-150 active:scale-95 bg-white text-slate-900 shadow-xs cursor-pointer';
            btnWarm.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 active:scale-95 text-slate-600 hover:text-slate-900 cursor-pointer';
        }
    }
    const previewContainer = document.getElementById('report-preview-container');
    if (previewContainer && !previewContainer.classList.contains('hidden')) {
        generateReport();
    }
}

function updateReportSelectionCounts() {
    const stuCount = document.querySelectorAll('.report-student-cb:checked').length;
    const taskCount = document.querySelectorAll('.report-task-cb:checked').length;
    const stuBadge = document.getElementById('report-student-count-badge');
    const taskBadge = document.getElementById('report-task-count-badge');
    if (stuBadge) stuBadge.textContent = `已選 ${stuCount} 位`;
    if (taskBadge) taskBadge.textContent = `已選 ${taskCount} 項`;
}

function getReportSessionDateObj(tid, nn) {
    const parseToDate = (val) => {
        if (!val) return null;
        if (typeof window.parseDateToEndOfDay === 'function') {
            return window.parseDateToEndOfDay(val);
        }
        const m = String(val).trim().match(/^(20\d{2})[-\/](\d{1,2})[-\/](\d{1,2})/);
        if (m) return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 23, 59, 59, 999);
        return null;
    };

    if (Array.isArray(db.ranges)) {
        const rg = db.ranges.find(x => x.taskId === tid && (x.noticeName || '') === (nn || ''));
        if (rg && (rg.date || rg.dueDate)) {
            const d = parseToDate(rg.date || rg.dueDate);
            if (d) return d;
        }
    }
    if (nn) {
        const d = parseToDate(nn);
        if (d) return d;
    }
    const recs = (db.records || []).filter(r => r.taskId === tid && (r.noticeName || '') === (nn || ''));
    let earliest = null;
    recs.forEach(r => {
        if (r.dueDate || r.date || r.sessionDate) {
            const d = parseToDate(r.dueDate || r.date || r.sessionDate);
            if (d && (!earliest || d.getTime() < earliest.getTime())) earliest = d;
            return;
        }
        const ts = (r.fullTimestamp || r.timestamp || '').toString().trim();
        if (!ts) return;
        const parsed = (typeof window.parseScanDateTime === 'function') ? window.parseScanDateTime(ts) : null;
        if (parsed && !isNaN(parsed.getTime())) {
            if (!earliest || parsed.getTime() < earliest.getTime()) earliest = parsed;
        }
    });
    return earliest;
}

function getAvailableReportMonths() {
    const monthSet = new Set();
    const addDate = (d) => {
        if (!d || isNaN(d.getTime())) return;
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthSet.add(ym);
    };

    if (Array.isArray(db.ranges)) {
        db.ranges.forEach(rg => {
            const d = getReportSessionDateObj(rg.taskId, rg.noticeName || '');
            addDate(d);
        });
    }
    const seenPairs = new Set();
    if (Array.isArray(db.records)) {
        db.records.forEach(r => {
            const key = `${r.taskId}||${r.noticeName || ''}`;
            if (seenPairs.has(key)) return;
            seenPairs.add(key);
            const d = getReportSessionDateObj(r.taskId, r.noticeName || '');
            addDate(d);
        });
    }
    if (monthSet.size === 0) {
        addDate(new Date());
    }
    return Array.from(monthSet).sort();
}

function renderReportMonths() {
    const container = document.getElementById('report-months-container');
    if (!container) return;
    const prevChecked = new Set(Array.from(document.querySelectorAll('.report-month-cb:checked')).map(cb => cb.value));
    const hasPrev = document.querySelectorAll('.report-month-cb').length > 0;
    const months = getAvailableReportMonths();

    container.innerHTML = months.map(ym => {
        const [y, m] = ym.split('-');
        const checked = hasPrev ? prevChecked.has(ym) : true;
        return `
            <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-amber-50/70 text-xs font-bold text-slate-700 cursor-pointer select-none transition-colors">
                <input type="checkbox" class="report-month-cb w-4 h-4 rounded text-amber-600 focus:ring-amber-500" value="${ym}" ${checked ? 'checked' : ''} onchange="onReportPeriodChanged()">
                <span class="tabular-nums">${y}年 ${m}月</span>
            </label>
        `;
    }).join('');
    updateReportPeriodBadge();
}

function renderReportMonthlyRangeSelects() {
    const startSel = document.getElementById('report-monthly-start');
    const endSel = document.getElementById('report-monthly-end');
    if (!startSel || !endSel) return;

    const prevStart = startSel.value;
    const prevEnd = endSel.value;
    const months = getAvailableReportMonths();
    const optionsHtml = months.map(ym => {
        const [y, m] = ym.split('-');
        return `<option value="${ym}">${y}年 ${m}月</option>`;
    }).join('');

    startSel.innerHTML = optionsHtml;
    endSel.innerHTML = optionsHtml;

    if (months.length > 0) {
        startSel.value = months.includes(prevStart) ? prevStart : months[0];
        endSel.value = months.includes(prevEnd) ? prevEnd : months[months.length - 1];
    }
}

function toggleReportMonthlyOptions() {
    const cb = document.getElementById('report-include-monthly');
    const wrap = document.getElementById('report-monthly-range-wrap');
    const isChecked = !!(cb && cb.checked);
    if (wrap) {
        wrap.classList.toggle('hidden', !isChecked);
        wrap.classList.toggle('flex', isChecked);
    }
    if (isChecked) {
        renderReportMonthlyRangeSelects();
    }
    onReportMonthlyRangeChanged();
}

function onReportMonthlyRangeChanged() {
    updateReportPeriodBadge();
    const previewContainer = document.getElementById('report-preview-container');
    if (previewContainer && !previewContainer.classList.contains('hidden')) {
        const startSel = document.getElementById('report-monthly-start');
        const endSel = document.getElementById('report-monthly-end');
        if (startSel && endSel && startSel.value && endSel.value && startSel.value > endSel.value) {
            return;
        }
        generateReport();
    }
}

function setReportPeriodMode(mode) {
    window._reportPeriodMode = (mode === 'range' || mode === 'months') ? mode : 'all';
    const modes = ['all', 'range', 'months'];
    modes.forEach(m => {
        const btn = document.getElementById(`report-period-mode-${m}`);
        if (!btn) return;
        if (m === window._reportPeriodMode) {
            btn.className = 'px-3 py-1 rounded-lg text-xs font-bold transition-all duration-100 active:scale-95 bg-white text-slate-900 shadow-xs cursor-pointer';
        } else {
            btn.className = 'px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-100 active:scale-95 text-slate-600 hover:text-slate-900 cursor-pointer';
        }
    });

    const allPanel = document.getElementById('report-period-all-panel');
    const rangePanel = document.getElementById('report-period-range-panel');
    const monthsPanel = document.getElementById('report-period-months-panel');
    if (allPanel) {
        allPanel.classList.toggle('hidden', window._reportPeriodMode !== 'all');
        allPanel.classList.toggle('flex', window._reportPeriodMode === 'all');
    }
    if (rangePanel) {
        rangePanel.classList.toggle('hidden', window._reportPeriodMode !== 'range');
        rangePanel.classList.toggle('flex', window._reportPeriodMode === 'range');
    }
    if (monthsPanel) {
        monthsPanel.classList.toggle('hidden', window._reportPeriodMode !== 'months');
    }
    if (window._reportPeriodMode === 'months') {
        renderReportMonths();
    } else if (window._reportPeriodMode === 'all') {
        renderReportMonthlyRangeSelects();
    }
    onReportPeriodChanged();
}

function selectAllReportMonths(check) {
    document.querySelectorAll('.report-month-cb').forEach(cb => cb.checked = check);
    onReportPeriodChanged();
}

function updateReportPeriodBadge() {
    const badge = document.getElementById('report-period-summary-badge');
    if (!badge) return;
    if (window._reportPeriodMode === 'range') {
        const s = (document.getElementById('report-date-start') || {}).value || '';
        const e = (document.getElementById('report-date-end') || {}).value || '';
        if (!s && !e) {
            badge.textContent = '日期時段（不限）';
        } else {
            badge.textContent = `${s ? s.replace(/-/g, '/') : '不限'} ～ ${e ? e.replace(/-/g, '/') : '不限'}`;
        }
        badge.className = 'text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 tabular-nums';
    } else if (window._reportPeriodMode === 'months') {
        const checked = Array.from(document.querySelectorAll('.report-month-cb:checked')).map(cb => cb.value.replace('-', '/'));
        badge.textContent = checked.length > 0 ? `已選 ${checked.length} 個月 (${checked.join('、')})` : '尚未勾選月份';
        badge.className = checked.length > 0
            ? 'text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 tabular-nums'
            : 'text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700';
    } else {
        const incMonthly = document.getElementById('report-include-monthly');
        if (incMonthly && incMonthly.checked) {
            const ms = (document.getElementById('report-monthly-start') || {}).value || '';
            const me = (document.getElementById('report-monthly-end') || {}).value || '';
            const rangeStr = (ms && me) ? `${ms.replace('-', '/')}～${me.replace('-', '/')}` : '全部月份';
            badge.textContent = `全部期間（含歷月 ${rangeStr}）`;
            badge.className = 'text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 tabular-nums';
        } else {
            badge.textContent = '全部期間';
            badge.className = 'text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-200/80 text-slate-700';
        }
    }
}

function onReportPeriodChanged() {
    updateReportPeriodBadge();
    const previewContainer = document.getElementById('report-preview-container');
    if (previewContainer && !previewContainer.classList.contains('hidden')) {
        if (window._reportPeriodMode === 'months' && document.querySelectorAll('.report-month-cb:checked').length === 0) {
            return;
        }
        generateReport();
    }
}

function getReportPeriodFilter() {
    const mode = window._reportPeriodMode || 'all';
    if (mode === 'range') {
        const startStr = ((document.getElementById('report-date-start') || {}).value || '').trim();
        const endStr = ((document.getElementById('report-date-end') || {}).value || '').trim();
        let startDate = null;
        let endDate = null;
        if (startStr) {
            const [y, m, d] = startStr.split('-').map(Number);
            startDate = new Date(y, m - 1, d, 0, 0, 0, 0);
        }
        if (endStr) {
            const [y, m, d] = endStr.split('-').map(Number);
            endDate = new Date(y, m - 1, d, 23, 59, 59, 999);
        }
        if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
            return { error: '起始日期不能晚於結束日期，請重新選擇！' };
        }
        const label = (!startStr && !endStr)
            ? ''
            : `統計區間：${startStr ? startStr.replace(/-/g, '/') : '不限'} ～ ${endStr ? endStr.replace(/-/g, '/') : '不限'}`;
        return { mode: 'range', startDate, endDate, displayLabel: label };
    }
    if (mode === 'months') {
        const monthsList = Array.from(document.querySelectorAll('.report-month-cb:checked')).map(cb => cb.value).sort();
        if (monthsList.length === 0) {
            return { error: '請至少勾選一個月份！' };
        }
        const monthsSet = new Set(monthsList);
        const label = `統計月份：${monthsList.map(m => m.replace('-', '/')).join('、')}`;
        return { mode: 'months', monthsSet, monthsList, displayLabel: label };
    }
    return { mode: 'all', displayLabel: '' };
}

function isNoticeInReportPeriod(tid, nn, filter) {
    if (!filter || filter.mode === 'all') return true;
    const d = getReportSessionDateObj(tid, nn);
    if (!d || isNaN(d.getTime())) return false;
    if (filter.mode === 'range') {
        if (filter.startDate && d.getTime() < filter.startDate.getTime()) return false;
        if (filter.endDate && d.getTime() > filter.endDate.getTime()) return false;
        return true;
    }
    if (filter.mode === 'months') {
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        return filter.monthsSet.has(ym);
    }
    return true;
}

// 初始化報表頁籤：載入學生清單與作業清單
function renderReportTab() {
    renderReportStudents();
    renderReportTasks();
    renderReportMonths();
    renderReportMonthlyRangeSelects();
    updateReportSelectionCounts();
    updateReportPeriodBadge();
}

function renderReportStudents() {
    const container = document.getElementById('report-students-container');
    if (!container) return;
    container.innerHTML = '';

    if (!db.students || db.students.length === 0) {
        container.innerHTML = '<div class="text-gray-500 p-2 col-span-full">尚未建立學生名單</div>';
        updateReportSelectionCounts();
        return;
    }

    db.students.forEach(s => {
        const label = document.createElement('label');
        label.className = 'w-1/2 sm:w-1/3 md:w-1/4 lg:w-1/5 flex items-center gap-2 p-1.5 hover:bg-amber-50/70 rounded-lg cursor-pointer transition-colors';
        label.innerHTML = `
            <input type="checkbox" class="report-student-cb rounded text-amber-600 focus:ring-amber-500" value="${s.id}" checked onchange="updateReportSelectionCounts()">
            <span class="truncate text-slate-700">${escapeReportHtml(s.id)} ${escapeReportHtml(s.name)}</span>
        `;
        container.appendChild(label);
    });
    updateReportSelectionCounts();
}

function renderReportTasks() {
    const container = document.getElementById('report-tasks-container');
    if (!container) return;
    container.innerHTML = '';

    if (!db.tasks || db.tasks.length === 0) {
        container.innerHTML = '<div class="text-gray-500 p-2">尚未建立作業項目</div>';
        updateReportSelectionCounts();
        return;
    }

    const grouped = {};
    db.tasks.forEach(t => {
        if (!grouped[t.subject]) grouped[t.subject] = [];
        grouped[t.subject].push(t);
    });

    let html = '';
    for (const [subject, tasks] of Object.entries(grouped)) {
        const accId = 'report-acc-' + subject;
        html += `
            <div class="border border-slate-200/80 rounded-xl mb-2 overflow-hidden">
                <button type="button" onclick="toggleAccordion('${accId}')" class="w-full text-left px-4 py-2 bg-amber-50/80 hover:bg-amber-100/80 font-bold text-amber-900 flex justify-between items-center border-b border-amber-200/70 transition-colors cursor-pointer">
                    <span>${escapeReportHtml(subject)} <span class="text-xs font-normal text-amber-700">(${tasks.length})</span></span>
                    <svg id="${accId}-icon" class="w-4 h-4 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>
                <div id="${accId}" class="hidden flex-col bg-white">
                    ${tasks.map(t => {
                        const typeStr = t.type === 'fixed' ? '[固]' : '[浮]';
                        return `
                        <label class="flex items-center space-x-2 px-4 py-2 hover:bg-slate-50 rounded-none cursor-pointer border-b last:border-b-0 border-slate-100 transition-colors">
                            <input type="checkbox" value="${escapeReportHtml(t.id)}" class="report-task-cb w-4 h-4 text-amber-600 rounded focus:ring-amber-500" data-subject="${escapeReportHtml(t.subject)}" data-type="${escapeReportHtml(t.type)}" onchange="updateReportSelectionCounts()">
                            <span class="text-sm text-slate-700">${typeStr} ${escapeReportHtml(t.name)}</span>
                        </label>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }
    container.innerHTML = html;
    updateReportSelectionCounts();
}

function selectFixedTasksReport() {
    const cbs = Array.from(document.querySelectorAll('.report-task-cb')).filter(cb => cb.dataset.type === 'fixed');
    if (cbs.length === 0) return;
    const allChecked = cbs.every(cb => cb.checked);
    cbs.forEach(cb => cb.checked = !allChecked);
    updateReportSelectionCounts();
}

function selectFloatingTasksReport() {
    const cbs = Array.from(document.querySelectorAll('.report-task-cb')).filter(cb => cb.dataset.type === 'floating');
    if (cbs.length === 0) return;
    const allChecked = cbs.every(cb => cb.checked);
    cbs.forEach(cb => cb.checked = !allChecked);
    updateReportSelectionCounts();
}

function selectSubjectTasksReport(subject) {
    const cbs = Array.from(document.querySelectorAll('.report-task-cb')).filter(cb => cb.dataset.subject === subject);
    if (cbs.length === 0) return;
    const allChecked = cbs.every(cb => cb.checked);
    cbs.forEach(cb => cb.checked = !allChecked);
    updateReportSelectionCounts();
}

function selectAllReportStudents(check) {
    document.querySelectorAll('.report-student-cb').forEach(cb => cb.checked = check);
    updateReportSelectionCounts();
}

function selectAllReportTasks(check) {
    document.querySelectorAll('.report-task-cb').forEach(cb => cb.checked = check);
    updateReportSelectionCounts();
}

// 依據學生表現動態產出正向教育鼓勵評語
function buildPositiveEncouragement(studentName, onTimeRate, lateRate, submitRate, missingCount, perfectItems) {
    const nameStr = escapeReportHtml(studentName);
    const highlightText = perfectItems.length > 0
        ? `特別值得肯定的是，在「${perfectItems.slice(0, 3).map(escapeReportHtml).join('、')}」${perfectItems.length > 3 ? '等項目' : ''}表現出 100% 準時完成的好習慣！`
        : '';

    if (onTimeRate >= 95 && missingCount === 0) {
        return {
            badge: '🌟 自律小達人',
            tone: 'emerald',
            text: `${nameStr}本階段的作業表現非常亮眼！幾乎每一份作業都能準時且用心完成，展現出極佳的責任感與時間管理能力。${highlightText}請家長不吝給予大大的擁抱與肯定，讓這份自信持續發光！`
        };
    }
    if (onTimeRate >= 85 && missingCount === 0) {
        return {
            badge: '✨ 穩健成長中',
            tone: 'emerald',
            text: `${nameStr}本階段所有作業皆已完成，整體表現相當穩定！${highlightText}少數稍晚繳交的項目，只要稍微調整放學後的作息節奏，相信很快就能更加從容準時，一起為孩子的努力喝采！`
        };
    }
    if (submitRate >= 90 && missingCount <= 1) {
        return {
            badge: '🌱 負責任的好孩子',
            tone: 'amber',
            text: `${nameStr}很有責任感，絕大多數的作業都有努力完成！${highlightText}${lateRate >= 15 ? '接下來我們一起練習提早安排寫作業的時間，減少趕工與遲交的壓力，' : ''}${missingCount === 1 ? '目前僅剩 1 項作業待補齊，' : ''}邀請家長溫柔陪伴與鼓勵，陪孩子一步步建立更有餘裕的學習節奏。`
        };
    }
    if (missingCount <= 2) {
        return {
            badge: '💛 持續進步中',
            tone: 'amber',
            text: `${nameStr}已經完成了大部分的作業，值得先肯定孩子的付出！${highlightText}目前尚有 ${missingCount} 項待補交項目，邀請家長與孩子一起檢視聯絡簿與書包，安排輕鬆的時間逐一補齊，累積完成任務的成就感！`
        };
    }
    return {
        badge: '🤝 親師攜手陪伴',
        tone: 'warm',
        text: `學習習慣的養成需要時間與耐心的陪伴。${nameStr}在部分作業上已經展現努力，${highlightText}本階段尚有 ${missingCount} 項作業待完成${lateRate >= 20 ? '，部分項目也較晚繳交' : ''}。歡迎親師一起陪伴孩子建立「每天固定時段完成並檢查作業」的小節奏，不急不躁，我們一起陪孩子慢慢進步！`
    };
}

function generateReport() {
    const selectedStudentIds = Array.from(document.querySelectorAll('.report-student-cb:checked')).map(cb => cb.value);
    const selectedTaskVals = Array.from(document.querySelectorAll('.report-task-cb:checked')).map(cb => cb.value);

    if (selectedStudentIds.length === 0) {
        showAlert('提示', "請至少選擇一位學生！");
        return;
    }
    if (selectedTaskVals.length === 0) {
        showAlert('提示', "請至少選擇一項作業！");
        return;
    }

    const periodFilter = getReportPeriodFilter();
    if (periodFilter.error) {
        showAlert('提示', periodFilter.error);
        return;
    }

    const incMonthlyEl = document.getElementById('report-include-monthly');
    const includeMonthlyHistory = (periodFilter.mode === 'all') && !!(incMonthlyEl && incMonthlyEl.checked);
    const monthlyStartVal = ((document.getElementById('report-monthly-start') || {}).value || '').trim();
    const monthlyEndVal = ((document.getElementById('report-monthly-end') || {}).value || '').trim();
    if (includeMonthlyHistory && monthlyStartVal && monthlyEndVal && monthlyStartVal > monthlyEndVal) {
        showAlert('提示', '歷月繳交率紀錄的起始月份不能晚於結束月份，請重新選擇！');
        return;
    }

    const isWarmStyle = window._reportStyle !== 'compact';
    const customTitleEl = document.getElementById('report-custom-title');
    const teacherNoteEl = document.getElementById('report-teacher-note');
    const includeEncEl = document.getElementById('report-include-encourage');
    const includeSigEl = document.getElementById('report-include-signature');

    const reportTitle = (customTitleEl && customTitleEl.value.trim())
        ? customTitleEl.value.trim()
        : (isWarmStyle ? '學習成長與作業繳交溫馨通知單' : '個人作業繳交狀況統計表');
    const customTeacherNote = (teacherNoteEl && teacherNoteEl.value.trim()) ? teacherNoteEl.value.trim() : '';
    const includeEncourage = includeEncEl ? includeEncEl.checked : true;
    const includeSignature = includeSigEl ? includeSigEl.checked : true;

    const classHeaderText = [
        (db.classInfo && db.classInfo.schoolName) || '',
        (db.classInfo && db.classInfo.academicYear) ? `${db.classInfo.academicYear}學年度` : '',
        (db.classInfo && db.classInfo.semester) || '',
        (db.classInfo && db.classInfo.className) || ''
    ].filter(Boolean).join(' ');

    const generatedDateObj = new Date();
    const generatedTimeStr = generatedDateObj.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const exportTimestampStr = `${generatedDateObj.getFullYear()}/${String(generatedDateObj.getMonth() + 1).padStart(2, '0')}/${String(generatedDateObj.getDate()).padStart(2, '0')} ${String(generatedDateObj.getHours()).padStart(2, '0')}:${String(generatedDateObj.getMinutes()).padStart(2, '0')}`;

    let printHTML = `
        <!DOCTYPE html>
        <html lang="zh-Hant">
        <head>
            <meta charset="UTF-8">
            <title>${escapeReportHtml(reportTitle)}</title>
            <style>
                @page { size: A4 portrait; margin: 0.85cm 1.1cm; }
                * { box-sizing: border-box; }
                body {
                    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
                    font-optical-sizing: auto;
                    -webkit-font-smoothing: antialiased;
                    margin: 0;
                    padding: 18px 14px;
                    color: #1c1917;
                    background: #f5f5f4;
                    line-height: 1.42;
                }
                .page {
                    width: 210mm;
                    max-width: 100%;
                    margin: 0 auto 20px auto;
                    background: #ffffff;
                    border-radius: 14px;
                    box-shadow: 0 10px 32px rgba(28, 25, 23, 0.08), 0 1px 3px rgba(28, 25, 23, 0.05);
                    padding: 10mm 12mm 9mm 12mm;
                    position: relative;
                    page-break-after: always;
                    break-after: page;
                }
                .page:last-child { page-break-after: auto; break-after: auto; margin-bottom: 0; }
                .page-inner {
                    display: flex;
                    flex-direction: column;
                }

                /* Header */
                .notice-header {
                    background: linear-gradient(135deg, #fffbf5 0%, #fef3e2 100%);
                    border: 1px solid #f5d8a8;
                    border-radius: 11px;
                    padding: 10px 14px;
                    margin-bottom: 9px;
                }
                .notice-header.compact {
                    background: #f8fafc;
                    border-color: #e2e8f0;
                    padding: 9px 14px;
                }
                .header-top {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 4px;
                }
                .eyebrow {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    font-size: 8pt;
                    font-weight: 700;
                    letter-spacing: 0.04em;
                    color: #9a5b13;
                    background: rgba(255, 255, 255, 0.85);
                    border: 1px solid #f5d8a8;
                    padding: 1px 9px;
                    border-radius: 999px;
                }
                .class-meta {
                    font-size: 8.5pt;
                    color: #78716c;
                    font-weight: 600;
                    letter-spacing: 0.01em;
                }
                .notice-title {
                    font-size: 15.5pt;
                    font-weight: 800;
                    letter-spacing: -0.02em;
                    line-height: 1.22;
                    color: #1c1917;
                    margin: 2px 0 6px 0;
                }
                .student-greeting {
                    display: flex;
                    justify-content: space-between;
                    align-items: baseline;
                    flex-wrap: wrap;
                    gap: 8px;
                    padding-top: 6px;
                    border-top: 1px dashed rgba(180, 130, 70, 0.35);
                    font-size: 9.8pt;
                    color: #44403c;
                }
                .student-name-pill {
                    font-size: 11.2pt;
                    font-weight: 800;
                    color: #1c1917;
                }
                .date-pill {
                    font-size: 8.2pt;
                    color: #78716c;
                    font-variant-numeric: tabular-nums;
                }

                /* Hero KPI Summary Cards */
                .kpi-grid {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 8px;
                    margin-bottom: 9px;
                }
                .kpi-card {
                    border-radius: 10px;
                    padding: 8px 10px;
                    border: 1px solid #d6d3d1;
                    background: #fafaf9;
                }
                .kpi-card.ontime { background: #f0fdf4; border: 1px solid #86efac; }
                .kpi-card.late { background: #fffbeb; border: 1.5px dashed #b45309; }
                .kpi-card.submit { background: #eff6ff; border: 1px solid #93c5fd; }
                .kpi-card.missing { background: #fff1f2; border: 2px solid #9f1239; }
                .kpi-card.perfect { background: #ecfdf5; border: 1px solid #6ee7b7; }
                .kpi-head-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 4px;
                    margin-bottom: 3px;
                }
                .kpi-label {
                    font-size: 8.5pt;
                    font-weight: 700;
                    letter-spacing: 0.02em;
                    color: #57534e;
                }
                .kpi-bw-tag {
                    font-size: 7pt;
                    font-weight: 800;
                    padding: 0px 5px;
                    border-radius: 999px;
                    white-space: nowrap;
                }
                .kpi-bw-warn {
                    border: 1px dashed #92400e;
                    color: #92400e;
                    background: rgba(255, 255, 255, 0.85);
                }
                .kpi-bw-alert {
                    background: #1c1917;
                    color: #ffffff;
                    border: 1px solid #1c1917;
                }
                .kpi-value {
                    font-size: 17pt;
                    font-weight: 800;
                    letter-spacing: -0.02em;
                    line-height: 1.15;
                    font-variant-numeric: tabular-nums;
                }
                .kpi-sub {
                    font-size: 8pt;
                    color: #78716c;
                    margin-top: 2px;
                    font-variant-numeric: tabular-nums;
                }
                .progress-track {
                    height: 4px;
                    background: rgba(15, 23, 42, 0.08);
                    border-radius: 999px;
                    overflow: hidden;
                    margin-top: 6px;
                }
                .progress-fill { height: 100%; border-radius: 999px; }

                /* Positive Encouragement Card */
                .encourage-card {
                    border-radius: 10px;
                    padding: 8px 12px;
                    margin-bottom: 9px;
                    border: 1px solid #d6d3d1;
                    border-left: 4px solid #16a34a;
                    background: #f7fee7;
                }
                .encourage-card.tone-emerald { background: #f0fdf4; border-color: #bbf7d0; border-left-color: #16a34a; }
                .encourage-card.tone-amber { background: #fffbeb; border-color: #fde68a; border-left-color: #d97706; }
                .encourage-card.tone-warm { background: #fff7ed; border-color: #fed7aa; border-left-color: #ea580c; }
                .encourage-head {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    margin-bottom: 4px;
                }
                .encourage-badge {
                    font-size: 8.5pt;
                    font-weight: 800;
                    color: #1c1917;
                    background: rgba(255, 255, 255, 0.85);
                    padding: 1px 9px;
                    border-radius: 999px;
                    border: 1px solid rgba(0, 0, 0, 0.08);
                }
                .encourage-title {
                    font-size: 9pt;
                    font-weight: 700;
                    color: #57534e;
                }
                .encourage-body {
                    font-size: 9.5pt;
                    color: #292524;
                    line-height: 1.55;
                    margin: 0;
                }
                .teacher-custom-note {
                    margin-top: 6px;
                    padding-top: 6px;
                    border-top: 1px dashed rgba(0, 0, 0, 0.12);
                    font-size: 9.2pt;
                    color: #44403c;
                }
                .editable-field {
                    border-radius: 6px;
                    transition: background-color 120ms ease, box-shadow 120ms ease;
                    cursor: text;
                }
                .editable-field:hover {
                    background: rgba(255, 255, 255, 0.65);
                    box-shadow: 0 0 0 1px rgba(217, 119, 6, 0.35);
                }
                .editable-field:focus {
                    outline: none;
                    background: #ffffff;
                    box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.55);
                    padding: 2px 5px;
                }
                .edit-hint-tag {
                    margin-left: auto;
                    font-size: 7.5pt;
                    color: #a16207;
                    background: rgba(255, 255, 255, 0.75);
                    border: 1px dashed #eab308;
                    padding: 1px 7px;
                    border-radius: 999px;
                    user-select: none;
                }

                /* Editorial Table (No harsh vertical grid) */
                .table-wrap {
                    border: 1px solid #e7e5e4;
                    border-radius: 10px;
                    overflow: hidden;
                    margin-bottom: 9px;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 9pt;
                    font-variant-numeric: tabular-nums;
                }
                thead th {
                    background: #fafaf9;
                    color: #57534e;
                    font-weight: 700;
                    font-size: 8.2pt;
                    letter-spacing: 0.02em;
                    padding: 6px 5px;
                    border-bottom: 1px solid #e7e5e4;
                    white-space: nowrap;
                }
                tbody td {
                    padding: 4.5px 5px;
                    border-bottom: 1px solid #f5f5f4;
                    color: #292524;
                    vertical-align: middle;
                }
                tbody tr:last-child td { border-bottom: none; }
                tbody tr:nth-child(even) { background: #fcfcfb; }
                .text-center { text-align: center; }
                .text-left { text-align: left; }
                .nowrap { white-space: nowrap; }

                .rate-pill {
                    display: inline-block;
                    padding: 1px 7px;
                    border-radius: 999px;
                    font-size: 8.5pt;
                    font-weight: 700;
                    min-width: 44px;
                    text-align: center;
                }
                .pill-green { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
                .pill-amber { background: #fef3c7; color: #92400e; border: 1.2px dashed #b45309; }
                .pill-rose { background: #ffe4e6; color: #9f1239; border: 1.8px solid #9f1239; font-weight: 800; text-decoration: underline; text-underline-offset: 2px; }
                .pill-neutral { background: #f5f5f4; color: #57534e; font-weight: 500; border: 1px solid transparent; }
                .bw-legend {
                    font-size: 7.8pt;
                    color: #57534e;
                    margin-bottom: 8px;
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 10px;
                }
                .bw-legend-item {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                }

                .all-done-tag {
                    color: #15803d;
                    font-size: 8.5pt;
                    font-weight: 600;
                }
                .missing-detail-text {
                    color: #be123c;
                    font-size: 8.8pt;
                    line-height: 1.4;
                }

                /* Leave & Remarks section */
                .section-title {
                    font-size: 10.5pt;
                    font-weight: 700;
                    color: #44403c;
                    margin: 6px 0 6px 0;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                .section-sub {
                    font-size: 8.5pt;
                    font-weight: 400;
                    color: #78716c;
                }
                .remarks-card {
                    border: 1px solid #fde68a;
                    border-left: 4px solid #d97706;
                    border-radius: 10px;
                    background: #fffbeb;
                    padding: 8px 12px;
                    margin-bottom: 9px;
                }
                .remarks-header {
                    display: flex;
                    align-items: baseline;
                    gap: 8px;
                    margin-bottom: 5px;
                }
                .remarks-title {
                    font-size: 10pt;
                    font-weight: 800;
                    color: #92400e;
                }
                .remarks-sub {
                    font-size: 8.3pt;
                    color: #a16207;
                }
                .remarks-intro {
                    font-size: 9pt;
                    color: #44403c;
                    margin: 0 0 6px 0;
                    line-height: 1.5;
                }
                .remarks-list {
                    margin: 0;
                    padding-left: 18px;
                    font-size: 9pt;
                    color: #292524;
                    line-height: 1.6;
                    font-variant-numeric: tabular-nums;
                }
                .remarks-list li {
                    margin-bottom: 3px;
                }
                .remarks-list li:last-child {
                    margin-bottom: 0;
                }
                .remark-task-name {
                    font-weight: 700;
                    color: #1c1917;
                }
                .remark-duration-pill {
                    display: inline-block;
                    background: #fef3c7;
                    border: 1px solid #fcd34d;
                    color: #92400e;
                    font-weight: 700;
                    font-size: 8.2pt;
                    padding: 0px 6px;
                    border-radius: 999px;
                    margin-left: 4px;
                }
                /* Monthly History Card */
                .monthly-card {
                    border: 1px solid #e7e5e4;
                    border-radius: 10px;
                    background: #ffffff;
                    overflow: hidden;
                    margin-bottom: 9px;
                }
                .monthly-card-header {
                    background: linear-gradient(135deg, #f8fafc 0%, #f0f9ff 100%);
                    border-bottom: 1px solid #e2e8f0;
                    padding: 5px 10px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                }
                .monthly-card-title {
                    font-size: 9.5pt;
                    font-weight: 800;
                    color: #1e293b;
                }
                .monthly-card-range {
                    font-size: 8.2pt;
                    font-weight: 600;
                    color: #64748b;
                    font-variant-numeric: tabular-nums;
                }
                .monthly-bar-wrap {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    justify-content: center;
                }
                .monthly-mini-bar {
                    width: 38px;
                    height: 5px;
                    background: #e7e5e4;
                    border-radius: 999px;
                    overflow: hidden;
                    display: inline-block;
                    vertical-align: middle;
                }
                .monthly-mini-fill {
                    height: 100%;
                    border-radius: 999px;
                }
                .trend-up-tag {
                    font-size: 7.5pt;
                    font-weight: 800;
                    color: #15803d;
                    margin-left: 2px;
                }

                /* Parent Signature & Feedback Box */
                .signature-box {
                    margin-top: 6px;
                    border: 1.5px dashed #d6d3d1;
                    border-radius: 10px;
                    padding: 8px 12px;
                    background: #fafaf9;
                }
                .sig-title {
                    font-size: 9pt;
                    font-weight: 700;
                    color: #44403c;
                    margin-bottom: 4px;
                }
                .sig-feedback-line {
                    font-size: 8.5pt;
                    color: #78716c;
                    border-bottom: 1px solid #d6d3d1;
                    padding-bottom: 10px;
                    margin-bottom: 8px;
                }
                .sig-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    font-size: 9.5pt;
                    color: #44403c;
                    gap: 16px;
                }
                .sig-field {
                    flex: 1;
                    display: flex;
                    align-items: flex-end;
                    gap: 6px;
                }
                .sig-line {
                    flex: 1;
                    border-bottom: 1px solid #a8a29e;
                    height: 16px;
                }

                .footer {
                    margin-top: 10px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    font-size: 8pt;
                    color: #a8a29e;
                    letter-spacing: 0.01em;
                }

                @media print {
                    body {
                        background: #ffffff;
                        padding: 0;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                    .page {
                        width: 100%;
                        max-width: none;
                        height: 278mm;
                        max-height: 278mm;
                        overflow: hidden;
                        margin: 0;
                        padding: 0;
                        border-radius: 0;
                        box-shadow: none;
                        page-break-after: always;
                        break-after: page;
                    }
                    .page:last-child {
                        page-break-after: auto;
                        break-after: auto;
                    }
                    .edit-hint-tag { display: none !important; }
                    .editable-field, .editable-field:hover, .editable-field:focus {
                        background: transparent !important;
                        box-shadow: none !important;
                        padding: 0 !important;
                    }
                }
                .exporting-pdf .edit-hint-tag { display: none !important; }
                .exporting-pdf .editable-field {
                    background: transparent !important;
                    box-shadow: none !important;
                }
                @media (prefers-reduced-motion: reduce) {
                    * { transition: none !important; animation: none !important; }
                }
            </style>
        </head>
        <body>
    `;

    function formatRatePct(val) {
        if (val === null || val === undefined || isNaN(val)) return '-';
        if (val === 100) return '100%';
        if (val === 0) return '0%';
        return `${val.toFixed(1)}%`;
    }

    // 準時率色彩與黑白雙重辨識門檻：>=90% 綠(無符號)、<90% 黃(▲虛線框)、<80% 紅(★粗框底線)
    function getOnTimeVisual(rate) {
        if (rate === null || rate === undefined || isNaN(rate)) {
            return { pill: 'pill-neutral', text: '#78716c', bar: '#a8a29e', card: '', symbol: '', kpiBadge: '' };
        }
        if (rate < 80) {
            return {
                pill: 'pill-rose', text: '#be123c', bar: '#1c1917', card: 'missing',
                symbol: '★ ',
                kpiBadge: '<span class="kpi-bw-tag kpi-bw-alert">★ 請加強關注</span>'
            };
        }
        if (rate < 90) {
            return {
                pill: 'pill-amber', text: '#b45309', bar: 'repeating-linear-gradient(45deg,#b45309,#b45309 3px,#fcd34d 3px,#fcd34d 6px)', card: 'late',
                symbol: '▲ ',
                kpiBadge: '<span class="kpi-bw-tag kpi-bw-warn">▲ 需留意</span>'
            };
        }
        return { pill: 'pill-green', text: '#15803d', bar: '#16a34a', card: 'ontime', symbol: '', kpiBadge: '' };
    }

    // 遲交率色彩與黑白雙重辨識門檻：<=10% 中性(無符號)、>10% 黃(▲虛線框)、>20% 紅(★粗框底線)
    function getLateVisual(rate) {
        if (rate === null || rate === undefined || isNaN(rate) || rate <= 10) {
            return { pill: 'pill-neutral', text: '#57534e', bar: '#94a3b8', card: '', symbol: '', kpiBadge: '' };
        }
        if (rate > 20) {
            return {
                pill: 'pill-rose', text: '#be123c', bar: '#1c1917', card: 'missing',
                symbol: '★ ',
                kpiBadge: '<span class="kpi-bw-tag kpi-bw-alert">★ 請加強關注</span>'
            };
        }
        return {
            pill: 'pill-amber', text: '#b45309', bar: 'repeating-linear-gradient(45deg,#b45309,#b45309 3px,#fcd34d 3px,#fcd34d 6px)', card: 'late',
            symbol: '▲ ',
            kpiBadge: '<span class="kpi-bw-tag kpi-bw-warn">▲ 需留意</span>'
        };
    }

    function formatReportDateYMD(d) {
        if (!d || isNaN(d.getTime())) return '';
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}/${m}/${day}`;
    }

    function formatReportDateTime(d, hasTime) {
        if (!d || isNaN(d.getTime())) return '';
        const base = formatReportDateYMD(d);
        if (!hasTime) return base;
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return `${base} ${hh}:${mm}`;
    }

    function parseDueEndDateForReport(tid, nn, record, fallbackYear) {
        const parseEnd = (val) => {
            if (!val) return null;
            if (typeof window.parseDateToEndOfDay === 'function') {
                return window.parseDateToEndOfDay(val, fallbackYear);
            }
            const m = String(val).trim().match(/^(20\d{2})[-\/](\d{1,2})[-\/](\d{1,2})/);
            if (m) return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 23, 59, 59, 999);
            return null;
        };

        // 1. 優先讀取紀錄本身或 db.ranges 記載的應交日期
        if (record && (record.dueDate || record.date || record.sessionDate)) {
            const d = parseEnd(record.dueDate || record.date || record.sessionDate);
            if (d) return d;
        }
        if (Array.isArray(db.ranges)) {
            const rg = db.ranges.find(x => x.taskId === tid && (x.noticeName || '') === (nn || ''));
            if (rg && (rg.date || rg.dueDate)) {
                const d = parseEnd(rg.date || rg.dueDate);
                if (d) return d;
            }
        }
        // 2. 若範圍名稱本身為日期 (例如聯絡簿 2026/11/03)
        if (nn) {
            const d = parseEnd(nn);
            if (d) return d;
        }
        // 3. 備援：取全班同項作業最早準時打卡日作為應交日
        const sessionRecs = (db.records || []).filter(r => r.taskId === tid && (r.noticeName || '') === (nn || ''));
        let earliest = null;
        sessionRecs.forEach(sr => {
            const ts = (sr.fullTimestamp || sr.timestamp || '').toString();
            if (!ts || ts.includes('[遲交]') || sr.manualStatus === 'late' || sr.manualStatus === '遲交') return;
            const parsed = (typeof window.parseScanDateTime === 'function') ? window.parseScanDateTime(ts) : null;
            if (parsed && !isNaN(parsed.getTime())) {
                if (!earliest || parsed.getTime() < earliest.getTime()) earliest = parsed;
            }
        });
        if (earliest) {
            return new Date(earliest.getFullYear(), earliest.getMonth(), earliest.getDate(), 23, 59, 59, 999);
        }
        return null;
    }

    function parseScanDateForReport(record, dueDateObj) {
        if (!record) return { date: null, hasTime: false };
        const rawTs = (record.fullTimestamp || record.timestamp || '').toString().trim();
        if (!rawTs) return { date: null, hasTime: false };
        const hasTime = /\d{1,2}:\d{2}/.test(rawTs);
        let parsed = null;
        if (typeof window.parseScanDateTime === 'function') {
            parsed = window.parseScanDateTime(rawTs);
        } else {
            const d = new Date(rawTs.replace(/\[遲交\]|\[已繳交\]|遲交/g, '').trim());
            if (!isNaN(d.getTime())) parsed = d;
        }
        if (!parsed || isNaN(parsed.getTime())) return { date: null, hasTime: false };
        // 若時間字串無年份（如 11/6 08:15），對齊應交日年份並處理跨年
        const hasExplicitYear = /20\d{2}/.test(rawTs);
        if (!hasExplicitYear && dueDateObj) {
            parsed.setFullYear(dueDateObj.getFullYear());
            if (parsed.getTime() < dueDateObj.getTime() - 180 * 86400000) {
                parsed.setFullYear(dueDateObj.getFullYear() + 1);
            }
        }
        return { date: parsed, hasTime: hasTime };
    }

    function formatLateDuration(delayMs, hasTime) {
        const totalHours = Math.floor(delayMs / 3600000);
        const days = Math.floor(totalHours / 24);
        const hours = totalHours % 24;
        if (!hasTime || hours === 0) {
            return `遲交 ${days} 天`;
        }
        return `遲交 ${days} 天 ${hours} 小時`;
    }

    // 建立學生的「聯絡簿點名」出缺席日期索引（用於計算請假學生返校後之有效應交日）
    const contactBookTaskIds = new Set(
        (db.tasks || []).filter(t => t && (t.name === '聯絡簿' || t.subject === '聯絡簿')).map(t => t.id)
    );

    function formatDateKeyYMD(d) {
        if (!d || isNaN(d.getTime())) return '';
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function buildContactBookAttendance(studentIdNum) {
        const leaveDates = new Set();
        const presentDatesSet = new Set();
        const pureLeaves = ["事假", "病假", "公假", "喪假", "請假", "其他", "其他假別"];
        const absentStatuses = ["缺交", "未交", "沒帶", "missing", "曠課", "免交"];

        (db.records || []).forEach(r => {
            if (!r || parseInt(r.studentId, 10) !== studentIdNum) return;
            if (!contactBookTaskIds.has(r.taskId)) return;

            const dObj = getReportSessionDateObj(r.taskId, r.noticeName || '');
            const dKey = formatDateKeyYMD(dObj);
            if (!dKey) return;

            const manual = (r.manualStatus || '').toString().trim();
            const rawTs = (r.timestamp || r.fullTimestamp || '').toString().trim();
            const lName = (window.getLeaveName && window.getLeaveName(manual)) || manual;

            const isMakeUp = manual.includes('請假補交') || manual.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');
            const isPureLeave = !isMakeUp && (
                pureLeaves.includes(lName) ||
                pureLeaves.includes(manual) ||
                (window.isLeaveStatus && window.isLeaveStatus(manual) && lName !== '遲到' && lName !== '曠課')
            );

            if (isPureLeave) {
                leaveDates.add(dKey);
            } else if (absentStatuses.includes(manual) || absentStatuses.includes(lName)) {
                // 沒帶/曠課/缺交不視為請假，亦不作為返校打卡紀錄
            } else {
                // 聯絡簿呈現繳交、遲交、遲到（未呈現請假別）即視為有到校紀錄
                presentDatesSet.add(dKey);
            }
        });

        // 若同一天既有到校紀錄，以到校為主
        presentDatesSet.forEach(k => leaveDates.delete(k));
        return {
            leaveDates: leaveDates,
            presentDates: Array.from(presentDatesSet).sort()
        };
    }

    function resolveEffectiveDueEndForStudent(attendance, tid, origDueEnd, isRecordMakeUp) {
        if (!origDueEnd || isNaN(origDueEnd.getTime())) {
            return { dueEnd: null, shiftedFromLeave: false, stillOnLeave: false };
        }
        // 聯絡簿本身不需再套用聯絡簿延後
        if (contactBookTaskIds.has(tid)) {
            return { dueEnd: origDueEnd, shiftedFromLeave: false, stillOnLeave: false };
        }
        const origKey = formatDateKeyYMD(origDueEnd);
        const wasOnLeave = attendance.leaveDates.has(origKey) || !!isRecordMakeUp;
        if (!wasOnLeave) {
            return { dueEnd: origDueEnd, shiftedFromLeave: false, stillOnLeave: false };
        }
        // 尋找請假日之後第一個聯絡簿有到校紀錄（繳交／遲交，無請假別）之日期
        const returnKey = attendance.presentDates.find(k => k > origKey);
        if (returnKey) {
            const [y, m, d] = returnKey.split('-').map(Number);
            return {
                dueEnd: new Date(y, m - 1, d, 23, 59, 59, 999),
                shiftedFromLeave: true,
                stillOnLeave: false
            };
        }
        // 尚無返校到校紀錄，視為仍在請假期間
        return { dueEnd: origDueEnd, shiftedFromLeave: false, stillOnLeave: true };
    }

    let renderedStudentPages = 0;

    selectedStudentIds.forEach(sId => {
        const student = db.students.find(s => s.id === parseInt(sId));
        if (!student) return;

        const studentAttendance = buildContactBookAttendance(parseInt(sId, 10));
        let stats = { total: 0, submitted: 0, missing: 0, returned: 0, excused: 0, late: 0 };
        let tableRows = '';
        let perfectItems = [];
        let overTwoDaysLateRecords = [];
        let monthlyBuckets = {}; // { 'YYYY-MM': { total, submitted, late, missing, excused, returned } }
        let rowSeq = 0;

        function recordToMonthlyBucket(dateObj, outcome) {
            if (!includeMonthlyHistory || !dateObj || isNaN(dateObj.getTime())) return;
            const ym = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;
            if (monthlyStartVal && ym < monthlyStartVal) return;
            if (monthlyEndVal && ym > monthlyEndVal) return;
            if (!monthlyBuckets[ym]) {
                monthlyBuckets[ym] = { total: 0, submitted: 0, late: 0, missing: 0, excused: 0, returned: 0 };
            }
            monthlyBuckets[ym].total++;
            if (monthlyBuckets[ym][outcome] !== undefined) {
                monthlyBuckets[ym][outcome]++;
            }
        }

        selectedTaskVals.forEach((tid) => {
            const t = db.tasks.find(x => x.id === tid);
            if (!t) return;

            let noticeNames = [...new Set(db.records.filter(r => r.taskId === tid).map(r => r.noticeName || ''))];
            if (db.ranges) {
                const rangeNotices = db.ranges.filter(r => r.taskId === tid).map(r => r.noticeName || '');
                rangeNotices.forEach(rn => {
                    if (!noticeNames.includes(rn)) noticeNames.push(rn);
                });
            }
            if (periodFilter.mode !== 'all') {
                noticeNames = noticeNames.filter(nn => isNoticeInReportPeriod(tid, nn, periodFilter));
                if (noticeNames.length === 0) return; // 所選區間內此作業無紀錄則不列入
            } else if (noticeNames.length === 0) {
                noticeNames = [''];
            }

            noticeNames.sort();
            rowSeq++;

            let rowTotal = noticeNames.length;
            let rowSubmitted = 0;
            let rowLate = 0;
            let rowMissing = 0;
            let rowReturned = 0;
            let rowExcused = 0;
            let missingDetails = [];

            noticeNames.forEach(nn => {
                stats.total++;
                const record = db.records.find(r => r.studentId === parseInt(sId) && r.taskId === tid && (r.noticeName || "") === nn);

                const scanPre = parseScanDateForReport(record, null);
                const origDueEnd = parseDueEndDateForReport(tid, nn, record, scanPre.date ? scanPre.date.getFullYear() : undefined);
                const bucketDateObj = origDueEnd || getReportSessionDateObj(tid, nn);

                let isMissing = true;
                let itemOutcome = 'missing';

                if (record) {
                    const manual = (record.manualStatus || '').toString().trim();
                    const rawTs = (record.timestamp || record.fullTimestamp || '').toString().trim();
                    const leaves = ["事假", "病假", "公假", "喪假", "曠課", "遲到", "其他", "其他假別", "免交", "請假"];
                    const isMakeUp = manual.includes('請假補交') || manual.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');
                    const isRecLateRaw = (manual === '遲交' || manual === 'late') ||
                                         (manual !== 'ontime' && manual !== '已交' && (rawTs.includes('[遲交]') || record.isLate === true));

                    // 依聯絡簿出缺席推算該生此項作業之「有效應交日」
                    const dueInfo = resolveEffectiveDueEndForStudent(studentAttendance, tid, origDueEnd, isMakeUp);
                    const effectiveDueEnd = dueInfo.dueEnd;
                    const scanInfo = parseScanDateForReport(record, effectiveDueEnd || origDueEnd);

                    if (isMakeUp) {
                        // 若有聯絡簿返校日且實交時間晚於返校日，依返校日計算遲交；否則視為準時繳交
                        if (dueInfo.shiftedFromLeave && effectiveDueEnd && scanInfo.date && scanInfo.date.getTime() > effectiveDueEnd.getTime()) {
                            rowLate++;
                            stats.late++;
                            isMissing = false;
                            itemOutcome = 'late';
                            const delayMs = scanInfo.date.getTime() - effectiveDueEnd.getTime();
                            if (delayMs > 2 * 24 * 60 * 60 * 1000) {
                                overTwoDaysLateRecords.push({
                                    subject: t.subject,
                                    taskName: t.name,
                                    noticeName: nn,
                                    dueStr: formatReportDateYMD(effectiveDueEnd),
                                    scanStr: formatReportDateTime(scanInfo.date, scanInfo.hasTime),
                                    isUnsubmitted: false,
                                    durationText: formatLateDuration(delayMs, scanInfo.hasTime),
                                    dueTs: effectiveDueEnd.getTime()
                                });
                            }
                        } else {
                            rowSubmitted++;
                            stats.submitted++;
                            isMissing = false;
                            itemOutcome = 'submitted';
                        }
                    } else if (manual === '退回') {
                        rowReturned++;
                        stats.returned++;
                        isMissing = false;
                        itemOutcome = 'returned';
                    } else if (leaves.includes(manual) || (window.isLeaveStatus && window.isLeaveStatus(manual))) {
                        const lName = (window.getLeaveName && window.getLeaveName(manual)) || manual;
                        if (lName === '遲到') {
                            rowSubmitted++;
                            stats.submitted++;
                            isMissing = false;
                            itemOutcome = 'submitted';
                        } else if (lName === '曠課') {
                            rowMissing++;
                            stats.missing++;
                            itemOutcome = 'missing';
                        } else {
                            rowExcused++;
                            stats.excused++;
                            isMissing = false;
                            itemOutcome = 'excused';
                        }
                    } else if (manual === '缺交' || manual === '未交' || manual === '沒帶' || manual === 'missing') {
                        rowMissing++;
                        stats.missing++;
                        itemOutcome = 'missing';
                    } else if (isRecLateRaw || (dueInfo.shiftedFromLeave && effectiveDueEnd && scanInfo.date && scanInfo.date.getTime() > effectiveDueEnd.getTime())) {
                        // 若該生原應交日請假，且於返校當日內即繳交，自動平反為準時繳交
                        if (dueInfo.shiftedFromLeave && effectiveDueEnd && scanInfo.date && scanInfo.date.getTime() <= effectiveDueEnd.getTime()) {
                            rowSubmitted++;
                            stats.submitted++;
                            isMissing = false;
                            itemOutcome = 'submitted';
                        } else {
                            rowLate++;
                            stats.late++;
                            isMissing = false;
                            itemOutcome = 'late';
                            if (effectiveDueEnd && scanInfo.date) {
                                const delayMs = scanInfo.date.getTime() - effectiveDueEnd.getTime();
                                if (delayMs > 2 * 24 * 60 * 60 * 1000) {
                                    overTwoDaysLateRecords.push({
                                        subject: t.subject,
                                        taskName: t.name,
                                        noticeName: nn,
                                        dueStr: formatReportDateYMD(effectiveDueEnd),
                                        scanStr: formatReportDateTime(scanInfo.date, scanInfo.hasTime),
                                        isUnsubmitted: false,
                                        durationText: formatLateDuration(delayMs, scanInfo.hasTime),
                                        dueTs: effectiveDueEnd.getTime()
                                    });
                                }
                            }
                        }
                    } else {
                        rowSubmitted++;
                        stats.submitted++;
                        isMissing = false;
                        itemOutcome = 'submitted';
                    }
                } else {
                    rowMissing++;
                    stats.missing++;
                    itemOutcome = 'missing';
                }

                recordToMonthlyBucket(bucketDateObj, itemOutcome);

                if (isMissing) {
                    missingDetails.push(nn || '無範圍');
                    // 匯出報表時作業仍缺交：比對有效應交日（含請假返校日推算）與匯出當下時間
                    const missDueInfo = resolveEffectiveDueEndForStudent(studentAttendance, tid, origDueEnd, false);
                    if (!missDueInfo.stillOnLeave && missDueInfo.dueEnd) {
                        const delayMs = generatedDateObj.getTime() - missDueInfo.dueEnd.getTime();
                        if (delayMs > 2 * 24 * 60 * 60 * 1000) {
                            overTwoDaysLateRecords.push({
                                subject: t.subject,
                                taskName: t.name,
                                noticeName: nn,
                                dueStr: formatReportDateYMD(missDueInfo.dueEnd),
                                scanStr: exportTimestampStr,
                                isUnsubmitted: true,
                                durationText: formatLateDuration(delayMs, true),
                                dueTs: missDueInfo.dueEnd.getTime()
                            });
                        }
                    }
                }
            });

            const effectiveRowTotal = Math.max(0, rowTotal - rowExcused);
            const onTimeRateNum = effectiveRowTotal > 0 ? Math.round((rowSubmitted / effectiveRowTotal) * 1000) / 10 : null;
            const lateRateNum = effectiveRowTotal > 0 ? Math.round((rowLate / effectiveRowTotal) * 1000) / 10 : null;
            const submitRateNum = effectiveRowTotal > 0 ? Math.round(((rowSubmitted + rowLate) / effectiveRowTotal) * 1000) / 10 : null;

            if (effectiveRowTotal >= 2 && onTimeRateNum === 100 && rowMissing === 0) {
                perfectItems.push(`${t.subject} ${t.name}`);
            }

            const onTimeVis = getOnTimeVisual(onTimeRateNum);
            const lateVis = getLateVisual(lateRateNum);
            const onTimePillClass = onTimeVis.pill;
            const latePillClass = lateVis.pill;

            const onTimeRateText = formatRatePct(onTimeRateNum);
            const lateRateText = formatRatePct(lateRateNum);
            const submitRateText = formatRatePct(submitRateNum);

            const missingCellHtml = missingDetails.length > 0
                ? `<span class="missing-detail-text">${missingDetails.map(escapeReportHtml).join('、')}</span>`
                : (isWarmStyle ? `<span class="all-done-tag">✨ 全部完成</span>` : `<span style="color:#a8a29e;">-</span>`);

            tableRows += `
                <tr>
                    <td class="text-center nowrap" style="color:#78716c;">${rowSeq}</td>
                    <td style="font-weight:600; color:#1c1917;">${escapeReportHtml(t.subject)} · ${escapeReportHtml(t.name)}</td>
                    <td class="text-center nowrap">${effectiveRowTotal}</td>
                    <td class="text-center nowrap" style="color:#15803d; font-weight:700;">${rowSubmitted}</td>
                    <td class="text-center nowrap" style="color:${rowLate > 0 ? '#b45309' : '#a8a29e'}; font-weight:${rowLate > 0 ? '700' : '400'};">${rowLate}</td>
                    <td class="text-center nowrap" style="color:${rowMissing > 0 ? '#be123c' : '#a8a29e'}; font-weight:${rowMissing > 0 ? '700' : '400'};">${rowMissing}</td>
                    <td class="text-center nowrap"><span class="rate-pill ${onTimePillClass}">${onTimeVis.symbol}${onTimeRateText}</span></td>
                    <td class="text-center nowrap"><span class="rate-pill ${latePillClass}">${lateVis.symbol}${lateRateText}</span></td>
                    <td class="text-center nowrap" style="font-weight:700; color:#334155;">${submitRateText}</td>
                    <td>${missingCellHtml}</td>
                </tr>
            `;
        });

        // 取得所有作業的請假紀錄
        const leavesMap = {};
        const allStudentRecords = db.records.filter(r => r.studentId === parseInt(sId));

        allStudentRecords.forEach(r => {
            if (window.isLeaveStatus && window.isLeaveStatus(r.manualStatus)) {
                const lName = window.getLeaveName(r.manualStatus);
                if (lName && (lName.includes('請假補交') || lName.includes('請假補繳交'))) return;
                if (!leavesMap[lName]) leavesMap[lName] = [];

                const taskDef = db.tasks.find(t => t.id === r.taskId);
                const taskDisplay = taskDef ? (r.noticeName ? `${taskDef.name}(${r.noticeName})` : taskDef.name) : '未知作業';
                leavesMap[lName].push(taskDisplay);
            }
        });

        let leaveRowsHTML = '';
        if (Object.keys(leavesMap).length > 0) {
            let leaveDetails = [];
            for (const [lName, tasksList] of Object.entries(leavesMap)) {
                leaveDetails.push(`
                    <tr>
                        <td class="text-center nowrap" style="font-weight:700; color:#1d4ed8;">${escapeReportHtml(lName)}</td>
                        <td class="text-center nowrap" style="font-weight:700;">${tasksList.length}</td>
                        <td class="text-left" style="color:#44403c;">${tasksList.map(escapeReportHtml).join('、')}</td>
                    </tr>
                `);
            }

            leaveRowsHTML = `
                <div class="section-title">
                    <span>📌 請假與免交紀錄</span>
                    <span class="section-sub">（請假不計入準時率分母，請假補交視同準時繳交）</span>
                </div>
                <div class="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th style="width: 18%;" class="text-center">類別</th>
                                <th style="width: 12%;" class="text-center">次數</th>
                                <th class="text-left">作業明細</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${leaveDetails.join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        const effectiveStatsTotal = Math.max(0, stats.total - stats.excused);
        const totalOnTimeRate = effectiveStatsTotal > 0 ? Math.round((stats.submitted / effectiveStatsTotal) * 1000) / 10 : 0;
        const totalLateRate = effectiveStatsTotal > 0 ? Math.round((stats.late / effectiveStatsTotal) * 1000) / 10 : 0;
        const totalSubmitRate = effectiveStatsTotal > 0 ? Math.round(((stats.submitted + stats.late) / effectiveStatsTotal) * 1000) / 10 : 0;
        const totalMissingRate = effectiveStatsTotal > 0 ? Math.round((stats.missing / effectiveStatsTotal) * 1000) / 10 : 0;

        const totalOnTimeRateStr = formatRatePct(totalOnTimeRate);
        const totalLateRateStr = formatRatePct(totalLateRate);
        const totalSubmitRateStr = formatRatePct(totalSubmitRate);
        const totalMissingRateStr = formatRatePct(totalMissingRate);

        const encouragement = buildPositiveEncouragement(
            student.name,
            totalOnTimeRate,
            totalLateRate,
            totalSubmitRate,
            stats.missing,
            perfectItems
        );

        if (rowSeq === 0) {
            return;
        }
        renderedStudentPages++;

        const periodMetaText = periodFilter.displayLabel || `統計日期：${generatedTimeStr}`;

        const headerBlock = isWarmStyle
            ? `
                <div class="notice-header">
                    <div class="header-top">
                        <span class="eyebrow">🌿 親師共育 ‧ 學習成長通知</span>
                        <span class="class-meta">${escapeReportHtml(classHeaderText)}</span>
                    </div>
                    <div class="notice-title editable-field" contenteditable="true">${escapeReportHtml(reportTitle)}</div>
                    <div class="student-greeting">
                        <div>親愛的 <span class="student-name-pill">${escapeReportHtml(student.id)}號 ${escapeReportHtml(student.name)}</span> 家長，您好：</div>
                        <div class="date-pill">${escapeReportHtml(periodMetaText)}</div>
                    </div>
                </div>
            `
            : `
                <div class="notice-header compact">
                    <div class="header-top">
                        <span class="class-meta">${escapeReportHtml(classHeaderText)}</span>
                        <span class="date-pill">${escapeReportHtml(periodMetaText)}</span>
                    </div>
                    <div class="notice-title editable-field" contenteditable="true" style="margin-bottom: 4px;">${escapeReportHtml(reportTitle)}</div>
                    <div style="font-size:11pt; font-weight:700; color:#334155;">學生：${escapeReportHtml(student.id)}號 ${escapeReportHtml(student.name)}</div>
                </div>
            `;

        const totalOnTimeVis = getOnTimeVisual(totalOnTimeRate);
        const totalLateVis = getLateVisual(totalLateRate);

        const kpiBlock = `
            <div class="kpi-grid">
                <div class="kpi-card ${totalOnTimeVis.card}">
                    <div class="kpi-head-row"><span class="kpi-label">準時率</span>${totalOnTimeVis.kpiBadge}</div>
                    <div class="kpi-value" style="color:${totalOnTimeVis.text};">${totalOnTimeRateStr}</div>
                    <div class="kpi-sub">準時完成 ${stats.submitted} / ${effectiveStatsTotal} 項</div>
                    <div class="progress-track"><div class="progress-fill" style="width:${totalOnTimeRate}%; background:${totalOnTimeVis.bar};"></div></div>
                </div>
                <div class="kpi-card ${totalLateVis.card}">
                    <div class="kpi-head-row"><span class="kpi-label">遲交率</span>${totalLateVis.kpiBadge}</div>
                    <div class="kpi-value" style="color:${totalLateVis.text};">${totalLateRateStr}</div>
                    <div class="kpi-sub">稍晚繳交 ${stats.late} 次</div>
                    <div class="progress-track"><div class="progress-fill" style="width:${totalLateRate}%; background:${totalLateVis.bar};"></div></div>
                </div>
                <div class="kpi-card submit">
                    <div class="kpi-head-row"><span class="kpi-label">總繳交率</span></div>
                    <div class="kpi-value" style="color:#1d4ed8;">${totalSubmitRateStr}</div>
                    <div class="kpi-sub">累計繳交 ${stats.submitted + stats.late} 項</div>
                    <div class="progress-track"><div class="progress-fill" style="width:${totalSubmitRate}%; background:#2563eb;"></div></div>
                </div>
                <div class="kpi-card ${stats.missing === 0 ? 'perfect' : 'missing'}">
                    <div class="kpi-head-row"><span class="kpi-label">${isWarmStyle ? '待補交項目' : '缺交 / 沒帶'}</span>${stats.missing > 0 ? '<span class="kpi-bw-tag kpi-bw-alert">★ 待補齊</span>' : ''}</div>
                    <div class="kpi-value" style="color:${stats.missing === 0 ? '#15803d' : '#be123c'};">${stats.missing === 0 ? '0 項' : `${stats.missing} 項`}</div>
                    <div class="kpi-sub">${stats.missing === 0 ? '🎉 全數完成好棒！' : `占比 ${totalMissingRateStr}${stats.returned > 0 ? ` · 退回${stats.returned}` : ''}`}</div>
                    <div class="progress-track"><div class="progress-fill" style="width:${stats.missing === 0 ? 100 : totalMissingRate}%; background:${stats.missing === 0 ? '#10b981' : '#e11d48'};"></div></div>
                </div>
            </div>
        `;

        const encourageBlock = (isWarmStyle && includeEncourage)
            ? `
                <div class="encourage-card tone-${encouragement.tone}">
                    <div class="encourage-head">
                        <span class="encourage-badge editable-field" contenteditable="true">${encouragement.badge}</span>
                        <span class="encourage-title editable-field" contenteditable="true">給家長與孩子的暖心回饋</span>
                        <span class="edit-hint-tag">✏️ 可直接點擊修改文字（列印時隱藏）</span>
                    </div>
                    <p class="encourage-body editable-field" contenteditable="true">${encouragement.text}</p>
                    ${customTeacherNote ? `<div class="teacher-custom-note editable-field" contenteditable="true"><strong>✍️ 老師的話：</strong>${escapeReportHtml(customTeacherNote)}</div>` : ''}
                </div>
            `
            : '';

        const signatureBlock = (isWarmStyle && includeSignature)
            ? `
                <div class="signature-box">
                    <div class="sig-title">💌 家長簽閱與給孩子的鼓勵小語</div>
                    <div class="sig-feedback-line">給孩子的肯定或想告訴老師的話：</div>
                    <div class="sig-row">
                        <div class="sig-field"><span>家長簽名：</span><span class="sig-line"></span></div>
                        <div class="sig-field" style="max-width: 180px;"><span>簽閱日期：</span><span class="sig-line"></span></div>
                    </div>
                </div>
            `
            : '';

        let remarksBlock = '';
        if (overTwoDaysLateRecords.length > 0) {
            overTwoDaysLateRecords.sort((a, b) => a.dueTs - b.dueTs);
            const remarksItemsHtml = overTwoDaysLateRecords.map(item => {
                const fullTaskTitle = `${escapeReportHtml(item.subject)} · ${escapeReportHtml(item.taskName)}${item.noticeName ? `（${escapeReportHtml(item.noticeName)}）` : ''}`;
                const endPointText = item.isUnsubmitted
                    ? `${escapeReportHtml(item.scanStr)} (至資料匯出時刻未繳交)`
                    : `${escapeReportHtml(item.scanStr)}（實交）`;
                return `
                    <li>
                        <span class="remark-task-name">${fullTaskTitle}</span>：
                        遲交時段 ${escapeReportHtml(item.dueStr)}（應交）➔ ${endPointText}
                        <span class="remark-duration-pill">${escapeReportHtml(item.durationText)}</span>
                    </li>
                `;
            }).join('');

            const remarksIntroText = isWarmStyle
                ? `本階段共有 <strong>${overTwoDaysLateRecords.length}</strong> 項作業遲交超過 2 天，特此列出明細，邀請家長與孩子一起溫柔檢視課後時間安排，逐步建立如期完成的好習慣：`
                : `本階段遲交超過 2 天之作業紀錄（共 ${overTwoDaysLateRecords.length} 項）：`;

            remarksBlock = `
                <div class="remarks-card">
                    <div class="remarks-header">
                        <span class="remarks-title">📝 備註</span>
                        <span class="remarks-sub">（作業遲交超過 2 天紀錄）</span>
                        <span class="edit-hint-tag">✏️ 可直接點擊修改文字（列印時隱藏）</span>
                    </div>
                    <p class="remarks-intro editable-field" contenteditable="true">${remarksIntroText}</p>
                    <ul class="remarks-list editable-field" contenteditable="true">
                        ${remarksItemsHtml}
                    </ul>
                </div>
            `;
        }

        let monthlyHistoryBlock = '';
        if (includeMonthlyHistory) {
            const sortedMonths = Object.keys(monthlyBuckets).sort().filter(ym => {
                const b = monthlyBuckets[ym];
                return Math.max(0, b.total - b.excused) > 0;
            });
            if (sortedMonths.length > 0) {
                let prevOnTimeRate = null;
                const monthlyRowsHtml = sortedMonths.map(ym => {
                    const b = monthlyBuckets[ym];
                    const eff = Math.max(0, b.total - b.excused);
                    const mOnTime = eff > 0 ? Math.round((b.submitted / eff) * 1000) / 10 : null;
                    const mLate = eff > 0 ? Math.round((b.late / eff) * 1000) / 10 : null;
                    const mSubmit = eff > 0 ? Math.round(((b.submitted + b.late) / eff) * 1000) / 10 : null;

                    const improved = (prevOnTimeRate !== null && mOnTime !== null && mOnTime > prevOnTimeRate);
                    prevOnTimeRate = mOnTime;

                    const mOnTimeVis = getOnTimeVisual(mOnTime);
                    const mLateVis = getLateVisual(mLate);
                    const onTimePill = mOnTimeVis.pill;
                    const latePill = mLateVis.pill;
                    const barColor = mOnTimeVis.bar;
                    const [yy, mm] = ym.split('-');

                    return `
                        <tr>
                            <td class="text-center nowrap" style="font-weight:700; color:#1e293b;">${yy}年 ${mm}月</td>
                            <td class="text-center nowrap">${eff}</td>
                            <td class="text-center nowrap" style="color:#15803d; font-weight:700;">${b.submitted}</td>
                            <td class="text-center nowrap" style="color:${b.late > 0 ? '#b45309' : '#a8a29e'}; font-weight:${b.late > 0 ? '700' : '400'};">${b.late}</td>
                            <td class="text-center nowrap" style="color:${b.missing > 0 ? '#be123c' : '#a8a29e'}; font-weight:${b.missing > 0 ? '700' : '400'};">${b.missing}</td>
                            <td class="text-center nowrap">
                                <span class="monthly-bar-wrap">
                                    <span class="monthly-mini-bar"><span class="monthly-mini-fill" style="width:${mOnTime || 0}%; background:${barColor};"></span></span>
                                    <span class="rate-pill ${onTimePill}">${mOnTimeVis.symbol}${formatRatePct(mOnTime)}</span>
                                    ${improved ? '<span class="trend-up-tag">↗</span>' : ''}
                                </span>
                            </td>
                            <td class="text-center nowrap"><span class="rate-pill ${latePill}">${mLateVis.symbol}${formatRatePct(mLate)}</span></td>
                            <td class="text-center nowrap" style="font-weight:700; color:#1d4ed8;">${formatRatePct(mSubmit)}</td>
                        </tr>
                    `;
                }).join('');

                const rangeDisplay = (monthlyStartVal && monthlyEndVal)
                    ? `${monthlyStartVal.replace('-', '/')} ～ ${monthlyEndVal.replace('-', '/')}`
                    : `${sortedMonths[0].replace('-', '/')} ～ ${sortedMonths[sortedMonths.length - 1].replace('-', '/')}`;

                monthlyHistoryBlock = `
                    <div class="monthly-card">
                        <div class="monthly-card-header">
                            <span class="monthly-card-title">📈 歷月繳交率紀錄</span>
                            <span class="monthly-card-range">統計月份：${escapeReportHtml(rangeDisplay)}</span>
                        </div>
                        <table>
                            <thead>
                                <tr>
                                    <th class="text-center">月份</th>
                                    <th class="text-center">應交</th>
                                    <th class="text-center">準時</th>
                                    <th class="text-center">遲交</th>
                                    <th class="text-center">${isWarmStyle ? '待補交' : '缺交'}</th>
                                    <th class="text-center">準時率</th>
                                    <th class="text-center">遲交率</th>
                                    <th class="text-center">總繳交率</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${monthlyRowsHtml}
                            </tbody>
                        </table>
                    </div>
                `;
            }
        }

        printHTML += `
            <div class="page" data-student-label="${escapeReportHtml(student.id)}_${escapeReportHtml(student.name)}">
                <div class="page-inner">
                ${headerBlock}
                ${kpiBlock}
                ${encourageBlock}
                <div class="bw-legend">
                    <span style="font-weight:700; color:#44403c;">圖示說明：</span>
                    <span class="bw-legend-item"><span class="rate-pill pill-amber" style="min-width:auto; padding:0 5px; font-size:7.5pt;">▲ 虛線框</span> 準時率 &lt;90% 或 遲交率 &gt;10%（需留意）</span>
                    <span class="bw-legend-item"><span class="rate-pill pill-rose" style="min-width:auto; padding:0 5px; font-size:7.5pt;">★ 粗框底線</span> 準時率 &lt;80% 或 遲交率 &gt;20%（請加強關注）</span>
                </div>

                ${monthlyHistoryBlock}

                <div class="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th class="text-center">項次</th>
                                <th class="text-left">作業項目</th>
                                <th class="text-center">應交</th>
                                <th class="text-center">準時</th>
                                <th class="text-center">遲交</th>
                                <th class="text-center">${isWarmStyle ? '待補交' : '缺交'}</th>
                                <th class="text-center">準時率</th>
                                <th class="text-center">遲交率</th>
                                <th class="text-center">總繳交率</th>
                                <th class="text-left">${isWarmStyle ? '待補交明細' : '缺交/沒帶明細'}</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${tableRows}
                        </tbody>
                    </table>
                </div>

                ${remarksBlock}
                ${signatureBlock}

                <div class="footer">
                    <span>※ 請假學生應交日依聯絡簿返校到校日起算；請假免交項目不計入比率分母。</span>
                    <span>產出時間：${generatedDateObj.toLocaleString('zh-TW')}</span>
                </div>
                </div>
            </div>
        `;
    });

    if (renderedStudentPages === 0) {
        showAlert('提示', '所選時間區段內查無任何符合的作業紀錄，請調整日期時段或勾選月份！');
        return;
    }

    printHTML += `
        <script>
            function fitPagesToSingleA4() {
                var MAX_PRINT_HEIGHT_PX = 1035; // A4 高度扣除上下邊界 (約 274mm @ 96dpi)
                var pages = document.querySelectorAll('.page');
                pages.forEach(function(page) {
                    var inner = page.querySelector('.page-inner');
                    if (!inner) return;
                    inner.style.zoom = '';
                    var h = inner.scrollHeight;
                    if (h > MAX_PRINT_HEIGHT_PX) {
                        var scale = Math.max(0.58, Math.floor((MAX_PRINT_HEIGHT_PX / h) * 1000) / 1000);
                        inner.style.zoom = scale;
                    }
                });
            }
            window.fitPagesToSingleA4 = fitPagesToSingleA4;
            window.addEventListener('load', fitPagesToSingleA4);
            window.addEventListener('beforeprint', fitPagesToSingleA4);
        <\/script>
        </body>
        </html>
    `;

    // 注入 iframe
    const container = document.getElementById('report-preview-container');
    const iframe = document.getElementById('report-preview-iframe');
    const btnPrint = document.getElementById('btn-print-report');
    const btnDownload = document.getElementById('btn-download-report-pdf');

    if (container && iframe) {
        container.classList.remove('hidden');
        if (btnPrint) btnPrint.classList.remove('hidden');
        if (btnDownload) btnDownload.classList.remove('hidden');
        iframe.srcdoc = printHTML;
        container.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function printReportIframe() {
    const iframe = document.getElementById('report-preview-iframe');
    if (iframe && iframe.contentWindow) {
        if (typeof iframe.contentWindow.fitPagesToSingleA4 === 'function') {
            iframe.contentWindow.fitPagesToSingleA4();
        }
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
    }
}

async function downloadReportPdf() {
    const iframe = document.getElementById('report-preview-iframe');
    if (!iframe || !iframe.contentDocument) {
        showAlert('提示', '請先點擊「網頁預覽通知單」產生報表後再下載 PDF！');
        return;
    }
    if (typeof html2canvas === 'undefined' || typeof PDFLib === 'undefined') {
        showAlert('提示', 'PDF 產出模組尚未載入完成，請稍候再試或改用「列印 ➔ 另存為 PDF」。');
        return;
    }

    const doc = iframe.contentDocument;
    const pages = Array.from(doc.querySelectorAll('.page'));
    if (pages.length === 0) {
        showAlert('提示', '目前沒有可匯出的報表頁面，請先預覽報表。');
        return;
    }

    if (doc.activeElement && typeof doc.activeElement.blur === 'function') {
        doc.activeElement.blur();
    }

    if (typeof showLoading === 'function') showLoading();
    const loadingTextEl = document.getElementById('loading-text');
    doc.body.classList.add('exporting-pdf');

    try {
        const pdfDoc = await PDFLib.PDFDocument.create();
        const A4_W = 595.28; // pt
        const A4_H = 841.89; // pt
        const MARGIN_X = 22; // pt (~7.8mm)
        const MARGIN_Y = 20; // pt (~7.0mm)
        const usableW = A4_W - MARGIN_X * 2;
        const usableH = A4_H - MARGIN_Y * 2;

        for (let i = 0; i < pages.length; i++) {
            if (loadingTextEl) {
                loadingTextEl.innerText = `正在產出單頁 A4 PDF（第 ${i + 1} / ${pages.length} 頁）...`;
            }
            const pageEl = pages[i];
            const innerEl = pageEl.querySelector('.page-inner');
            const prevZoom = innerEl ? innerEl.style.zoom : '';
            const prevShadow = pageEl.style.boxShadow;
            const prevRadius = pageEl.style.borderRadius;
            const prevPad = pageEl.style.padding;

            // 暫時以純淨無陰影、原比例擷取高畫質畫布，再等比例精準縮放進單頁 A4
            if (innerEl) innerEl.style.zoom = '';
            pageEl.style.boxShadow = 'none';
            pageEl.style.borderRadius = '0';
            pageEl.style.padding = '8px 10px';

            const canvas = await html2canvas(pageEl, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                windowWidth: pageEl.scrollWidth
            });

            // 還原預覽樣式
            if (innerEl) innerEl.style.zoom = prevZoom;
            pageEl.style.boxShadow = prevShadow;
            pageEl.style.borderRadius = prevRadius;
            pageEl.style.padding = prevPad;

            const pngDataUrl = canvas.toDataURL('image/png');
            const pngBytes = await fetch(pngDataUrl).then(r => r.arrayBuffer());
            const pngImage = await pdfDoc.embedPng(pngBytes);

            const pdfPage = pdfDoc.addPage([A4_W, A4_H]);
            const scale = Math.min(usableW / pngImage.width, usableH / pngImage.height);
            const drawW = pngImage.width * scale;
            const drawH = pngImage.height * scale;
            const x = (A4_W - drawW) / 2;
            const y = A4_H - MARGIN_Y - drawH; // 靠上對齊，底部留白自然美觀

            pdfPage.drawImage(pngImage, { x, y, width: drawW, height: drawH });
        }

        const pdfBytes = await pdfDoc.save();
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);

        const now = new Date();
        const dateTag = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
        const className = (db.classInfo && db.classInfo.className) ? db.classInfo.className : '班級';
        let fileName = `個人繳交狀況通知單_${className}_共${pages.length}位_${dateTag}.pdf`;
        if (pages.length === 1) {
            const stuLabel = pages[0].getAttribute('data-student-label') || '學生';
            fileName = `個人繳交狀況通知單_${stuLabel}_${dateTag}.pdf`;
        }

        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 10000);

        if (typeof showToast === 'function') {
            showToast(`✅ PDF 已下載完成！（共 ${pages.length} 頁，每人精準單頁 A4）`, 'success');
        }
    } catch (err) {
        console.error('downloadReportPdf error:', err);
        showAlert('下載失敗', '產出 PDF 時發生錯誤：' + (err && err.message ? err.message : err) + '。您也可以改用「列印 ➔ 另存為 PDF」。');
    } finally {
        doc.body.classList.remove('exporting-pdf');
        if (typeof hideLoading === 'function') hideLoading();
    }
}
