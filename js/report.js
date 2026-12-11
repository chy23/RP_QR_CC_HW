// js/report.js

// 初始化報表頁籤：載入學生清單與作業清單
function renderReportTab() {
    renderReportStudents();
    renderReportTasks();
}

function renderReportStudents() {
    const container = document.getElementById('report-students-container');
    if (!container) return;
    container.innerHTML = '';

    if (!db.students || db.students.length === 0) {
        container.innerHTML = '<div class="text-gray-500 p-2 col-span-full">尚未建立學生名單</div>';
        return;
    }

    db.students.forEach(s => {
        const label = document.createElement('label');
        label.className = 'w-1/2 sm:w-1/3 md:w-1/4 lg:w-1/5 flex items-center gap-2 p-1 hover:bg-gray-100 rounded cursor-pointer';
        label.innerHTML = `
            <input type="checkbox" class="report-student-cb rounded text-amber-600 focus:ring-amber-500" value="${s.id}" checked>
            <span class="truncate">${s.id} ${s.name}</span>
        `;
        container.appendChild(label);
    });
}

function renderReportTasks() {
    const container = document.getElementById('report-tasks-container');
    if (!container) return;
    container.innerHTML = '';

    if (!db.tasks || db.tasks.length === 0) {
        container.innerHTML = '<div class="text-gray-500 p-2">尚未建立作業項目</div>';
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
            <div class="border rounded mb-2 overflow-hidden">
                <button type="button" onclick="toggleAccordion('${accId}')" class="w-full text-left px-4 py-2 bg-amber-50 hover:bg-amber-100 font-bold text-amber-800 flex justify-between items-center border-b border-amber-200">
                    <span>${subject} <span class="text-xs font-normal text-amber-600">(${tasks.length})</span></span>
                    <svg id="${accId}-icon" class="w-4 h-4 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>
                <div id="${accId}" class="hidden flex-col bg-white">
                    ${tasks.map(t => {
                        const typeStr = t.type === 'fixed' ? '[固]' : '[浮]';
                        return `
                        <label class="flex items-center space-x-2 px-4 py-2 hover:bg-gray-50 rounded-none cursor-pointer border-b last:border-b-0 border-gray-100">
                            <input type="checkbox" value="${t.id}" class="report-task-cb w-4 h-4 text-amber-600 rounded focus:ring-amber-500" data-subject="${t.subject}" data-type="${t.type}">
                            <span class="text-sm text-gray-700">${typeStr} ${t.name}</span>
                        </label>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }
    container.innerHTML = html;
}

function selectFixedTasksReport() {
    const cbs = Array.from(document.querySelectorAll('.report-task-cb')).filter(cb => cb.dataset.type === 'fixed');
    if(cbs.length === 0) return;
    const allChecked = cbs.every(cb => cb.checked);
    cbs.forEach(cb => cb.checked = !allChecked);
}

function selectFloatingTasksReport() {
    const cbs = Array.from(document.querySelectorAll('.report-task-cb')).filter(cb => cb.dataset.type === 'floating');
    if(cbs.length === 0) return;
    const allChecked = cbs.every(cb => cb.checked);
    cbs.forEach(cb => cb.checked = !allChecked);
}

function selectSubjectTasksReport(subject) {
    const cbs = Array.from(document.querySelectorAll('.report-task-cb')).filter(cb => cb.dataset.subject === subject);
    if(cbs.length === 0) return;
    const allChecked = cbs.every(cb => cb.checked);
    cbs.forEach(cb => cb.checked = !allChecked);
}

function selectAllReportStudents(check) {
    document.querySelectorAll('.report-student-cb').forEach(cb => cb.checked = check);
}

function selectAllReportTasks(check) {
    document.querySelectorAll('.report-task-cb').forEach(cb => cb.checked = check);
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


let printHTML = `
        <html>
        <head>
            <title>個人繳交狀況報表</title>
            <style>
                @page { size: A4; margin: 2cm; }
                body { font-family: 'Helvetica Neue', Arial, 'Microsoft JhengHei', sans-serif; margin: 0; padding: 0; color: #333; }
                .page { page-break-after: always; min-height: 25cm; position: relative; }
                .page:last-child { page-break-after: auto; }
                h1 { text-align: center; color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 20px; }
                .header-info { display: flex; justify-content: space-between; font-size: 14pt; font-weight: bold; margin-bottom: 20px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 10.5pt; }
                th, td { border: 1px solid #cbd5e1; padding: 7px 6px; text-align: left; }
                th { background-color: #f1f5f9; font-weight: bold; color: #334155; white-space: nowrap; }
                .text-center { text-align: center; }
                .text-left { text-align: left; }
                .nowrap { white-space: nowrap; }
                .status-ok { color: #15803d; font-weight: bold; }
                .status-late { color: #b45309; font-weight: bold; }
                .status-missing { color: #b91c1c; font-weight: bold; }
                .status-returned { color: #b45309; font-weight: bold; }
                .status-excused { color: #475569; font-weight: bold; }
                
                .summary-box { 
                    border: 2px solid #1e3a8a; 
                    border-radius: 8px; 
                    padding: 14px 10px; 
                    background-color: #f8fafc;
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: space-around;
                    gap: 10px;
                    text-align: center;
                }
                .summary-item { display: flex; flex-direction: column; min-width: 90px; }
                .summary-label { font-size: 10pt; color: #64748b; margin-bottom: 4px; }
                .summary-val { font-size: 16pt; font-weight: bold; color: #1e293b; }
                .summary-sub { font-size: 10pt; color: #64748b; font-weight: normal; }
                .val-ontime { color: #15803d; }
                .val-late { color: #d97706; }
                .val-submit { color: #1d4ed8; }
                .val-missing { color: #b91c1c; }
                
                .footer { position: absolute; bottom: 0; width: 100%; text-align: center; font-size: 10pt; color: #94a3b8; }
                
                @media print {
                    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                }
            </style>
        </head>
        <body>
    `;

    selectedStudentIds.forEach(sId => {
        const student = db.students.find(s => s.id === parseInt(sId));
        if (!student) return;

        let stats = { total: 0, submitted: 0, missing: 0, returned: 0, excused: 0, late: 0 };
        let tableRows = '';

        selectedTaskVals.forEach((tid, idx) => {
            const t = db.tasks.find(x => x.id === tid);
            if (!t) return;
            
            // Find all noticeNames for this taskId
            let noticeNames = [...new Set(db.records.filter(r => r.taskId === tid).map(r => r.noticeName || ''))];
            if (db.ranges) {
                const rangeNotices = db.ranges.filter(r => r.taskId === tid).map(r => r.noticeName || '');
                rangeNotices.forEach(rn => {
                    if (!noticeNames.includes(rn)) noticeNames.push(rn);
                });
            }
            if (noticeNames.length === 0) noticeNames = [''];
            
            noticeNames.sort();
            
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
                
                let isMissing = true;
                
                if (record) {
                    const manual = (record.manualStatus || '').toString().trim();
                    const rawTs = (record.timestamp || record.fullTimestamp || '').toString().trim();
                    const leaves = ["事假", "病假", "公假", "喪假", "曠課", "遲到", "其他", "其他假別", "免交", "請假"];
                    const isMakeUp = manual.includes('請假補交') || manual.includes('請假補繳交') || rawTs.includes('請假補交') || rawTs.includes('請假補繳交');
                    const isRecLate = (manual === '遲交' || manual === 'late') ||
                                      (manual !== 'ontime' && manual !== '已交' && (rawTs.includes('[遲交]') || record.isLate === true));

                    if (isMakeUp) {
                        // 請假補交視為準時繳交
                        rowSubmitted++;
                        stats.submitted++;
                        isMissing = false;
                    } else if (manual === '退回') {
                        rowReturned++;
                        stats.returned++;
                        isMissing = false;
                    } else if (leaves.includes(manual) || (window.isLeaveStatus && window.isLeaveStatus(manual))) {
                        const lName = (window.getLeaveName && window.getLeaveName(manual)) || manual;
                        if (lName === '遲到') {
                            rowSubmitted++;
                            stats.submitted++;
                            isMissing = false;
                        } else if (lName === '曠課') {
                            rowMissing++;
                            stats.missing++;
                        } else {
                            rowExcused++;
                            stats.excused++;
                            isMissing = false;
                        }
                    } else if (manual === '缺交' || manual === '未交' || manual === '沒帶' || manual === 'missing') {
                        rowMissing++;
                        stats.missing++;
                    } else if (isRecLate) {
                        rowLate++;
                        stats.late++;
                        isMissing = false;
                    } else {
                        rowSubmitted++;
                        stats.submitted++;
                        isMissing = false;
                    }
                } else {
                    rowMissing++;
                    stats.missing++;
                }
                
                if (isMissing) {
                    missingDetails.push(nn || '無範圍');
                }
            });
            
            const effectiveRowTotal = Math.max(0, rowTotal - rowExcused);
            const onTimeRateNum = effectiveRowTotal > 0 ? Math.round((rowSubmitted / effectiveRowTotal) * 100) : null;
            const lateRateNum = effectiveRowTotal > 0 ? Math.round((rowLate / effectiveRowTotal) * 100) : null;
            const submitRateNum = effectiveRowTotal > 0 ? Math.round(((rowSubmitted + rowLate) / effectiveRowTotal) * 100) : null;

            const onTimeRateText = onTimeRateNum !== null ? `${onTimeRateNum}%` : '-';
            const lateRateText = lateRateNum !== null ? `${lateRateNum}%` : '-';
            const submitRateText = submitRateNum !== null ? `${submitRateNum}%` : '-';

            const onTimeRateColor = onTimeRateNum === null ? '#64748b' : (onTimeRateNum >= 80 ? '#15803d' : (onTimeRateNum >= 60 ? '#b45309' : '#b91c1c'));
            const lateRateColor = (lateRateNum !== null && lateRateNum > 0) ? '#d97706' : '#64748b';
            
            const missingText = missingDetails.length > 0 ? missingDetails.join(', ') : '-';
            
            tableRows += `
                <tr>
                    <td class="text-center nowrap">${idx + 1}</td>
                    <td>${t.subject} - ${t.name}</td>
                    <td class="text-center nowrap">${rowTotal}</td>
                    <td class="text-center nowrap" style="color: #15803d; font-weight: bold;">${rowSubmitted}</td>
                    <td class="text-center nowrap" style="color: ${rowLate > 0 ? '#d97706' : '#64748b'}; font-weight: ${rowLate > 0 ? 'bold' : 'normal'};">${rowLate}</td>
                    <td class="text-center nowrap" style="color: ${rowMissing > 0 ? '#b91c1c' : '#64748b'}; font-weight: ${rowMissing > 0 ? 'bold' : 'normal'};">${rowMissing}</td>
                    <td class="text-center nowrap" style="color: ${onTimeRateColor}; font-weight: bold;">${onTimeRateText}</td>
                    <td class="text-center nowrap" style="color: ${lateRateColor}; font-weight: ${lateRateNum > 0 ? 'bold' : 'normal'};">${lateRateText}</td>
                    <td class="text-center nowrap" style="font-weight: bold;">${submitRateText}</td>
                    <td style="color: #dc2626; font-size: 9.5pt;">${missingText}</td>
                </tr>
            `;
        });


        // 取得所有作業的請假紀錄
        const leaves = {};
        const allStudentRecords = db.records.filter(r => r.studentId === parseInt(sId));
        
        allStudentRecords.forEach(r => {
            if (window.isLeaveStatus && window.isLeaveStatus(r.manualStatus)) {
                const lName = window.getLeaveName(r.manualStatus);
                if (!leaves[lName]) leaves[lName] = [];
                
                const taskDef = db.tasks.find(t => t.id === r.taskId);
                const taskDisplay = taskDef ? (r.noticeName ? `${taskDef.name}(${r.noticeName})` : taskDef.name) : '未知作業';
                leaves[lName].push(taskDisplay);
            }
        });
        
        let leaveRowsHTML = '';
        if (Object.keys(leaves).length > 0) {
            let leaveDetails = [];
            for (const [lName, tasksList] of Object.entries(leaves)) {
                leaveDetails.push(`
                    <tr>
                        <td class="text-center font-bold text-blue-700">${lName}</td>
                        <td class="text-center font-bold">${tasksList.length}</td>
                        <td class="text-left text-gray-700">${tasksList.join(', ')}</td>
                    </tr>
                `);
            }
            
            leaveRowsHTML = `
                <h2 style="font-size: 14pt; color: #1e3a8a; margin-top: 30px; margin-bottom: 10px; border-bottom: 2px solid #cbd5e1; padding-bottom: 5px; text-align: left;">請假與特殊狀態紀錄 <span style="font-size: 10pt; color: #64748b; font-weight: normal; margin-left: 10px;">(包含所有科目)</span></h2>
                <table style="text-align: center; margin-bottom: 10px; width: 100%; border-collapse: collapse;">
                    <thead>
                        <tr style="border-bottom: 1px solid #ccc; background: #f8fafc;">
                            <th style="width: 20%; padding: 8px;" class="text-center">類別</th>
                            <th style="width: 20%; padding: 8px;" class="text-center">次數</th>
                            <th class="text-left" style="padding: 8px;">作業明細</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${leaveDetails.join('')}
                    </tbody>
                </table>
            `;
        }

        const effectiveStatsTotal = Math.max(0, stats.total - stats.excused);
        const totalOnTimeRate = effectiveStatsTotal > 0 ? Math.round((stats.submitted / effectiveStatsTotal) * 100) : 0;
        const totalLateRate = effectiveStatsTotal > 0 ? Math.round((stats.late / effectiveStatsTotal) * 100) : 0;
        const totalSubmitRate = effectiveStatsTotal > 0 ? Math.round(((stats.submitted + stats.late) / effectiveStatsTotal) * 100) : 0;
        const totalMissingRate = effectiveStatsTotal > 0 ? Math.round((stats.missing / effectiveStatsTotal) * 100) : 0;

        printHTML += `
            <div class="page">
                <h1>個人繳交狀況報表</h1>
                <div class="header-info">
                    <span>${(db.classInfo && db.classInfo.schoolName) || ""} ${(db.classInfo && db.classInfo.academicYear) ? db.classInfo.academicYear + "學年" : ""} ${(db.classInfo && db.classInfo.semester) || ""} ${(db.classInfo && db.classInfo.className) || ""}</span>
                    <span>姓名：${student.id} ${student.name}</span>
                </div>
                
                <table style="text-align: center;">
                    <thead>
                        <tr>
                            <th class="text-center">項次</th>
                            <th class="text-center">作業項目</th>
                            <th class="text-center">應交</th>
                            <th class="text-center">準時</th>
                            <th class="text-center">遲交</th>
                            <th class="text-center">缺交/沒帶</th>
                            <th class="text-center">準時繳交率</th>
                            <th class="text-center">遲交率</th>
                            <th class="text-center">總繳交率</th>
                            <th class="text-left">缺交/沒帶明細</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRows}
                    </tbody>
                </table>
                
                <div class="summary-box">
                    <div class="summary-item">
                        <span class="summary-label">應交總計</span>
                        <span class="summary-val">${effectiveStatsTotal}${stats.excused > 0 ? ` <span class="summary-sub">(請假${stats.excused})</span>` : ''}</span>
                    </div>
                    <div class="summary-item">
                        <span class="summary-label">準時繳交率</span>
                        <span class="summary-val val-ontime">${totalOnTimeRate}% <span class="summary-sub">(${stats.submitted}次)</span></span>
                    </div>
                    <div class="summary-item">
                        <span class="summary-label">遲交率</span>
                        <span class="summary-val val-late">${totalLateRate}% <span class="summary-sub">(${stats.late}次)</span></span>
                    </div>
                    <div class="summary-item">
                        <span class="summary-label">總繳交率</span>
                        <span class="summary-val val-submit">${totalSubmitRate}% <span class="summary-sub">(${stats.submitted + stats.late}次)</span></span>
                    </div>
                    <div class="summary-item">
                        <span class="summary-label">缺交 / 沒帶</span>
                        <span class="summary-val val-missing">${stats.missing} <span class="summary-sub">(${totalMissingRate}%)</span></span>
                    </div>
                    ${stats.returned > 0 ? `<div class="summary-item">
                        <span class="summary-label">退回未補</span>
                        <span class="summary-val" style="color: #b45309;">${stats.returned}</span>
                    </div>` : ''}
                </div>
                
                ${leaveRowsHTML}
                <div class="footer">
                    報表產出時間：${new Date().toLocaleString('zh-TW')}
                </div>
            </div>
        `;
    });

    printHTML += `
        </body>
        </html>
    `;

    // 注入 iframe
    const container = document.getElementById('report-preview-container');
    const iframe = document.getElementById('report-preview-iframe');
    const btn = document.getElementById('btn-print-report');
    
    if(container && iframe && btn) {
        container.classList.remove('hidden');
        btn.classList.remove('hidden');
        
        iframe.srcdoc = printHTML;
    }
}

function printReportIframe() {
    const iframe = document.getElementById('report-preview-iframe');
    if (iframe && iframe.contentWindow) {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
    }
}

