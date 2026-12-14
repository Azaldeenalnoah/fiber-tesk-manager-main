/* ==========================================================================
   فايبر تك — المشاريع وصفحة المشروع
   ========================================================================== */

import {
    api,
    esc,
    icon,
    avatar,
    avatarStack,
    progressBar,
    emptyState,
    fmtDate,
    todayStr,
    addDays,
    debounce,
    navigate,
    PROJECT_STATUS_META,
    STATUS_META,
    PRIORITY_META,
    statusBadge,
    priorityBadge,
    dueBadge,
    toast,
    confirmDialog,
    isAdmin,
    canDo,
    timeAgo,
} from '../core.js';
import {
    kanbanHtml,
    taskTreeHtml,
    bindTaskActions,
    bindKanbanDnD,
} from '../taskviews.js';
import {
    openProjectForm,
    openProjectAccessModal,
    openTaskForm,
    openShareModal,
} from '../modals.js';

function visibleProjects(projects) {
    // الخادم يرسل للعضو مشاريعه المسموح له بها فقط.
    return Array.isArray(projects) ? projects : [];
}

function projectStats(project) {
    if (!isAdmin() && project.my_stats) return project.my_stats;
    return project.stats || { total: 0, done: 0, overdue: 0, percent: 0 };
}

export function projectCardHtml(project) {
    const stats = projectStats(project);
    const percent = Number(stats.percent) || 0;
    const status = PROJECT_STATUS_META[project.status] || PROJECT_STATUS_META.active;
    const created = project.created_at
        ? fmtDate(String(project.created_at).slice(0, 10), { year: true })
        : '';

    return `
        <article class="project-card" style="--pc:${esc(project.color || '#06b6d4')}"
            data-go="project/${project.id}">
            <div class="pc-top">
                <div class="pc-icon">${icon('folder', 20)}</div>
                <div class="pc-head">
                    <h3>${esc(project.name)}</h3>
                    <div class="pc-status">
                        <span class="sdot" style="color:${status.color}"></span>
                        ${esc(status.label)}${created ? ` · ${esc(created)}` : ''}
                    </div>
                </div>
            </div>
            <p class="pc-desc">${esc(project.description || 'لا يوجد وصف لهذا المشروع.')}</p>
            <div class="pc-progress">
                <div class="lbl">
                    <span>${isAdmin() ? 'نسبة إنجاز المشروع' : 'نسبة إنجازك'}</span>
                    <b>${percent}%</b>
                </div>
                ${progressBar(percent)}
            </div>
            <div class="pc-bottom">
                <div class="pc-counts">
                    <span>${icon('tasks', 12)} ${stats.total || 0} مهمة</span>
                    <span>${icon('check-circle', 12)} ${stats.done || 0}</span>
                    ${stats.overdue ? `<span class="prio-urgent">${icon('alert', 12)} ${stats.overdue}</span>` : ''}
                </div>
                ${(project.members || []).length ? avatarStack(project.members, 4) : ''}
            </div>
        </article>`;
}

/* --------------------------------------------------------------------------
   قائمة المشاريع
   -------------------------------------------------------------------------- */

export async function renderProjects(root) {
    root.innerHTML = `
        <div class="projects-grid">
            ${[...Array(6)].map(() => '<div class="skeleton sk-card" style="height:230px"></div>').join('')}
        </div>`;

    let data;
    try {
        data = await api('projects.list');
    } catch (error) {
        root.innerHTML = `<div class="error-page">
            <div class="code">!</div>
            <h2>تعذر تحميل المشاريع</h2>
            <p>${esc(error.message)}</p>
            <button class="btn btn-primary mt-2" type="button" data-go="dashboard">${icon('arrow-right', 15)} العودة للوحة التحكم</button>
        </div>`;
        return;
    }

    const projects = visibleProjects(data.projects || []);

    root.innerHTML = `
        <div class="page-head">
            <div>
                <div class="eyebrow">${icon('folder', 12)} مساحة العمل</div>
                <h1>المشاريع</h1>
                <p>${projects.length ? `${projects.length} مشروعًا في مساحة العمل` : 'ابدأ بإنشاء أول مشروع لفريقك'}.</p>
            </div>
            <div class="head-actions">
                ${canDo('projects.manage') ? `<button class="btn btn-primary" type="button" data-new-project>
                    ${icon('plus', 16)}<span>مشروع جديد</span>
                </button>` : ''}
            </div>
        </div>
        ${projects.length
            ? `<div class="projects-grid">${projects.map((project) => projectCardHtml(project)).join('')}</div>`
            : emptyState(
                'folder',
                'لا توجد مشاريع بعد',
                isAdmin()
                    ? 'أنشئ مشروعًا واجمع أعضاء الفريق ثم ابدأ بإسناد المهام.'
                    : 'لم يتم إضافتك إلى أي مشروع بعد. تواصل مع مدير الشركة.',
                isAdmin()
                    ? `<button class="btn btn-primary" type="button" data-new-project>${icon('plus', 15)} إنشاء مشروع</button>`
                    : '',
            )}`;
    
    root.querySelectorAll('[data-go^="project/"]').forEach((card) => {
        card.addEventListener('click', (event) => {
            event.preventDefault();
            location.hash = '#/' + card.getAttribute('data-go');
        });
    });
}

/* --------------------------------------------------------------------------
   صفحة مشروع واحد
   -------------------------------------------------------------------------- */

export async function renderProject(root, id) {
    root.innerHTML = `<div class="skeleton" style="height:170px;border-radius:24px"></div>
        <div class="skeleton" style="height:300px;margin-top:16px;border-radius:18px"></div>`;

    let data;
    try {
        data = await api('projects.get', { id: Number(id) });
    } catch (error) {
        root.innerHTML = `<div class="error-page">
            <div class="code">404</div>
            <h2>تعذر عرض المشروع</h2>
            <p>${esc(error.message)}</p>
            <button class="btn btn-primary mt-2" type="button" data-go="projects">${icon('arrow-right', 15)} كل المشاريع</button>
        </div>`;
        return;
    }

    const project = data.project;
    const tasks = data.tasks || [];
    const memberProgress = project.member_progress || [];
    const admin = isAdmin();
    const status = PROJECT_STATUS_META[project.status] || PROJECT_STATUS_META.active;

    let stats;
    if (admin) {
        stats = project.stats || { total: tasks.length, done: 0, overdue: 0, percent: 0 };
    } else {
        const done = tasks.filter((task) => task.status === 'done').length;
        const overdue = tasks.filter((task) => (
            task.status !== 'done' && task.due_date && task.due_date < todayStr()
        )).length;
        stats = {
            total: tasks.length,
            done,
            overdue,
            percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
        };
    }
    const percent = Number(stats.percent) || 0;
    const openTasks = tasks.filter((task) => task.status !== 'done');

    root.innerHTML = `
        <div class="row wrap mb-2">
            <button class="btn btn-ghost btn-sm" type="button" data-go="projects">
                ${icon('arrow-right', 15)} كل المشاريع
            </button>
        </div>

        <section class="project-hero" style="--pc:${esc(project.color || '#06b6d4')}">
            <div class="ph-top">
                <div class="ph-icon">${icon('folder', 26)}</div>
                <div class="ph-copy">
                    <h1>${esc(project.name)}</h1>
                    <p>${esc(project.description || 'لا يوجد وصف لهذا المشروع.')}</p>
                </div>
                <div class="ph-actions">
                    ${canDo('tasks.manage') ? `
                        <button class="btn btn-outline btn-sm" type="button" data-project-add-task>
                            ${icon('plus', 14)} مهمة
                        </button>
                        <button class="btn btn-outline btn-sm" type="button" data-project-share>
                            ${icon('whatsapp', 14)} واتساب
                        </button>` : ''}
                    ${canDo('projects.manage') ? `
                        <button class="btn btn-outline btn-sm" type="button" data-project-access>
                            ${icon('eye', 14)} الظهور
                        </button>
                        <button class="btn btn-soft btn-sm" type="button" data-project-edit>
                            ${icon('edit', 14)} تعديل
                        </button>
                        <button class="icon-btn bordered danger" type="button" data-project-delete title="حذف المشروع">
                            ${icon('trash', 15)}
                        </button>` : ''}
                </div>
            </div>

            <div class="ph-meta">
                <span class="badge" style="background:${status.color}1f;color:${status.color}">
                    <span class="dot"></span>${esc(status.label)}
                </span>
                ${project.start_date ? `<span class="chip">${icon('calendar', 12)} البداية: ${esc(fmtDate(project.start_date, { year: true }))}</span>` : ''}
                ${project.end_date ? `<span class="chip">${icon('flag', 12)} النهاية: ${esc(fmtDate(project.end_date, { year: true }))}</span>` : ''}
                ${(project.members || []).length
                    ? `<span class="chip">${avatarStack(project.members, 5)} ${project.members.length} عضو</span>`
                    : '<span class="chip">لا يوجد أعضاء</span>'}
                <span class="chip">${icon('tasks', 12)} ${stats.total || 0} مهمة</span>
                ${stats.overdue ? `<span class="chip prio-urgent">${icon('alert', 12)} ${stats.overdue} متأخرة</span>` : ''}
            </div>

            <div class="mt-2">
                <div class="pc-progress" style="max-width:460px">
                    <div class="lbl">
                        <span>${admin ? 'نسبة إنجاز المشروع' : 'نسبة إنجازك في المشروع'}</span>
                        <b>${percent}%</b>
                    </div>
                    ${progressBar(percent)}
                </div>
            </div>
        </section>

        ${memberProgress.length ? `
        <section class="card card-pad mt-2 member-progress-card">
            <div class="row between mb-2">
                <h2 style="margin:0;font-size:14px;font-weight:800;display:flex;align-items:center;gap:8px">
                    ${icon('users', 16)} إنجاز الفريق في المشروع
                </h2>
                <span class="count-pill">${percent}% إجمالي</span>
            </div>
            <div class="team-progress-list">
                ${memberProgress.map((member) => `
                    <div class="team-row">
                        ${avatar({ name: member.name, avatar_color: member.avatar_color }, 'sm')}
                        <div class="tr-meta">
                            <strong>${esc(member.name)}</strong>
                            <span>${esc(member.job_title || (member.role === 'owner' ? 'المالك' : (member.role === 'admin' ? 'مدير النظام' : (member.role === 'unassigned' ? 'مهام بدون مسؤول' : 'عضو فريق'))))} · ${member.done}/${member.total} مهمة${member.overdue ? ` · ${member.overdue} متأخرة` : ''}</span>
                        </div>
                        <div class="tr-bar">
                            ${progressBar(member.percent)}
                            <b>${member.percent}%</b>
                        </div>
                    </div>
                `).join('')}
            </div>
        </section>` : ''}

        <div class="sub-toolbar">
            <h2>${icon('tasks', 16)} مهام المشروع <span class="count-pill" id="projectTaskCount">${tasks.length}</span></h2>
            <div class="segmented" id="projectViewToggle">
                <button type="button" data-pview="tree">${icon('list', 14)}<span class="hide-xs">شجرة</span></button>
                <button type="button" data-pview="list">${icon('tasks', 14)}<span class="hide-xs">قائمة</span></button>
                <button type="button" data-pview="kanban">${icon('columns', 14)}<span class="hide-xs">لوحة</span></button>
                <button type="button" data-pview="history">${icon('clock', 14)}<span class="hide-xs">السجل</span></button>
            </div>
        </div>

        <div id="projectTasksArea"></div>`;

    bindTaskActions(root);

    const area = root.querySelector('#projectTasksArea');
    const viewButtons = root.querySelectorAll('[data-pview]');
    const VIEWS = ['tree', 'list', 'kanban', 'history'];
    let projectView = 'tree';
    try {
        const saved = localStorage.getItem('ft-project-view');
        if (VIEWS.includes(saved)) projectView = saved;
    } catch (error) { /* تجاهل */ }
    let sortPref = 'smart';
    try {
        sortPref = localStorage.getItem('ft-project-sort') || 'smart';
    } catch (error) { /* تجاهل */ }

    let treeTasks = null;
    let historyTasks = null;

    const defaultFilters = () => ({
        search: '', quick: '', assignee: '', priority: '', due: '',
        hasNote: false, hasSubtasks: false, sort: sortPref,
    });
    let filters = defaultFilters();

    const isOverdue = (task) => task.status !== 'done' && !!task.due_date && task.due_date < todayStr();

    const matches = (task) => {
        if (filters.quick === 'open' && task.status === 'done') return false;
        if (filters.quick === 'done' && task.status !== 'done') return false;
        if (filters.quick === 'overdue' && !isOverdue(task)) return false;
        if (filters.quick === 'unassigned' && (task.assignee_id || task.status === 'done')) return false;
        if (filters.quick === 'notes' && !task.note) return false;
        if (filters.assignee === 'none' && task.assignee_id) return false;
        if (filters.assignee && filters.assignee !== 'none' && Number(task.assignee_id) !== Number(filters.assignee)) return false;
        if (filters.priority && task.priority !== filters.priority) return false;
        if (filters.due === 'overdue' && !isOverdue(task)) return false;
        if (filters.due === 'today' && task.due_date !== todayStr()) return false;
        if (filters.due === 'week') {
            const end = addDays(todayStr(), 7);
            if (!(task.due_date && task.due_date >= todayStr() && task.due_date <= end)) return false;
        }
        if (filters.due === 'none' && task.due_date) return false;
        if (filters.hasNote && !task.note) return false;
        if (filters.hasSubtasks && !task.subtasks_count) return false;
        if (filters.search) {
            const haystack = `${task.title} ${task.description || ''} ${task.note || ''} ${task.client_name || ''} ${task.site_location || ''} ${task.assignee_name || ''}`.toLowerCase();
            if (!haystack.includes(filters.search.toLowerCase())) return false;
        }
        return true;
    };

    const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 };
    const sortList = (list) => {
        const arr = [...list];
        const byDue = (a, b) => String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31'));
        switch (filters.sort) {
            case 'due': arr.sort(byDue); break;
            case 'priority': arr.sort((a, b) => (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2)); break;
            case 'newest': arr.sort((a, b) => b.id - a.id); break;
            case 'oldest': arr.sort((a, b) => a.id - b.id); break;
            case 'title': arr.sort((a, b) => String(a.title).localeCompare(String(b.title), 'ar')); break;
            default:
                arr.sort((a, b) => ((a.status === 'done') - (b.status === 'done'))
                    || byDue(a, b)
                    || ((priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2))
                    || (b.id - a.id));
        }
        return arr;
    };

    // إبقاء الآباء كسياق عند مطابقة أحد الأبناء فقط.
    const treeWithContext = (list) => {
        const byId = new Map(list.map((task) => [Number(task.id), task]));
        const keep = new Set();
        list.filter(matches).forEach((task) => {
            let current = task;
            let guard = 0;
            while (current && guard < 100) {
                keep.add(Number(current.id));
                current = current.parent_id ? byId.get(Number(current.parent_id)) : null;
                guard += 1;
            }
        });
        return list.filter((task) => keep.has(Number(task.id)));
    };

    const userOptions = () => {
        const map = new Map();
        (project.members || []).forEach((member) => map.set(Number(member.id), member));
        (treeTasks || []).forEach((task) => {
            if (task.assignee_id && !map.has(Number(task.assignee_id))) {
                map.set(Number(task.assignee_id), {
                    id: task.assignee_id,
                    name: task.assignee_name,
                    avatar_color: task.assignee_color,
                });
            }
        });
        return Array.from(map.values());
    };

    const opts = (items, selected, placeholder = '') => {
        const head = placeholder !== '' ? `<option value="">${esc(placeholder)}</option>` : '';
        return head + items.map((item) => (
            `<option value="${esc(String(item.value))}"${String(selected) === String(item.value) ? ' selected' : ''}>${esc(item.label)}</option>`
        )).join('');
    };

    const counts = () => {
        const list = treeTasks || [];
        return {
            all: list.length,
            open: list.filter((task) => task.status !== 'done').length,
            done: list.filter((task) => task.status === 'done').length,
            overdue: list.filter(isOverdue).length,
            unassigned: list.filter((task) => task.status !== 'done' && !task.assignee_id).length,
            notes: list.filter((task) => task.note).length,
        };
    };

    const chipsHtml = () => {
        const c = counts();
        const chip = (key, label, count, iconName) => `
            <button class="pf-chip ${filters.quick === key ? 'active' : ''}" type="button" data-quick="${key}">
                ${icon(iconName, 12)} ${label} <b>${count}</b>
            </button>`;
        return `<div class="pf-chips">
            ${chip('', 'الكل', c.all, 'grid')}
            ${chip('open', 'المتبقية', c.open, 'clock')}
            ${chip('done', 'المنفذة', c.done, 'check-circle')}
            ${chip('overdue', 'المتأخرة', c.overdue, 'alert')}
            ${chip('unassigned', 'بلا مسؤول', c.unassigned, 'user-plus')}
            ${chip('notes', 'بها ملاحظات', c.notes, 'clipboard')}
        </div>`;
    };

    const filterBarHtml = () => `
        <div class="pf-bar">
            <div class="pf-row">
                <div class="search-box">
                    ${icon('search', 15)}
                    <input id="pfSearch" type="search" placeholder="ابحث في العنوان، الوصف، الملاحظات، العميل..." value="${esc(filters.search)}" aria-label="بحث">
                </div>
                <select class="select" id="pfAssignee" aria-label="المسؤول">
                    ${opts([
                        { value: 'none', label: 'بدون مسؤول' },
                        ...userOptions().map((user) => ({ value: user.id, label: user.name })),
                    ], filters.assignee, 'كل المسؤولين')}
                </select>
                <select class="select" id="pfPriority" aria-label="الأولوية">
                    ${opts(Object.entries(PRIORITY_META).map(([value, meta]) => ({ value, label: meta.label })), filters.priority, 'كل الأولويات')}
                </select>
                <select class="select" id="pfDue" aria-label="الموعد">
                    ${opts([
                        { value: 'overdue', label: 'متأخرة' },
                        { value: 'today', label: 'اليوم' },
                        { value: 'week', label: 'هذا الأسبوع' },
                        { value: 'none', label: 'بدون موعد' },
                    ], filters.due, 'كل المواعيد')}
                </select>
                <select class="select" id="pfSort" aria-label="الترتيب">
                    ${opts([
                        { value: 'smart', label: 'ترتيب ذكي' },
                        { value: 'due', label: 'حسب الموعد' },
                        { value: 'priority', label: 'حسب الأولوية' },
                        { value: 'newest', label: 'الأحدث أولًا' },
                        { value: 'oldest', label: 'الأقدم أولًا' },
                        { value: 'title', label: 'أبجديًا' },
                    ], filters.sort)}
                </select>
            </div>
            <div class="pf-row pf-row-2">
                <label class="pf-toggle"><input type="checkbox" id="pfHasNote" ${filters.hasNote ? 'checked' : ''}> ${icon('clipboard', 11)} بها ملاحظات</label>
                <label class="pf-toggle"><input type="checkbox" id="pfHasSubtasks" ${filters.hasSubtasks ? 'checked' : ''}> ${icon('list', 11)} بها مهام فرعية</label>
                <button class="btn-reset" type="button" id="pfReset">${icon('refresh', 13)} تصفير</button>
                <span class="pf-count" id="pfCount"></span>
                ${admin ? `<button class="btn btn-primary btn-sm" type="button" data-project-add-task>
                    ${icon('plus', 14)} مهمة جديدة
                </button>` : ''}
            </div>
        </div>`;

    const emptyForFilter = () => (treeTasks && treeTasks.length
        ? emptyState('search', 'لا توجد مهام مطابقة', 'جرّب تغيير الفلاتر أو تصفيرها لعرض كل المهام.',
            `<button class="btn btn-outline btn-sm" type="button" data-pf-reset>${icon('refresh', 13)} تصفير الفلاتر</button>`)
        : emptyState('tasks', 'لا توجد مهام في هذا المشروع',
            admin ? 'أضف أول مهمة وحدد المسؤول والموعد.' : 'لم تُسند إليك مهام في هذا المشروع بعد.',
            admin ? `<button class="btn btn-primary" type="button" data-project-add-task>${icon('plus', 15)} إضافة مهمة</button>` : ''));

    const taskRow = (task, options = {}) => {
        const done = task.status === 'done';
        const overdue = isOverdue(task);
        const history = !!options.history;
        return `
            <article class="pt-row ${done ? 'is-done' : ''} ${overdue ? 'is-overdue' : ''}" data-task-open data-task-id="${task.id}">
                <span class="pt-ico" title="${esc((STATUS_META[task.status] || STATUS_META.pending).label)}">
                    ${icon(done ? 'check-circle' : (task.status === 'in_progress' ? 'clock' : 'circle'), 16)}
                </span>
                <div class="pt-main">
                    <div class="pt-title">${esc(task.title)}</div>
                    <div class="pt-sub">
                        ${task.parent_title ? `<span class="pt-meta">${icon('tasks', 10)} ضمن ${esc(task.parent_title)}</span>` : ''}
                        ${statusBadge(task.status)}
                        ${priorityBadge(task.priority)}
                        ${task.subtasks_count ? `<span class="pt-meta">${icon('list', 10)} ${task.subtasks_done}/${task.subtasks_count}</span>` : ''}
                        ${task.comments_count ? `<span class="pt-meta">${icon('message', 10)} ${task.comments_count}</span>` : ''}
                        ${task.note ? `<span class="pt-note" title="${esc(task.note)}">${icon('clipboard', 10)} ${esc(task.note)}</span>` : ''}
                        ${history && task.completion_note ? `<span class="pt-note">${icon('check-circle', 10)} ${esc(task.completion_note)}</span>` : ''}
                    </div>
                </div>
                <div class="pt-side">
                    ${task.assignee_name
                        ? `<span class="pt-user">${avatar({ name: task.assignee_name, avatar_color: task.assignee_color }, 'sm')}<span class="hide-xs">${esc(task.assignee_name)}</span></span>`
                        : '<span class="muted" style="font-size:10.5px">غير مسند</span>'}
                    ${task.due_date ? dueBadge(task) : ''}
                    ${history
                        ? `<span class="pt-exec" title="من نفّذها">
                                ${task.completed_by_name ? avatar({ name: task.completed_by_name, avatar_color: task.completed_by_color }, 'sm') : ''}
                                <span>${task.completed_by_name ? esc(task.completed_by_name) : 'غير معروف'}</span>
                                <small>${task.completed_at ? esc(timeAgo(task.completed_at)) : ''}</small>
                           </span>`
                        : (done && task.completed_by_name ? `<span class="pt-exec">${icon('check', 10)} ${esc(task.completed_by_name)}</span>` : '')}
                </div>
            </article>`;
    };

    const bindAddTask = (scope) => {
        scope.querySelectorAll('[data-project-add-task]').forEach((button) => {
            button.addEventListener('click', () => openTaskForm({ defaults: { project_id: project.id } }));
        });
    };

    const resetFilters = () => {
        filters = defaultFilters();
        const search = area.querySelector('#pfSearch');
        if (search) search.value = '';
        ['#pfAssignee', '#pfPriority', '#pfDue'].forEach((selector) => {
            const el = area.querySelector(selector);
            if (el) el.value = '';
        });
        ['#pfHasNote', '#pfHasSubtasks'].forEach((selector) => {
            const el = area.querySelector(selector);
            if (el) el.checked = false;
        });
        paint();
    };

    const paint = () => {
        if (projectView === 'history') {
            paintHistory();
            return;
        }
        const holder = area.querySelector('#pfResults');
        if (!holder || !treeTasks) return;

        const filtered = sortList(treeTasks.filter(matches));
        if (projectView === 'tree') {
            const context = sortList(treeWithContext(treeTasks));
            holder.innerHTML = context.length ? taskTreeHtml(context, { showCompleted: true }) : emptyForFilter();
        } else {
            holder.innerHTML = filtered.length
                ? `<div class="pt-list">${filtered.map((task) => taskRow(task)).join('')}</div>`
                : emptyForFilter();
        }
        bindTaskActions(holder);
        bindAddTask(holder);
        holder.querySelector('[data-pf-reset]')?.addEventListener('click', resetFilters);

        const countEl = area.querySelector('#pfCount');
        if (countEl) countEl.textContent = `${filtered.length} من ${treeTasks.length} مهمة`;
        const chips = area.querySelector('#pfChips');
        if (chips) {
            chips.innerHTML = chipsHtml();
            chips.querySelectorAll('[data-quick]').forEach((button) => {
                button.addEventListener('click', () => {
                    filters.quick = button.dataset.quick;
                    paint();
                });
            });
        }
        const totalEl = root.querySelector('#projectTaskCount');
        if (totalEl) totalEl.textContent = String(treeTasks.length);
    };

    const paintHistory = () => {
        const holder = area.querySelector('#pfResults');
        if (!holder) return;
        const query = filters.search.toLowerCase();
        const list = (historyTasks || []).filter((task) => {
            if (!query) return true;
            return `${task.title} ${task.note || ''} ${task.completion_note || ''} ${task.completed_by_name || ''} ${task.parent_title || ''}`
                .toLowerCase().includes(query);
        });
        holder.innerHTML = list.length
            ? `<div class="pt-list">${list.map((task) => taskRow(task, { history: true })).join('')}</div>`
            : emptyState('check-circle', 'لا يوجد سجل مطابق', query ? 'جرّب كلمة بحث أخرى.' : 'ستظهر هنا المهام المكتملة ومن قام بتنفيذها.');
        bindTaskActions(holder);
        const countEl = area.querySelector('#pfCount');
        if (countEl) countEl.textContent = `${list.length} من ${(historyTasks || []).length} مهمة منفذة`;
    };

    const bindFilterBar = () => {
        const search = area.querySelector('#pfSearch');
        search?.addEventListener('input', debounce(() => {
            filters.search = search.value.trim();
            paint();
        }, 220));
        const bindSelect = (selector, key) => {
            const el = area.querySelector(selector);
            el?.addEventListener('change', () => {
                filters[key] = el.value;
                if (key === 'sort') {
                    sortPref = el.value;
                    try { localStorage.setItem('ft-project-sort', sortPref); } catch (error) { /* تجاهل */ }
                }
                paint();
            });
        };
        bindSelect('#pfAssignee', 'assignee');
        bindSelect('#pfPriority', 'priority');
        bindSelect('#pfDue', 'due');
        bindSelect('#pfSort', 'sort');
        area.querySelector('#pfHasNote')?.addEventListener('change', (event) => {
            filters.hasNote = event.target.checked;
            paint();
        });
        area.querySelector('#pfHasSubtasks')?.addEventListener('change', (event) => {
            filters.hasSubtasks = event.target.checked;
            paint();
        });
        area.querySelector('#pfReset')?.addEventListener('click', resetFilters);
    };

    const renderTree = async (force = false) => {
        area.innerHTML = `<div class="skeleton" style="height:260px;border-radius:16px"></div>`;
        try {
            if (!treeTasks || force) {
                const payload = { project_id: project.id };
                treeTasks = (await api('tasks.tree', payload)).tasks || [];
            }
        } catch (error) {
            area.innerHTML = `<div class="empty"><div class="empty-ico">${icon('alert', 22)}</div>
                <strong>تعذر تحميل المهام</strong><p>${esc(error.message)}</p></div>`;
            return;
        }
        area.innerHTML = `${filterBarHtml()}<div id="pfChips"></div><div id="pfResults"></div>`;
        bindFilterBar();
        const chips = area.querySelector('#pfChips');
        chips.innerHTML = chipsHtml();
        chips.querySelectorAll('[data-quick]').forEach((button) => {
            button.addEventListener('click', () => {
                filters.quick = button.dataset.quick;
                paint();
            });
        });
        paint();
    };

    const renderHistory = async (force = false) => {
        area.innerHTML = `<div class="skeleton" style="height:260px;border-radius:16px"></div>`;
        try {
            if (!historyTasks || force) {
                historyTasks = (await api('tasks.history', { project_id: project.id })).tasks || [];
            }
        } catch (error) {
            area.innerHTML = `<div class="empty"><div class="empty-ico">${icon('alert', 22)}</div>
                <strong>تعذر تحميل السجل</strong><p>${esc(error.message)}</p></div>`;
            return;
        }
        area.innerHTML = `
            <div class="pf-bar pf-bar-slim">
                <div class="search-box">
                    ${icon('search', 15)}
                    <input id="pfSearch" type="search" placeholder="ابحث في المنفذة، الملاحظات، ومن نفّذها..." value="${esc(filters.search)}" aria-label="بحث">
                </div>
                <button class="btn-reset" type="button" id="pfReset">${icon('refresh', 13)} تصفير</button>
                <span class="pf-count" id="pfCount"></span>
            </div>
            <div id="pfResults"></div>`;
        const search = area.querySelector('#pfSearch');
        search?.addEventListener('input', debounce(() => {
            filters.search = search.value.trim();
            paintHistory();
        }, 220));
        area.querySelector('#pfReset')?.addEventListener('click', () => {
            filters.search = '';
            if (search) search.value = '';
            paintHistory();
        });
        paintHistory();
    };

    const renderKanban = () => {
        area.innerHTML = tasks.length
            ? kanbanHtml(tasks, { showAssigneeName: true })
            : emptyState(
                'tasks',
                'لا توجد مهام في هذا المشروع',
                admin ? 'أضف أول مهمة وحدد المسؤول والموعد.' : 'لم تُسند إليك مهام في هذا المشروع بعد.',
                admin ? `<button class="btn btn-primary" type="button" data-project-add-task>${icon('plus', 15)} إضافة مهمة</button>` : '',
            );
        bindTaskActions(area);
        if (tasks.length) bindKanbanDnD(area, () => renderProject(root, project.id));
        bindAddTask(area);
    };

    const setActiveView = () => {
        viewButtons.forEach((button) => button.classList.toggle('active', button.dataset.pview === projectView));
    };

    const showView = async () => {
        setActiveView();
        if (projectView === 'kanban') renderKanban();
        else if (projectView === 'history') await renderHistory();
        else await renderTree();
    };

    viewButtons.forEach((button) => {
        button.addEventListener('click', () => {
            projectView = button.dataset.pview;
            try { localStorage.setItem('ft-project-view', projectView); } catch (error) { /* تجاهل */ }
            showView();
        });
    });

    await showView();

    root.querySelectorAll('.ph-actions [data-project-add-task]').forEach((button) => {
        button.addEventListener('click', () => openTaskForm({ defaults: { project_id: project.id } }));
    });

    const editBtn = root.querySelector('[data-project-edit]');
    if (editBtn) {
        editBtn.addEventListener('click', () => openProjectForm({ project }));
    }

    const shareBtn = root.querySelector('[data-project-share]');
    if (shareBtn) {
        shareBtn.addEventListener('click', () => {
            if (!openTasks.length) {
                toast('لا توجد مهام غير مكتملة في هذا المشروع.', 'warn');
                return;
            }
            openShareModal({
                title: 'مشاركة مهام المشروع عبر واتساب',
                task_ids: openTasks.map((task) => task.id),
            });
        });
    }

    const accessBtn = root.querySelector('[data-project-access]');
    if (accessBtn) {
        accessBtn.addEventListener('click', () => openProjectAccessModal(project));
    }

    const deleteBtn = root.querySelector('[data-project-delete]');
    if (deleteBtn) {
        deleteBtn.addEventListener('click', async () => {
            const ok = await confirmDialog({
                title: 'حذف المشروع',
                message: `سيتم حذف مشروع «${project.name}» وستبقى المهام مرتبطة بدونه. هل تريد المتابعة؟`,
                confirmText: 'حذف المشروع',
                danger: true,
            });
            if (!ok) return;
            try {
                await api('projects.delete', { id: project.id });
                toast('تم حذف المشروع.');
                navigate('projects');
            } catch (error) {
                toast(error.message, 'error');
            }
        });
    }
}
