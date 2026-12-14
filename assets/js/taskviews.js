/* ==========================================================================
   فايبر تك — عرض المهام (بطاقات، جدول، كانبان) وتفاعلاتها
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    avatar,
    statusBadge,
    priorityBadge,
    dueBadge,
    STATUS_META,
    PRIORITY_META,
    RECURRENCE_META,
    canManageTask,
    todayStr,
    toast,
    emit,
    isAdmin,
} from './core.js';
import { openTaskDetail, openTaskForm } from './modals.js';

function priorityColor(priority) {
    return (PRIORITY_META[priority] || PRIORITY_META.medium).color;
}

/* --------------------------------------------------------------------------
   بطاقة مهمة (كانبان)
   -------------------------------------------------------------------------- */

export function taskCard(task, options = {}) {
    const { showProject = true, draggable = true, showAssigneeName = false } = options;
    const done = task.status === 'done';
    const canManage = canManageTask(task);
    const isDraggable = draggable && canManage;
    const recurrence = task.recurrence && task.recurrence !== 'none'
        ? `<span class="recur-pill">${icon('repeat', 10)} ${esc((RECURRENCE_META[task.recurrence] || {}).label || '')}</span>`
        : '';
    const project = showProject && task.project_name
        ? `<span class="chip"><span class="dot" style="background:${esc(task.project_color || '#06b6d4')}"></span>${esc(task.project_name)}</span>`
        : '';
    const comments = task.comments_count
        ? `<span class="muted" style="display:inline-flex;align-items:center;gap:3px;font-size:9.5px">${icon('message', 11)} ${task.comments_count}</span>`
        : '';
    const subtasks = task.subtasks_count
        ? `<span class="muted" style="display:inline-flex;align-items:center;gap:3px;font-size:9.5px" title="المهام الفرعية المنجزة">${icon('list', 11)} ${task.subtasks_done}/${task.subtasks_count}</span>`
        : '';
    const place = (task.client_name || task.site_location)
        ? `<div class="tc-place">${icon('map-pin', 11)}<span>${esc([task.client_name, task.site_location].filter(Boolean).join(' · '))}</span></div>`
        : '';
    const checkStyle = done
        ? ' style="border-color:var(--success);background:var(--success);color:#fff"'
        : '';

    return `
        <article class="task-card ${done ? 'is-done' : ''}"
            style="--p:${priorityColor(task.priority)}"
            data-task-id="${task.id}" data-status="${task.status}"
            ${isDraggable ? 'draggable="true"' : ''} data-task-open>
            <div class="tc-title">${esc(task.title)}</div>
            ${place}
            <div class="tc-tags">
                ${project}
                ${priorityBadge(task.priority)}
                ${recurrence}
            </div>
            <div class="tc-foot">
                ${task.assignee_name
                    ? avatar({ name: task.assignee_name, avatar_color: task.assignee_color }, 'sm')
                    : `<span class="avatar sm" style="background:#cbd5e1" title="غير مسند">?</span>`}
                ${showAssigneeName
                    ? `<span class="tc-assignee-name">${esc(task.assignee_name || 'غير مسند')}</span>`
                    : ''}
                ${subtasks}
                ${comments}
                <button class="mini-check" type="button" ${checkStyle}
                    data-task-toggle data-status="${task.status}"
                    title="${done ? 'إعادة إلى قيد الانتظار' : 'إكمال المهمة'}"
                    aria-label="${done ? 'إعادة إلى قيد الانتظار' : 'إكمال المهمة'}">
                    ${icon('check', 12)}
                </button>
                ${dueBadge(task)}
            </div>
        </article>`;
}

/* --------------------------------------------------------------------------
   لوحة كانبان
   -------------------------------------------------------------------------- */

export function kanbanHtml(tasks, options = {}) {
    const columns = [
        { status: 'pending', dot: 'pending', label: STATUS_META.pending.label },
        { status: 'in_progress', dot: 'progress', label: STATUS_META.in_progress.label },
        { status: 'done', dot: 'done', label: STATUS_META.done.label },
    ];

    return `<div class="kanban">${columns.map((column) => {
        const columnTasks = tasks.filter((task) => task.status === column.status);
        return `
            <section class="kcol" data-status="${column.status}">
                <div class="kcol-head">
                    <span class="dot ${column.dot}"></span>
                    ${column.label}
                    <span class="count">${columnTasks.length}</span>
                </div>
                <div class="kcol-body">
                    ${columnTasks.length
                        ? columnTasks.map((task) => taskCard(task, options)).join('')
                        : `<div class="kcol-empty">${column.status === 'done' ? 'لا توجد مهام مكتملة بعد' : 'لا توجد مهام هنا'}</div>`}
                </div>
            </section>`;
    }).join('')}</div>`;
}

/* --------------------------------------------------------------------------
   شجرة المهام (مهمة رئيسية ← مهام فرعية)
   -------------------------------------------------------------------------- */

export function taskTreeHtml(tasks, options = {}) {
    const showCompleted = options.showCompleted !== false;
    const list = Array.isArray(tasks) ? tasks : [];
    const ids = new Set(list.map((task) => Number(task.id)));
    const byParent = new Map();
    list.forEach((task) => {
        const parent = task.parent_id && ids.has(Number(task.parent_id)) ? Number(task.parent_id) : 0;
        if (!byParent.has(parent)) byParent.set(parent, []);
        byParent.get(parent).push(task);
    });

    const doneMemo = new Map();
    const subtreeDone = (task) => {
        const key = Number(task.id);
        if (doneMemo.has(key)) return doneMemo.get(key);
        const kids = byParent.get(key) || [];
        const value = task.status === 'done' && kids.every(subtreeDone);
        doneMemo.set(key, value);
        return value;
    };

    const renderNode = (task, depth) => {
        if (!showCompleted && subtreeDone(task)) return '';
        const kids = (byParent.get(Number(task.id)) || []).filter((kid) => showCompleted || !subtreeDone(kid));
        const done = task.status === 'done';
        const meta = STATUS_META[task.status] || STATUS_META.pending;
        const progress = task.subtasks_count
            ? `<span class="tt-progress" title="المهام الفرعية المنجزة">${icon('list', 10)} ${task.subtasks_done}/${task.subtasks_count}</span>`
            : '';
        const doneBy = done && task.completed_by_name
            ? `<span class="tt-exec" title="من نفّذها">${icon('check', 10)} ${esc(task.completed_by_name)}</span>`
            : '';
        return `
            <div class="tt-node ${done ? 'is-done' : ''}" data-tt-node="${task.id}">
                <div class="tt-row" style="--depth:${Math.min(depth, 8)}">
                    ${kids.length
                        ? `<button class="tt-toggle" type="button" data-tt-toggle aria-expanded="true" aria-label="طي/فتح">${icon('chevron-down', 12)}</button>`
                        : '<span class="tt-spacer"></span>'}
                    <span class="tt-dot" style="background:${meta.tone}"></span>
                    <button class="tt-title" type="button" data-task-open data-task-id="${task.id}">${esc(task.title)}</button>
                    ${priorityBadge(task.priority)}
                    ${progress}
                    ${doneBy}
                    <span class="tt-end">
                        ${task.assignee_name ? avatar({ name: task.assignee_name, avatar_color: task.assignee_color }, 'sm') : ''}
                        ${dueBadge(task)}
                        ${isAdmin() ? `<button class="icon-btn tt-add" type="button" data-tree-add="${task.id}"
                            title="إضافة مهمة فرعية" aria-label="إضافة مهمة فرعية">${icon('plus', 12)}</button>` : ''}                    </span>
                </div>
                ${kids.length ? `<div class="tt-children">${kids.map((kid) => renderNode(kid, depth + 1)).join('')}</div>` : ''}
            </div>`;
    };

    const roots = byParent.get(0) || [];
    if (!roots.length) return '';
    return `<div class="task-tree">${roots.map((task) => renderNode(task, 0)).join('')}</div>`;
}



export function taskTable(tasks, options = {}) {
    const { showProject = true, showAssignee = true } = options;

    if (!tasks.length) return '';

    return `
        <div class="card table-wrap">
            <table class="table task-table">
                <thead>
                    <tr>
                        <th style="width:38px"></th>
                        <th>المهمة</th>
                        ${showProject ? '<th class="hide-sm">المشروع</th>' : ''}
                        ${showAssignee ? '<th class="hide-xs">المسؤول</th>' : ''}
                        <th>الموعد</th>
                        <th class="hide-sm">الأولوية</th>
                        <th class="hide-xs">الحالة</th>
                    </tr>
                </thead>
                <tbody>
                    ${tasks.map((task) => {
                        const done = task.status === 'done';
                        return `
                            <tr data-task-id="${task.id}">
                                <td>
                                    <button class="check-btn ${done ? 'checked' : ''}" type="button"
                                        data-task-toggle data-status="${task.status}"
                                        aria-label="${done ? 'إعادة إلى قيد الانتظار' : 'إكمال المهمة'}">
                                        ${icon('check', 12)}
                                    </button>
                                </td>
                                <td>
                                    <div class="cell-main" data-task-open style="cursor:pointer">
                                        <span class="dot" style="width:8px;height:8px;border-radius:50%;flex:none;background:${esc(priorityColor(task.priority))}"></span>
                                        <div style="min-width:0">
                                            <div class="title" style="${done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(task.title)}</div>
                                            <div class="sub">
                                                ${task.parent_title ? `${icon('tasks', 10)} ${esc(task.parent_title)} · ` : ''}
                                                ${task.client_name || task.site_location
                                                    ? `${icon('map-pin', 10)} ${esc([task.client_name, task.site_location].filter(Boolean).join(' · '))}`
                                                    : ''}
                                                ${(task.client_name || task.site_location) && (task.recurrence && task.recurrence !== 'none') ? ' · ' : ''}
                                                ${task.recurrence && task.recurrence !== 'none'
                                                    ? `${icon('repeat', 10)} ${esc((RECURRENCE_META[task.recurrence] || {}).label || '')}`
                                                    : ''}
                                                ${(task.comments_count && (task.recurrence !== 'none' || task.client_name || task.site_location)) ? ' · ' : ''}
                                                ${task.comments_count ? `${icon('message', 10)} ${task.comments_count}` : ''}
                                            </div>
                                        </div>
                                    </div>
                                </td>
                                ${showProject ? `<td class="hide-sm">
                                    ${task.project_name
                                        ? `<span class="chip"><span class="dot" style="background:${esc(task.project_color || '#06b6d4')}"></span>${esc(task.project_name)}</span>`
                                        : '<span class="muted" style="font-size:11px">—</span>'}
                                </td>` : ''}
                                ${showAssignee ? `<td class="hide-xs">
                                    ${task.assignee_name
                                        ? `<span class="row" style="gap:7px">${avatar({ name: task.assignee_name, avatar_color: task.assignee_color }, 'sm')}<span style="font-size:11.5px">${esc(task.assignee_name)}</span></span>`
                                        : '<span class="muted" style="font-size:11px">غير مسند</span>'}
                                </td>` : ''}
                                <td>${dueBadge(task)}</td>
                                <td class="hide-sm">${priorityBadge(task.priority)}</td>
                                <td class="hide-xs">${statusBadge(task.status)}</td>
                            </tr>`;
                    }).join('')}
                </tbody>
            </table>
        </div>`;
}

/* --------------------------------------------------------------------------
   التقويم الشهري
   -------------------------------------------------------------------------- */

const CAL_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function calendarHtml(tasks, viewDate) {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = todayStr();

    const byDay = new Map();
    tasks.forEach((task) => {
        if (!task.due_date || !String(task.due_date).startsWith(monthKey)) return;
        const day = Number(String(task.due_date).slice(8, 10));
        if (!byDay.has(day)) byDay.set(day, []);
        byDay.get(day).push(task);
    });
    byDay.forEach((list) => list.sort((a, b) => {
        const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
        return (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2);
    }));

    const cells = [];
    for (let i = 0; i < firstDay; i += 1) {
        cells.push('<div class="cal-day is-empty" aria-hidden="true"></div>');
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
        const key = `${monthKey}-${String(day).padStart(2, '0')}`;
        const list = byDay.get(day) || [];
        const shown = list.slice(0, 3);
        const extra = list.length - shown.length;
        cells.push(`
            <div class="cal-day ${key === today ? 'is-today' : ''} ${list.length ? 'has-tasks' : ''}" data-cal-day="${key}">
                <div class="cal-daynum">
                    <span>${day}</span>
                    ${list.length ? `<b>${list.length}</b>` : ''}
                </div>
                <div class="cal-day-tasks">
                    ${shown.map((task) => `
                        <button class="cal-task ${task.status === 'done' ? 'is-done' : ''}"
                            type="button" style="--p:${(PRIORITY_META[task.priority] || PRIORITY_META.medium).color}"
                            data-task-id="${task.id}" data-task-open
                            title="${esc(task.title)}${task.client_name ? ' — ' + esc(task.client_name) : ''}">
                            ${icon(task.status === 'done' ? 'check' : 'circle', 9)}
                            <span>${esc(task.title)}</span>
                        </button>`).join('')}
                    ${extra > 0 ? `<span class="cal-more">+${extra} مهام أخرى</span>` : ''}
                </div>
            </div>`);
    }
    const trailing = (7 - ((firstDay + daysInMonth) % 7)) % 7;
    for (let i = 0; i < trailing; i += 1) {
        cells.push('<div class="cal-day is-empty" aria-hidden="true"></div>');
    }

    return `
        <div class="card calendar-card">
            <div class="cal-weekdays">${CAL_DAYS.map((label) => `<span>${label}</span>`).join('')}</div>
            <div class="cal-grid">${cells.join('')}</div>
        </div>`;
}

/* --------------------------------------------------------------------------
   تصدير المهام إلى CSV (متوافق مع Excel العربي)
   -------------------------------------------------------------------------- */

export function exportTasksCsv(tasks, filename = '') {
    const list = Array.isArray(tasks) ? tasks : [];
    const headers = [
        'العنوان', 'الوصف', 'العميل / الجهة', 'موقع العمل', 'المشروع', 'المسؤول',
        'الحالة', 'الأولوية', 'تاريخ الاستحقاق', 'التكرار', 'عدد التعليقات', 'تاريخ الإنشاء',
    ];
    const rows = list.map((task) => [
        task.title || '',
        task.description || '',
        task.client_name || '',
        task.site_location || '',
        task.project_name || '',
        task.assignee_name || 'غير مسند',
        (STATUS_META[task.status] || STATUS_META.pending).label,
        (PRIORITY_META[task.priority] || PRIORITY_META.medium).label,
        task.due_date || '',
        (RECURRENCE_META[task.recurrence] || RECURRENCE_META.none).label,
        task.comments_count || 0,
        task.created_at || '',
    ]);

    const escapeCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [headers, ...rows]
        .map((row) => row.map(escapeCell).join(','))
        .join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename || `fibertech-tasks-${todayStr()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* --------------------------------------------------------------------------
   ربط التفاعلات
   -------------------------------------------------------------------------- */

export function bindTaskActions(root) {
    root.querySelectorAll('[data-tt-toggle]').forEach((button) => {
        if (button.dataset.boundToggle === '1') return;
        button.dataset.boundToggle = '1';
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const node = button.closest('[data-tt-node]');
            if (!node) return;
            const collapsed = node.classList.toggle('is-collapsed');
            button.setAttribute('aria-expanded', String(!collapsed));
        });
    });

    root.querySelectorAll('[data-tree-add]').forEach((button) => {
        if (button.dataset.boundAdd === '1') return;
        button.dataset.boundAdd = '1';
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const node = button.closest('[data-tt-node]');
            const parentTitle = node?.querySelector('.tt-title')?.textContent?.trim() || '';
            openTaskForm({
                defaults: {
                    parent_id: Number(button.dataset.treeAdd),
                    parent_title: parentTitle,
                },
            });
        });
    });

    root.querySelectorAll('[data-task-open]').forEach((element) => {
        if (element.dataset.boundOpen === '1') return;
        element.dataset.boundOpen = '1';
        element.addEventListener('click', (event) => {
            if (event.target.closest('[data-task-toggle]')) return;
            const id = Number(element.dataset.taskId || element.closest('[data-task-id]')?.dataset.taskId);
            if (!id) return;
            event.preventDefault();
            openTaskDetail(id);
        });
    });

    root.querySelectorAll('[data-task-toggle]').forEach((button) => {
        if (button.dataset.boundToggle === '1') return;
        button.dataset.boundToggle = '1';
        button.addEventListener('click', async (event) => {
            event.preventDefault();
            event.stopPropagation();
            const holder = button.closest('[data-task-id]');
            const taskId = Number(button.dataset.taskId || holder?.dataset.taskId);
            if (!taskId) return;
            const status = button.dataset.status || 'pending';
            const next = status === 'done' ? 'pending' : 'done';
            button.disabled = true;
            try {
                await api('tasks.status', { id: taskId, status: next });
                toast(next === 'done' ? 'تم إكمال المهمة ✓' : 'أُعيدت المهمة إلى قيد الانتظار.');
                emit('ft:changed');
            } catch (error) {
                button.disabled = false;
                toast(error.message, 'error');
            }
        });
    });
}

/* --------------------------------------------------------------------------
   السحب والإفلات في كانبان
   -------------------------------------------------------------------------- */

export function bindKanbanDnD(root, onChange = null) {
    if (!state.user) return;

    root.querySelectorAll('.task-card[draggable="true"]').forEach((card) => {
        card.addEventListener('dragstart', (event) => {
            event.dataTransfer.setData('text/plain', card.dataset.taskId || '');
            event.dataTransfer.effectAllowed = 'move';
            card.classList.add('dragging');
        });
        card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
            root.querySelectorAll('.kcol.drag-over').forEach((column) => column.classList.remove('drag-over'));
        });
    });

    root.querySelectorAll('.kcol[data-status]').forEach((column) => {
        column.addEventListener('dragover', (event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            column.classList.add('drag-over');
        });
        column.addEventListener('dragleave', (event) => {
            if (!column.contains(event.relatedTarget)) column.classList.remove('drag-over');
        });
        column.addEventListener('drop', async (event) => {
            event.preventDefault();
            column.classList.remove('drag-over');
            const id = Number(event.dataTransfer.getData('text/plain'));
            const status = column.dataset.status;
            if (!id || !status) return;
            try {
                await api('tasks.status', { id, status });
                toast(status === 'done' ? 'تم إكمال المهمة ✓' : 'تم تحديث حالة المهمة.');
                if (typeof onChange === 'function') onChange();
                else emit('ft:changed');
            } catch (error) {
                toast(error.message, 'error');
            }
        });
    });
}
