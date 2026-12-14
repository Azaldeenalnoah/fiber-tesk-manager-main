/* ==========================================================================
   فايبر تك — صفحة المهام مع الفلاتر ولوحة كانبان
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    debounce,
    emptyState,
    toast,
    isAdmin,
    canDo,
    monthLabel,
} from '../core.js';
import {
    kanbanHtml,
    taskTable,
    calendarHtml,
    exportTasksCsv,
    bindTaskActions,
    bindKanbanDnD,
} from '../taskviews.js';
import { openTaskForm, openShareModal } from '../modals.js';

const filters = {
    status: '',
    project_id: '',
    assignee_id: '',
    due: '',
    search: '',
};

let view = null;
let requestSeq = 0;
let calendarDate = new Date();
let lastTasks = [];

function ensureInitialState() {
    if (view === null) {
        try {
            const saved = localStorage.getItem('ft-task-view');
            view = saved === 'list' || saved === 'calendar' ? saved : 'kanban';
        } catch (error) {
            view = 'kanban';
        }
    }
    const params = state.params;
    if (params.has('due')) filters.due = params.get('due') || '';
    if (params.has('status')) filters.status = params.get('status') || '';
    if (params.has('project')) filters.project_id = params.get('project') || '';
    if (params.has('assignee') && isAdmin()) filters.assignee_id = params.get('assignee') || '';
    if (params.has('view')) {
        const requested = params.get('view');
        if (requested === 'kanban' || requested === 'list' || requested === 'calendar') {
            view = requested;
        }
        params.delete('view');
        const query = params.toString();
        history.replaceState(null, '', '#/' + (state.route || 'tasks') + (query ? '?' + query : ''));
    }
}

function selectOptions(items, selected, placeholder) {
    return `<option value="">${esc(placeholder)}</option>` + items.map((item) => (
        `<option value="${esc(String(item.value))}"${String(selected) === String(item.value) ? ' selected' : ''}>${esc(item.label)}</option>`
    )).join('');
}

function relevantProjects(projects) {
    if (isAdmin()) return projects;
    return projects.filter((project) => (
        (project.members || []).some((member) => Number(member.id) === Number(state.user?.id))
        || (project.my_stats && project.my_stats.total > 0)
    ));
}

export async function renderTasks(root) {
    ensureInitialState();

    root.innerHTML = `
        <div class="skeleton" style="height:34px;width:200px;margin-bottom:18px"></div>
        <div class="skeleton" style="height:56px;border-radius:14px;margin-bottom:16px"></div>
        <div class="kanban">
            ${[...Array(3)].map(() => '<div class="skeleton" style="height:230px;border-radius:16px"></div>').join('')}
        </div>`;

    let projects = [];
    let users = [];
    try {
        const [projectsData, usersData] = await Promise.all([
            api('projects.list'),
            canDo('tasks.manage') ? api('users.list') : Promise.resolve({ users: [] }),
        ]);
        projects = relevantProjects(projectsData.projects || []);
        users = (usersData.users || []).filter((user) => user.is_active);
    } catch (error) {
        root.innerHTML = `<div class="error-page">
            <div class="code">!</div>
            <h2>تعذر تحميل المهام</h2>
            <p>${esc(error.message)}</p>
            <button class="btn btn-primary mt-2" type="button" data-go="dashboard">${icon('arrow-right', 15)} العودة</button>
        </div>`;
        return;
    }

    const admin = isAdmin();

    root.innerHTML = `
        <div class="page-head">
            <div>
                <div class="eyebrow">${icon('tasks', 12)} مساحة العمل</div>
                <h1>المهام</h1>
                <p>${admin ? 'تابع مهام الفريق، أعد الإسناد، وحدّث الحالات.' : 'كل المهام المسندة إليك في مكان واحد.'}</p>
            </div>
            <div class="head-actions">
                <div class="segmented" id="viewToggle">
                    <button type="button" data-view="kanban" class="${view === 'kanban' ? 'active' : ''}">
                        ${icon('columns', 14)}<span class="hide-xs">لوحة</span>
                    </button>
                    <button type="button" data-view="list" class="${view === 'list' ? 'active' : ''}">
                        ${icon('list', 14)}<span class="hide-xs">قائمة</span>
                    </button>
                    <button type="button" data-view="calendar" class="${view === 'calendar' ? 'active' : ''}">
                        ${icon('calendar', 14)}<span class="hide-xs">تقويم</span>
                    </button>
                </div>
                <button class="btn btn-outline" type="button" data-export-csv title="تصدير النتائج الحالية إلى CSV">
                    ${icon('download', 16)}<span class="hide-xs">CSV</span>
                </button>
                ${canDo('tasks.manage') ? `<button class="btn btn-outline" type="button" data-share-all>
                    ${icon('whatsapp', 16)}<span>مشاركة</span>
                </button>` : ''}
                ${canDo('tasks.manage') ? `<button class="btn btn-primary" type="button" data-new-task>
                    ${icon('plus', 16)}<span>مهمة جديدة</span>
                </button>` : ''}
            </div>
        </div>

        <div class="filters-bar">
            <div class="search-box">
                ${icon('search', 15)}
                <input id="taskSearch" type="search" placeholder="ابحث في المهام..." value="${esc(filters.search)}" aria-label="بحث">
            </div>
            <select class="select" id="filterStatus" aria-label="الحالة">
                ${selectOptions([
                    { value: 'pending', label: 'قيد الانتظار' },
                    { value: 'in_progress', label: 'جاري التنفيذ' },
                    { value: 'done', label: 'مكتملة' },
                ], filters.status, 'كل الحالات')}
            </select>
            <select class="select" id="filterProject" aria-label="المشروع">
                ${selectOptions(projects.map((project) => ({ value: project.id, label: project.name })), filters.project_id, 'كل المشاريع')}
            </select>
            ${admin ? `<select class="select" id="filterAssignee" aria-label="المسؤول">
                ${selectOptions([
                    { value: 'unassigned', label: 'غير مسند' },
                    ...users.map((user) => ({ value: user.id, label: user.name })),
                ], filters.assignee_id, 'كل الأعضاء')}
            </select>` : ''}
            <select class="select" id="filterDue" aria-label="الموعد">
                ${selectOptions([
                    { value: 'today', label: 'اليوم' },
                    { value: 'week', label: 'هذا الأسبوع' },
                    { value: 'overdue', label: 'متأخرة' },
                    { value: 'upcoming', label: 'قادمة' },
                ], filters.due, 'كل المواعيد')}
            </select>
            <button class="btn-reset" type="button" id="resetFilters" title="تصفير الفلاتر">
                ${icon('refresh', 13)} تصفير
            </button>
            <div class="filter-count" id="taskCount">جارٍ التحميل...</div>
        </div>

        <div id="tasksResults"></div>`;

    const calendarToolbar = () => `
        <div class="cal-toolbar">
            <div class="cal-nav">
                <button class="icon-btn bordered" type="button" data-cal-prev title="الشهر السابق" aria-label="الشهر السابق">
                    ${icon('chevron-right', 16)}
                </button>
                <strong data-cal-label>${esc(monthLabel(calendarDate.getFullYear(), calendarDate.getMonth()))}</strong>
                <button class="icon-btn bordered" type="button" data-cal-next title="الشهر التالي" aria-label="الشهر التالي">
                    ${icon('chevron-left', 16)}
                </button>
                <button class="btn btn-outline btn-sm" type="button" data-cal-today>اليوم</button>
            </div>
            <div class="cal-legend">
                <span><i style="background:#94a3b8"></i> قيد الانتظار</span>
                <span><i style="background:#6366f1"></i> جاري التنفيذ</span>
                <span><i style="background:#10b981"></i> مكتملة</span>
            </div>
        </div>`;

    const bindCalendarControls = () => {
        const resultsEl = root.querySelector('#tasksResults');
        if (!resultsEl) return;
        resultsEl.querySelector('[data-cal-prev]')?.addEventListener('click', () => {
            calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1);
            paintCalendar();
        });
        resultsEl.querySelector('[data-cal-next]')?.addEventListener('click', () => {
            calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1);
            paintCalendar();
        });
        resultsEl.querySelector('[data-cal-today]')?.addEventListener('click', () => {
            calendarDate = new Date();
            paintCalendar();
        });
    };

    const paintCalendar = () => {
        const resultsEl = root.querySelector('#tasksResults');
        if (!resultsEl) return;
        resultsEl.innerHTML = calendarToolbar() + calendarHtml(lastTasks, calendarDate);
        bindCalendarControls();
        bindTaskActions(resultsEl);
    };

    const results = async () => {
        const seq = ++requestSeq;
        const resultsEl = root.querySelector('#tasksResults');
        const countEl = root.querySelector('#taskCount');
        if (!resultsEl) return;

        resultsEl.innerHTML = `<div class="skeleton" style="height:280px;border-radius:16px"></div>`;

        const payload = {};
        Object.entries(filters).forEach(([key, value]) => {
            if (value !== '' && value !== null) payload[key] = value;
        });

        try {
            const data = await api('tasks.list', payload);
            if (seq !== requestSeq) return;
            const tasks = data.tasks || [];
            lastTasks = tasks;
            if (countEl) countEl.textContent = tasks.length ? `${tasks.length} مهمة` : 'لا توجد نتائج';

            if (view === 'calendar') {
                paintCalendar();
                return;
            }

            if (!tasks.length) {
                resultsEl.innerHTML = emptyState(
                    'search',
                    'لا توجد مهام مطابقة',
                    'جرّب تغيير الفلاتر أو تصفيرها لعرض جميع المهام.',
                    `<button class="btn btn-outline btn-sm" type="button" data-reset-empty>${icon('refresh', 13)} تصفير الفلاتر</button>`,
                );
                resultsEl.querySelector('[data-reset-empty]')?.addEventListener('click', resetFilters);
                return;
            }

            if (view === 'list') {
                resultsEl.innerHTML = taskTable(tasks, { showProject: true, showAssignee: admin });
            } else {
                resultsEl.innerHTML = kanbanHtml(tasks, { showProject: true });
            }
            bindTaskActions(resultsEl);
            if (view === 'kanban') bindKanbanDnD(resultsEl, () => results());
        } catch (error) {
            if (seq !== requestSeq) return;
            resultsEl.innerHTML = `<div class="empty">
                <div class="empty-ico">${icon('alert', 22)}</div>
                <strong>تعذر تحميل المهام</strong>
                <p>${esc(error.message)}</p>
            </div>`;
        }
    };

    const resetFilters = () => {
        filters.status = '';
        filters.project_id = '';
        filters.assignee_id = '';
        filters.due = '';
        filters.search = '';
        const search = root.querySelector('#taskSearch');
        if (search) search.value = '';
        ['#filterStatus', '#filterProject', '#filterAssignee', '#filterDue'].forEach((selector) => {
            const select = root.querySelector(selector);
            if (select) select.value = '';
        });
        results();
    };

    const search = root.querySelector('#taskSearch');
    search?.addEventListener('input', debounce(() => {
        filters.search = search.value.trim();
        results();
    }, 280));

    const bindSelect = (selector, key) => {
        const select = root.querySelector(selector);
        select?.addEventListener('change', () => {
            filters[key] = select.value;
            results();
        });
    };
    bindSelect('#filterStatus', 'status');
    bindSelect('#filterProject', 'project_id');
    bindSelect('#filterAssignee', 'assignee_id');
    bindSelect('#filterDue', 'due');

    root.querySelector('#resetFilters')?.addEventListener('click', resetFilters);

    root.querySelectorAll('[data-view]').forEach((button) => {
        button.addEventListener('click', () => {
            const next = button.dataset.view;
            view = next === 'list' || next === 'calendar' ? next : 'kanban';
            try { localStorage.setItem('ft-task-view', view); } catch (error) { /* تجاهل */ }
            root.querySelectorAll('[data-view]').forEach((el) => {
                el.classList.toggle('active', el.dataset.view === view);
            });
            if (view === 'calendar') calendarDate = new Date();
            results();
        });
    });

    root.querySelector('[data-share-all]')?.addEventListener('click', () => openShareModal());

    root.querySelector('[data-export-csv]')?.addEventListener('click', () => {
        if (!lastTasks.length) {
            toast('لا توجد مهام لتصديرها حاليًا.', 'info');
            return;
        }
        exportTasksCsv(lastTasks);
        toast(`تم تجهيز ملف CSV يحتوي ${lastTasks.length} مهمة.`);
    });

    await results();
}

export { filters as taskFilters };
