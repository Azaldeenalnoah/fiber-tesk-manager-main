/* ==========================================================================
   فايبر تك — النوافذ المنبثقة (مهام، مشاريع، أعضاء، مشاركة واتساب)
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    avatar,
    openModal,
    toast,
    setBusy,
    confirmDialog,
    formValues,
    statusBadge,
    priorityBadge,
    dueBadge,
    STATUS_META,
    PRIORITY_META,
    RECURRENCE_META,
    emit,
    isAdmin,
    isOwner,
    canDo,
    roleMeta,
    CAP_META,
    CAP_DEFAULTS,
    canManageTask,
    fmtDate,
    timeAgo,
    activityInfo,
} from './core.js';

const PROJECT_COLORS = ['#06b6d4', '#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9'];

const TASK_TEMPLATES = [
    {
        key: 'fiber',
        label: 'تركيب خط ألياف',
        icon: 'cable',
        title: 'تركيب خط ألياف بصرية',
        description: 'تمديد وتركيب خط الألياف، فحص اللحامات، واختبار الإشارة والتأكد من جودة الاتصال.',
        priority: 'high',
        recurrence: 'none',
    },
    {
        key: 'network',
        label: 'فحص شبكة',
        icon: 'wifi',
        title: 'فحص شبكة الموقع',
        description: 'فحص السويتشات والراوترات، قياس سرعة الاتصال، ومعالجة أي انقطاع أو ضعف في التغطية.',
        priority: 'medium',
        recurrence: 'monthly',
    },
    {
        key: 'cable',
        label: 'صيانة كابل',
        icon: 'wrench',
        title: 'صيانة كابل ألياف',
        description: 'إصلاح الكابل المتضرر، إعادة اللحام، وتوثيق نتيجة الصيانة والقطع المستبدلة.',
        priority: 'urgent',
        recurrence: 'none',
    },
    {
        key: 'visit',
        label: 'زيارة عميل',
        icon: 'map-pin',
        title: 'زيارة عميل',
        description: 'زيارة موقع العميل، التحقق من جودة الخدمة، وتوثيق أي ملاحظات أو طلبات جديدة.',
        priority: 'medium',
        recurrence: 'none',
    },
    {
        key: 'survey',
        label: 'معاينة موقع',
        icon: 'building',
        title: 'معاينة موقع جديد',
        description: 'معاينة الموقع وتحديد مسار الكابلات والنقاط المطلوبة وتجهيز التقرير الفني.',
        priority: 'high',
        recurrence: 'none',
    },
];


const STATUS_ICONS = {
    pending: 'circle',
    in_progress: 'clock',
    done: 'check-circle',
};

function selectOptions(items, selected, placeholder = '') {
    const head = placeholder !== '' ? `<option value="">${esc(placeholder)}</option>` : '';
    return head + items.map((item) => {
        const value = String(item.value);
        const isSelected = String(selected ?? '') === value ? ' selected' : '';
        return `<option value="${esc(value)}"${isSelected}>${esc(item.label)}</option>`;
    }).join('');
}

/* --------------------------------------------------------------------------
   نموذج المهمة
   -------------------------------------------------------------------------- */

export async function openTaskForm(options = {}) {
    const { task = null, defaults = {} } = options;
    const editing = !!task;

    if (!canDo('tasks.manage')) {
        toast('إدارة المهام متاحة لمن يملك صلاحية إدارة المهام.', 'error');
        return;
    }

    let projects = [];
    let users = [];
    try {
        const [projectsData, usersData] = await Promise.all([
            api('projects.list'),
            api('users.list'),
        ]);
        projects = projectsData.projects || [];
        users = (usersData.users || []).filter((u) => u.is_active);
    } catch (error) {
        toast(error.message, 'error');
        return;
    }

    const projectId = task ? task.project_id : (defaults.project_id ?? '');
    const assigneeId = task ? task.assignee_id : (defaults.assignee_id ?? '');
    const priority = task ? task.priority : (defaults.priority || 'medium');
    const recurrence = task ? task.recurrence : (defaults.recurrence || 'none');
    const dueDate = task ? (task.due_date || '') : (defaults.due_date || '');
    const title = task ? task.title : (defaults.title || '');
    const description = task ? (task.description || '') : (defaults.description || '');
    const note = task ? (task.note || '') : (defaults.note || '');
    const clientName = task ? (task.client_name || '') : (defaults.client_name || '');
    const siteLocation = task ? (task.site_location || '') : (defaults.site_location || '');
    const parentId = task ? (task.parent_id || '') : (defaults.parent_id || '');
    const parentTitle = task ? (task.parent_title || '') : (defaults.parent_title || '');

    const templates = !editing ? `
        <div class="tpl-strip">
            <div class="tpl-label">${icon('sparkles', 12)} قوالب سريعة لمهام الألياف والشبكات</div>
            <div class="tpl-chips">
                ${TASK_TEMPLATES.map((tpl) => `
                    <button class="tpl-chip" type="button" data-template="${tpl.key}">
                        ${icon(tpl.icon, 13)} ${esc(tpl.label)}
                    </button>`).join('')}
            </div>
        </div>` : '';

    const body = `
        <form id="taskForm" autocomplete="off">
            ${templates}
            <div class="parent-banner" id="tfParentWrap" ${parentId ? '' : 'hidden'}>
                ${icon('tasks', 14)}
                <span>مهمة فرعية ضمن:</span>
                <strong id="tfParentTitle">${esc(parentTitle || (parentId ? '#' + parentId : ''))}</strong>
                <button class="icon-btn" type="button" data-clear-parent title="فصل المهمة عن الأم" aria-label="فصل المهمة عن الأم">${icon('x', 13)}</button>
                <input type="hidden" name="parent_id" id="tfParentId" value="${esc(String(parentId || ''))}">
            </div>
            <div class="form-grid">
                <div class="field full">
                    <label for="tfTitle">عنوان المهمة <span class="req">*</span></label>
                    <input class="input" id="tfTitle" name="title" maxlength="190" required
                        placeholder="مثال: صيانة خط الألياف في الفرع الرئيسي" value="${esc(title)}">
                </div>
                <div class="field full">
                    <label for="tfDesc">الوصف</label>
                    <textarea class="textarea" id="tfDesc" name="description" maxlength="5000"
                        placeholder="تفاصيل المهمة، الخطوات المطلوبة، أو ملاحظات مهمة...">${esc(description)}</textarea>
                </div>
                <div class="field full">
                    <label for="tfNote">${icon('clipboard', 12)} ملاحظة يدوية</label>
                    <textarea class="textarea" id="tfNote" name="note" maxlength="5000"
                        placeholder="ملاحظة داخلية تبقى مع المهمة ولا تظهر للعميل...">${esc(note)}</textarea>
                </div>
                <div class="field">
                    <label for="tfClient">${icon('briefcase', 12)} العميل / الجهة</label>
                    <input class="input" id="tfClient" name="client_name" maxlength="140"
                        placeholder="مثال: شركة النخبة للاتصالات" value="${esc(clientName)}">
                </div>
                <div class="field">
                    <label for="tfSite">${icon('map-pin', 12)} موقع العمل</label>
                    <input class="input" id="tfSite" name="site_location" maxlength="190"
                        placeholder="مثال: حي الياسمين — مبنى 12" value="${esc(siteLocation)}">
                </div>
                <div class="field">
                    <label for="tfProject">المشروع</label>
                    <select class="select" id="tfProject" name="project_id">
                        ${selectOptions(projects.map((p) => ({ value: p.id, label: p.name })), projectId, 'بدون مشروع')}
                    </select>
                </div>
                <div class="field">
                    <label for="tfAssignee">إسناد إلى</label>
                    <select class="select" id="tfAssignee" name="assignee_id">
                        ${selectOptions(users.map((u) => ({
                            value: u.id,
                            label: u.name + (u.job_title ? ' — ' + u.job_title : ''),
                        })), assigneeId, 'غير مسند')}
                    </select>
                </div>
                <div class="field">
                    <label for="tfPriority">الأولوية</label>
                    <select class="select" id="tfPriority" name="priority">
                        ${selectOptions(Object.entries(PRIORITY_META).map(([value, meta]) => ({ value, label: meta.label })), priority)}
                    </select>
                </div>
                <div class="field">
                    <label for="tfRecurrence">التكرار</label>
                    <select class="select" id="tfRecurrence" name="recurrence">
                        ${selectOptions(Object.entries(RECURRENCE_META).map(([value, meta]) => ({ value, label: meta.label })), recurrence)}
                    </select>
                </div>
                <div class="field">
                    <label for="tfDue">تاريخ الاستحقاق</label>
                    <input class="input" type="date" id="tfDue" name="due_date" value="${esc(dueDate)}">
                </div>
            </div>
        </form>`;

    const modal = openModal({
        title: editing ? 'تعديل المهمة' : 'مهمة جديدة',
        subtitle: editing ? 'حدّث تفاصيل المهمة أو إسنادها' : 'أضف مهمة وحدد المسؤول والموعد',
        body,
        size: '',
        footer: `
            <button class="btn btn-outline" type="button" data-cancel>إلغاء</button>
            <button class="btn btn-primary" type="button" data-save>
                ${icon(editing ? 'check' : 'plus', 16)}
                ${editing ? 'حفظ التعديلات' : 'إضافة المهمة'}
            </button>`,
    });

    const formEl = modal.body.querySelector('#taskForm');
    const saveBtn = modal.footer.querySelector('[data-save]');
    const cancelBtn = modal.footer.querySelector('[data-cancel]');

    const save = async () => {
        const data = formValues(formEl);
        if (!data.title || String(data.title).trim().length < 2) {
            toast('يرجى إدخال عنوان المهمة.', 'warn');
            formEl.querySelector('[name="title"]').focus();
            return;
        }
        data.title = String(data.title).trim();
        data.client_name = String(data.client_name || '').trim();
        data.site_location = String(data.site_location || '').trim();
        data.project_id = data.project_id ? Number(data.project_id) : null;
        data.assignee_id = data.assignee_id ? Number(data.assignee_id) : null;
        data.parent_id = data.parent_id ? Number(data.parent_id) : null;
        data.due_date = data.due_date || null;
        if (editing) data.id = task.id;

        setBusy(saveBtn, true, editing ? 'جارٍ الحفظ...' : 'جارٍ الإضافة...');
        try {
            await api(editing ? 'tasks.update' : 'tasks.create', data);
            modal.close();
            toast(editing ? 'تم تحديث المهمة بنجاح.' : 'تمت إضافة المهمة بنجاح.');
            emit('ft:changed');
        } catch (error) {
            setBusy(saveBtn, false);
            toast(error.message, 'error');
        }
    };

    cancelBtn.addEventListener('click', modal.close);
    saveBtn.addEventListener('click', save);
    formEl.addEventListener('submit', (event) => {
        event.preventDefault();
        save();
    });

    formEl.querySelectorAll('[data-template]').forEach((chip) => {
        chip.addEventListener('click', () => {
            const tpl = TASK_TEMPLATES.find((item) => item.key === chip.dataset.template);
            if (!tpl) return;
            formEl.querySelectorAll('[data-template]').forEach((el) => el.classList.remove('is-active'));
            chip.classList.add('is-active');
            formEl.querySelector('[name="title"]').value = tpl.title;
            formEl.querySelector('[name="description"]').value = tpl.description;
            formEl.querySelector('[name="priority"]').value = tpl.priority;
            formEl.querySelector('[name="recurrence"]').value = tpl.recurrence;
            formEl.querySelector('[name="title"]').focus();
            toast(`تم تطبيق قالب «${tpl.label}» — عدّل التفاصيل ثم احفظ.`, 'info');
        });
    });

    formEl.querySelector('[data-clear-parent]')?.addEventListener('click', () => {
        formEl.querySelector('#tfParentId').value = '';
        formEl.querySelector('#tfParentWrap').hidden = true;
        toast('ستُحفظ المهمة كمهمة رئيسية.', 'info');
    });

    requestAnimationFrame(() => formEl.querySelector('[name="title"]')?.focus());
}

/* --------------------------------------------------------------------------
   إكمال مهمة مع ملاحظة
   -------------------------------------------------------------------------- */

export function openCompleteModal(task) {
    return new Promise((resolve) => {
        let answered = false;
        const modal = openModal({
            title: 'إكمال المهمة',
            subtitle: 'أضف ملاحظة قصيرة عن نتيجة الإنجاز (اختياري)',
            size: 'narrow',
            body: `
                <div class="field">
                    <label for="completeNote">ملاحظة الإنجاز</label>
                    <textarea class="textarea" id="completeNote" maxlength="1000"
                        placeholder="مثال: تم تنفيذ الزيارة وتحديث بيانات العميل."></textarea>
                </div>
                ${task.recurrence && task.recurrence !== 'none' ? `
                    <div class="wa-note" style="margin-top:12px">
                        <strong>${icon('repeat', 13)} مهمة متكررة</strong>
                        عند الإكمال سيتم إنشاء النسخة القادمة من هذه المهمة تلقائيًا حسب جدول التكرار.
                    </div>` : ''}`,
            footer: `
                <button class="btn btn-outline" type="button" data-cancel>إلغاء</button>
                <button class="btn btn-primary" type="button" data-confirm>
                    ${icon('check', 16)} تأكيد الإكمال
                </button>`,
            onClose: () => {
                if (!answered) resolve(null);
            },
        });

        const textarea = modal.body.querySelector('#completeNote');

        modal.body.querySelector('#completeNote')?.focus();

        modal.footer.querySelector('[data-cancel]').addEventListener('click', () => {
            answered = true;
            modal.close();
            resolve(null);
        });

        modal.footer.querySelector('[data-confirm]').addEventListener('click', () => {
            answered = true;
            const note = (textarea?.value || '').trim();
            modal.close();
            resolve(note);
        });
    });
}

/* --------------------------------------------------------------------------
   تفاصيل المهمة
   -------------------------------------------------------------------------- */

export async function openTaskDetail(id) {
    let data;
    try {
        data = await api('tasks.get', { id });
    } catch (error) {
        toast(error.message, 'error');
        return;
    }

    let task = data.task;
    let comments = data.comments || [];
    let subtasks = data.subtasks || [];
    let activity = data.activity || [];
    let modal = null;

    const metaBox = (label, value, iconName) => `
        <div class="meta-box">
            <div class="ml">${icon(iconName, 11)} ${esc(label)}</div>
            <div class="mv">${value}</div>
        </div>`;

    const commentsHtml = () => {
        if (!comments.length) {
            return `<div class="empty" style="padding:20px 14px">
                <div class="empty-ico" style="width:42px;height:42px">${icon('message', 19)}</div>
                <strong>لا توجد محادثات بعد</strong>
                <p>اكتب أول تعليق أو استفسار أو اقتراح لمتابعة المهمة.</p>
            </div>`;
        }
        const kindMeta = {
            comment: { label: 'تعليق', icon: 'message' },
            inquiry: { label: 'استفسار', icon: 'send' },
            suggestion: { label: 'اقتراح', icon: 'sparkles' },
        };
        return comments.map((comment) => {
            const kind = kindMeta[comment.kind] || kindMeta.comment;
            const special = comment.kind !== 'comment';
            const target = comment.target_name
                ? `<span class="c-target">${icon('user', 10)} إلى ${esc(comment.target_name)}</span>`
                : '';
            const sugStatus = comment.kind === 'suggestion'
                ? `<span class="sug-badge ${esc(comment.status || 'pending')}">${comment.status === 'accepted' ? 'مقبول' : comment.status === 'rejected' ? 'مرفوض' : 'بانتظار القرار'}</span>`
                : '';
            const resolution = comment.kind === 'suggestion' && comment.status && comment.status !== 'pending'
                ? `<div class="sug-resolution">
                        ${icon(comment.status === 'accepted' ? 'check-circle' : 'x', 11)}
                        ${comment.status === 'accepted' ? 'قُبل' : 'رُفض'} بواسطة ${esc(comment.resolved_by_name || 'عضو')}
                        ${comment.resolved_at ? ` · ${esc(timeAgo(comment.resolved_at))}` : ''}
                   </div>`
                : '';
            const mine = Number(comment.user_id) === Number(state.user?.id);
            const canDecide = comment.kind === 'suggestion' && comment.status === 'pending'
                && (isAdmin() || Number(task.assignee_id || 0) === Number(state.user?.id)
                    || Number(task.created_by || 0) === Number(state.user?.id));
            return `
            <div class="comment ${special ? 'is-' + esc(comment.kind) : ''}">
                ${avatar({ name: comment.user_name, avatar_color: comment.user_color }, 'sm')}
                <div class="c-body">
                    <div class="c-head">
                        <strong>${esc(comment.user_name)}${mine ? ' (أنت)' : ''}</strong>
                        ${special ? `<span class="c-kind">${icon(kind.icon, 10)} ${kind.label}</span>` : ''}
                        ${target}
                        ${sugStatus}
                        <span class="c-time" title="${esc(comment.created_at)}">${esc(timeAgo(comment.created_at))}</span>
                    </div>
                    <div class="c-text">${esc(comment.body)}</div>
                    ${resolution}
                    ${canDecide ? `<div class="sug-actions">
                        <button class="btn btn-success btn-sm" type="button" data-sug-accept="${comment.id}">${icon('check', 12)} قبول الاقتراح</button>
                        <button class="btn btn-outline btn-sm" type="button" data-sug-reject="${comment.id}">${icon('x', 12)} رفض</button>
                    </div>` : ''}
                </div>
            </div>`;
        }).join('');
    };

    const subtaskHtml = (sub) => {
        const done = sub.status === 'done';
        const nested = sub.subtasks_count
            ? `<span class="count-pill" title="مهام فرعية">${sub.subtasks_done}/${sub.subtasks_count}</span>`
            : '';
        return `
            <div class="subtask-row ${done ? 'is-done' : ''}">
                <span class="st-status" title="${esc((STATUS_META[sub.status] || STATUS_META.pending).label)}">${icon(done ? 'check-circle' : (sub.status === 'in_progress' ? 'clock' : 'circle'), 13)}</span>
                <button class="st-title" type="button" data-subtask-open="${sub.id}">${esc(sub.title)}</button>
                <span class="st-meta">
                    ${nested}
                    ${sub.assignee_name ? avatar({ name: sub.assignee_name, avatar_color: sub.assignee_color }, 'sm') : ''}
                    ${sub.due_date ? dueBadge(sub) : ''}
                </span>
            </div>`;
    };

    const activityHtml = () => {
        if (!activity.length) {
            return `<div class="field-hint" style="margin:4px 0 10px">لا يوجد سجل على هذه المهمة بعد.</div>`;
        }
        return `<div class="activity-mini">${activity.map((entry) => {
            const info = activityInfo(entry);
            return `<div class="am-row">
                <span class="am-ico">${icon(info.icon, 12)}</span>
                <div class="am-body">${info.html}<small>${esc(timeAgo(entry.created_at))}</small></div>
            </div>`;
        }).join('')}</div>`;
    };

    const inquiryTargets = () => {
        const list = [];
        if (task.assignee_id) {
            list.push({ id: task.assignee_id, name: task.assignee_name || 'المسؤول' });
        }
        if (task.created_by && Number(task.created_by) !== Number(task.assignee_id)) {
            list.push({ id: task.created_by, name: task.creator_name || 'طالب المهمة' });
        }
        return list;
    };

    const bodyHtml = () => {
        const project = task.project_name
            ? `<span class="chip"><span class="dot" style="background:${esc(task.project_color || '#06b6d4')}"></span>${esc(task.project_name)}</span>`
            : '';
        const recurrence = task.recurrence && task.recurrence !== 'none'
            ? `<span class="recur-pill" style="font-size:10px">${icon('repeat', 12)} ${esc((RECURRENCE_META[task.recurrence] || {}).label || task.recurrence)}</span>`
            : '';
        const assignee = task.assignee_name
            ? `${avatar({ name: task.assignee_name, avatar_color: task.assignee_color }, 'sm')} <span>${esc(task.assignee_name)}</span>`
            : '<span class="muted">غير مسند</span>';
        const canManage = canManageTask(task);
        const parentBanner = task.parent_id
            ? `<div class="detail-parent">
                    ${icon('tasks', 13)}
                    <span>مهمة فرعية ضمن:</span>
                    <button class="link-btn" type="button" data-open-parent="${task.parent_id}">${esc(task.parent_title || '#' + task.parent_id)}</button>
               </div>`
            : '';
        const doneStrip = task.status === 'done'
            ? `<div class="done-strip">
                    ${task.completed_by_name
                        ? avatar({ name: task.completed_by_name, avatar_color: task.completed_by_color }, 'sm')
                        : `<span class="am-ico">${icon('check-circle', 14)}</span>`}
                    <div>
                        <strong>تم إنجاز هذه المهمة</strong>
                        <span>${task.completed_by_name ? `بواسطة ${esc(task.completed_by_name)}` : 'بواسطة عضو محذوف'}
                            ${task.completed_at ? ` · ${esc(fmtDate(String(task.completed_at).slice(0, 10), { year: true }))} (${esc(timeAgo(task.completed_at))})` : ''}</span>
                    </div>
               </div>`
            : '';

        return `
            ${parentBanner}
            <div class="detail-badges">
                ${statusBadge(task.status)}
                ${priorityBadge(task.priority)}
                ${dueBadge(task)}
                ${project}
                ${recurrence}
            </div>
            <div class="detail-desc ${task.description ? '' : 'empty-desc'}">${task.description
                ? esc(task.description)
                : `${icon('info', 15)} لا يوجد وصف لهذه المهمة.`}</div>
            ${(task.client_name || task.site_location) ? `
                <div class="detail-place">
                    ${task.client_name ? `<span>${icon('briefcase', 13)} ${esc(task.client_name)}</span>` : ''}
                    ${task.site_location ? `<span>${icon('map-pin', 13)} ${esc(task.site_location)}</span>` : ''}
                </div>` : ''}
            ${doneStrip}
            ${task.status === 'done' && task.completion_note ? `
                <div class="note-box">
                    <strong>${icon('check-circle', 12)} ملاحظة الإنجاز</strong>
                    ${esc(task.completion_note)}
                </div>` : ''}
            <div class="detail-meta">
                ${metaBox('المسؤول', assignee, 'user')}
                ${metaBox('تاريخ الاستحقاق', task.due_date ? esc(fmtDate(task.due_date, { year: true })) : 'بدون موعد', 'calendar')}
                ${task.client_name ? metaBox('العميل / الجهة', esc(task.client_name), 'briefcase') : ''}
                ${task.site_location ? metaBox('موقع العمل', esc(task.site_location), 'map-pin') : ''}
                ${metaBox('أنشئت في', esc(fmtDate(String(task.created_at).slice(0, 10), { year: true })), 'clock')}
                ${metaBox('آخر تحديث', esc(timeAgo(task.updated_at)), 'refresh')}
            </div>
            ${task.recurrence && task.recurrence !== 'none' ? `
                <div class="wa-note" style="margin-top:12px">
                    <strong>${icon('repeat', 13)} مهمة متكررة</strong>
                    عند إكمال هذه المهمة ينشئ النظام نسخة جديدة بالموعد التالي تلقائيًا.
                </div>` : ''}

            <div class="section-label" style="justify-content:space-between">
                <span>${icon('clipboard', 12)} ملاحظة المهمة</span>
                ${canManage ? `<button class="btn btn-ghost btn-sm" type="button" data-note-edit>${icon('edit', 12)} تعديل</button>` : ''}
            </div>
            <div class="note-display" id="noteDisplay">${task.note
                ? `<p>${esc(task.note)}</p>`
                : `<p class="muted">لا توجد ملاحظة بعد.</p>`}</div>
            ${canManage ? `<form class="note-editor" id="noteEditor" hidden autocomplete="off">
                <textarea class="textarea" name="note" maxlength="5000" placeholder="اكتب ملاحظة يدوية على المهمة...">${esc(task.note || '')}</textarea>
                <div class="row" style="gap:8px;justify-content:flex-end;margin-top:8px">
                    <button class="btn btn-outline btn-sm" type="button" data-note-cancel>إلغاء</button>
                    <button class="btn btn-primary btn-sm" type="submit">${icon('check', 13)} حفظ الملاحظة</button>
                </div>
            </form>` : ''}

            <div class="section-label" style="justify-content:space-between">
                <span>${icon('list', 12)} المهام الفرعية <span class="count-pill">${subtasks.length}</span></span>
                ${isAdmin() ? `<button class="btn btn-soft btn-sm" type="button" data-add-subtask>${icon('plus', 12)} إضافة</button>` : ''}
            </div>
            ${subtasks.length
                ? `<div class="subtask-list">${subtasks.map(subtaskHtml).join('')}</div>`
                : `<div class="field-hint" style="margin:2px 0 12px">لا توجد مهام فرعية بعد.</div>`}

            <div class="section-label">${icon('play', 12)} حالة المهمة</div>
            <div class="status-actions">
                ${['pending', 'in_progress', 'done'].map((status) => {
                    const active = task.status === status;
                    return `<button type="button" class="btn btn-sm ${active ? (status === 'done' ? 'btn-success' : 'btn-soft') : 'btn-outline'}"
                        data-status="${status}" ${canManage && !active ? '' : 'disabled'}>
                        ${icon(STATUS_ICONS[status], 13)} ${STATUS_META[status].label}
                    </button>`;
                }).join('')}
            </div>

            <div class="section-label" style="justify-content:space-between">
                <span>${icon('message', 12)} المحادثات (${comments.length})</span>
            </div>
            <div class="comments">${commentsHtml()}</div>
            <form class="comment-form composer" id="commentForm" autocomplete="off">
                <div class="composer-top">
                    <div class="segmented kind-toggle" id="commentKind">
                        <button type="button" data-kind="comment" class="active">${icon('message', 12)} تعليق</button>
                        <button type="button" data-kind="inquiry">${icon('send', 12)} استفسار</button>
                        <button type="button" data-kind="suggestion">${icon('sparkles', 12)} اقتراح</button>
                    </div>
                    <select class="select" id="inquiryTarget" hidden aria-label="من تريد سؤاله">
                        ${inquiryTargets().map((person) => `<option value="${person.id}">${esc(person.name)}</option>`).join('')}
                    </select>
                </div>
                <textarea class="textarea" name="body" maxlength="2000" required
                    placeholder="اكتب تعليقًا أو تحديثًا عن المهمة..."></textarea>
                <button class="btn btn-primary" type="submit" title="إرسال">${icon('send', 16)}</button>
            </form>

            <div class="section-label">${icon('clock', 12)} سجل المهمة (${activity.length})</div>
            ${activityHtml()}`;
    };

    const footerHtml = () => `
        <div class="foot-start">
            ${isAdmin() ? `<button class="btn btn-danger btn-sm" type="button" data-delete>
                ${icon('trash', 14)} حذف
            </button>` : ''}
            ${isAdmin() ? `<button class="btn btn-outline btn-sm" type="button" data-share>
                ${icon('whatsapp', 14)} واتساب
            </button>` : ''}
        </div>
        <button class="btn btn-outline" type="button" data-close>إغلاق</button>
        ${isAdmin() ? `<button class="btn btn-primary" type="button" data-edit>
            ${icon('edit', 15)} تعديل
        </button>` : ''}`;

    const bindBody = () => {
        modal.body.querySelectorAll('[data-status]').forEach((button) => {
            button.addEventListener('click', async () => {
                const status = button.dataset.status;
                if (!status || status === task.status) return;

                let note = null;
                if (status === 'done') {
                    note = await openCompleteModal(task);
                    if (note === null) return;
                }

                const original = button.innerHTML;
                button.disabled = true;
                button.innerHTML = `<span class="btn-spinner"></span>`;
                try {
                    await api('tasks.status', { id: task.id, status, note });
                    toast(status === 'done' ? 'تم إكمال المهمة بنجاح ✓' : 'تم تحديث حالة المهمة.');
                    emit('ft:changed');
                    await refresh();
                } catch (error) {
                    toast(error.message, 'error');
                    button.disabled = false;
                    button.innerHTML = original;
                }
            });
        });

        const noteEditor = modal.body.querySelector('#noteEditor');
        modal.body.querySelector('[data-note-edit]')?.addEventListener('click', () => {
            if (!noteEditor) return;
            noteEditor.hidden = false;
            noteEditor.querySelector('textarea')?.focus();
        });
        modal.body.querySelector('[data-note-cancel]')?.addEventListener('click', () => {
            if (noteEditor) {
                noteEditor.hidden = true;
                noteEditor.querySelector('textarea').value = task.note || '';
            }
        });
        noteEditor?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const value = (noteEditor.querySelector('textarea').value || '').trim();
            const submitBtn = noteEditor.querySelector('button[type="submit"]');
            setBusy(submitBtn, true, '');
            try {
                await api('tasks.note', { id: task.id, note: value });
                toast('تم حفظ الملاحظة.');
                await refresh();
            } catch (error) {
                toast(error.message, 'error');
            } finally {
                setBusy(submitBtn, false);
            }
        });

        modal.body.querySelector('[data-add-subtask]')?.addEventListener('click', () => {
            openTaskForm({
                defaults: {
                    parent_id: task.id,
                    parent_title: task.title,
                    project_id: task.project_id,
                    assignee_id: task.assignee_id,
                },
            });
        });

        modal.body.querySelectorAll('[data-subtask-open]').forEach((button) => {
            button.addEventListener('click', () => {
                openTaskDetail(Number(button.dataset.subtaskOpen));
            });
        });

        modal.body.querySelector('[data-open-parent]')?.addEventListener('click', () => {
            openTaskDetail(Number(modal.body.querySelector('[data-open-parent]').dataset.openParent));
        });

        let composerKind = 'comment';
        const kindButtons = modal.body.querySelectorAll('#commentKind [data-kind]');
        const targetSelect = modal.body.querySelector('#inquiryTarget');
        const composerText = modal.body.querySelector('#commentForm textarea');
        const placeholders = {
            comment: 'اكتب تعليقًا أو تحديثًا عن المهمة...',
            inquiry: 'اكتب سؤالك بوضوح لمن توجّه الاستفسار إليه...',
            suggestion: 'اقترح تحسينًا أو حلًا للمهمة...',
        };
        kindButtons.forEach((button) => {
            button.addEventListener('click', () => {
                composerKind = button.dataset.kind;
                kindButtons.forEach((el) => el.classList.toggle('active', el === button));
                if (targetSelect) targetSelect.hidden = composerKind !== 'inquiry';
                if (composerText) composerText.placeholder = placeholders[composerKind] || placeholders.comment;
            });
        });

        modal.body.querySelectorAll('[data-sug-accept], [data-sug-reject]').forEach((button) => {
            button.addEventListener('click', async () => {
                const id = Number(button.dataset.sugAccept || button.dataset.sugReject);
                const status = button.dataset.sugAccept ? 'accepted' : 'rejected';
                button.disabled = true;
                try {
                    await api('tasks.resolve_suggestion', { id, status });
                    toast(status === 'accepted' ? 'تم قبول الاقتراح.' : 'تم رفض الاقتراح.');
                    await refresh();
                } catch (error) {
                    button.disabled = false;
                    toast(error.message, 'error');
                }
            });
        });

        const commentForm = modal.body.querySelector('#commentForm');
        if (commentForm) {
            commentForm.addEventListener('submit', async (event) => {
                event.preventDefault();
                const textarea = commentForm.querySelector('[name="body"]');
                const value = (textarea.value || '').trim();
                if (!value) {
                    toast('يرجى كتابة نص.', 'warn');
                    textarea.focus();
                    return;
                }
                const payload = { id: task.id, body: value, kind: composerKind };
                if (composerKind === 'inquiry') {
                    if (!targetSelect || !targetSelect.value) {
                        toast('حدّد من تريد توجيه الاستفسار إليه.', 'warn');
                        return;
                    }
                    payload.target_user_id = Number(targetSelect.value);
                }
                const submitBtn = commentForm.querySelector('button[type="submit"]');
                setBusy(submitBtn, true, '');
                try {
                    await api('tasks.comment', payload);
                    textarea.value = '';
                    toast(composerKind === 'suggestion'
                        ? 'تم إرسال الاقتراح.'
                        : composerKind === 'inquiry' ? 'تم إرسال الاستفسار.' : 'تمت إضافة التعليق.');
                    await refresh();
                } catch (error) {
                    toast(error.message, 'error');
                } finally {
                    setBusy(submitBtn, false);
                }
            });
        }
    };

    const refresh = async () => {
        try {
            const fresh = await api('tasks.get', { id: task.id });
            task = fresh.task;
            comments = fresh.comments || [];
            subtasks = fresh.subtasks || [];
            activity = fresh.activity || [];
            modal.body.innerHTML = bodyHtml();
            bindBody();
            const heading = modal.el.querySelector('.modal-head h3');
            if (heading) heading.textContent = task.title;
            const sub = modal.el.querySelector('.modal-sub');
            if (sub) sub.textContent = task.project_name || 'بدون مشروع';
        } catch (error) {
            toast(error.message, 'error');
        }
    };

    modal = openModal({
        title: esc(task.title),
        subtitle: esc(task.project_name || 'بدون مشروع'),
        body: bodyHtml(),
        footer: footerHtml(),
        size: 'wide',
    });

    bindBody();

    const bindFooter = () => {
        modal.footer.querySelector('[data-close]').addEventListener('click', modal.close);

        sanitizeFooter();

        function sanitizeFooter() {
            const editBtn = modal.footer.querySelector('[data-edit]');
            if (editBtn) {
                editBtn.addEventListener('click', () => {
                    modal.close();
                    openTaskForm({ task });
                });
            }
            const shareBtn = modal.footer.querySelector('[data-share]');
            if (shareBtn) {
                shareBtn.addEventListener('click', () => {
                    openShareModal({
                        title: 'مشاركة المهمة عبر واتساب',
                        task_ids: [task.id],
                    });
                });
            }
            const deleteBtn = modal.footer.querySelector('[data-delete]');
            if (deleteBtn) {
                deleteBtn.addEventListener('click', async () => {
                    const ok = await confirmDialog({
                        title: 'حذف المهمة',
                        message: `سيتم حذف «${task.title}» نهائيًا مع تعليقاتها. المهام الفرعية التابعة لها ستبقى وستُفصل عنها. هل تريد المتابعة؟`,
                        confirmText: 'حذف المهمة',
                        danger: true,
                    });
                    if (!ok) return;
                    try {
                        await api('tasks.delete', { id: task.id });
                        modal.close();
                        toast('تم حذف المهمة.');
                        emit('ft:changed');
                    } catch (error) {
                        toast(error.message, 'error');
                    }
                });
            }
        }
    };

    bindFooter();
}

/* --------------------------------------------------------------------------
   من يرى المشروع؟ (إظهار لأشخاص وإخفاء عن آخرين)
   -------------------------------------------------------------------------- */

export async function openProjectAccessModal(project) {
    if (!canDo('projects.manage')) {
        toast('إدارة ظهور المشاريع متاحة لمن يملك صلاحية إدارة المشاريع.', 'error');
        return;
    }

    let users = [];
    try {
        const data = await api('users.list');
        users = (data.users || []).filter((u) => u.is_active);
    } catch (error) {
        toast(error.message, 'error');
        return;
    }

    const selected = new Set((project.members || []).map((member) => Number(member.id)));
    const roleLabel = (user) => user.job_title || roleMeta(user.role).label;

    const body = `
        <div class="access-head">
            <div class="search-box">
                ${icon('search', 15)}
                <input id="accessSearch" type="search" placeholder="ابحث بالاسم أو الصلاحية..." aria-label="بحث">
            </div>
            <button class="btn btn-outline btn-sm" type="button" data-access-all>${icon('eye', 13)} للكل</button>
            <button class="btn btn-outline btn-sm" type="button" data-access-none>${icon('eye-off', 13)} لا أحد</button>
        </div>
        <div class="access-hint">
            ${icon('shield', 13)}
            <span>المدير يرى المشروع دائمًا. بقية الفريق يرونه فقط عند تفعيل اسمهم هنا.
            إسناد مهمة لعضو يضيفه تلقائيًا، ويمكنك إخفاؤه عنه مجددًا بإزالته.</span>
        </div>
        <div class="access-list" id="accessList">
            ${users.map((user) => `
                <label class="access-row" data-search="${esc((user.name + ' ' + roleLabel(user) + ' ' + (user.email || '')).toLowerCase())}">
                    <span class="ar-user">
                        ${avatar(user, 'sm')}
                        <span>
                            <strong>${esc(user.name)}</strong>
                            <small>${esc(roleLabel(user))}</small>
                        </span>
                    </span>
                    <span class="switch">
                        <input type="checkbox" value="${user.id}" ${selected.has(Number(user.id)) ? 'checked' : ''}>
                        <i></i>
                    </span>
                </label>`).join('') || '<div class="field-hint">لا يوجد أعضاء مسجلون.</div>'}
        </div>`;

    const modal = openModal({
        title: 'من يرى المشروع؟',
        subtitle: `إظهار «${project.name}» لأشخاص وإخفاؤه عن آخرين`,
        body,
        size: 'narrow',
        footer: `
            <span class="access-count" id="accessCount"></span>
            <button class="btn btn-outline" type="button" data-cancel>إلغاء</button>
            <button class="btn btn-primary" type="button" data-save>${icon('check', 16)} حفظ الظهور</button>`,
    });

    const list = modal.body.querySelector('#accessList');
    const boxes = () => Array.from(list.querySelectorAll('input[type="checkbox"]'));
    const countEl = modal.footer.querySelector('#accessCount');
    const updateCount = () => {
        const count = boxes().filter((box) => box.checked).length;
        countEl.textContent = `${count} عضو يرى المشروع`;
    };
    updateCount();

    list.addEventListener('change', updateCount);

    modal.body.querySelector('#accessSearch')?.addEventListener('input', (event) => {
        const query = event.target.value.trim().toLowerCase();
        list.querySelectorAll('.access-row').forEach((row) => {
            row.hidden = query !== '' && !(row.dataset.search || '').includes(query);
        });
    });

    modal.body.querySelector('[data-access-all]')?.addEventListener('click', () => {
        boxes().forEach((box) => { box.checked = true; });
        updateCount();
    });
    modal.body.querySelector('[data-access-none]')?.addEventListener('click', () => {
        boxes().forEach((box) => { box.checked = false; });
        updateCount();
    });

    modal.footer.querySelector('[data-cancel]')?.addEventListener('click', modal.close);
    const saveBtn = modal.footer.querySelector('[data-save]');
    saveBtn?.addEventListener('click', async () => {
        const memberIds = boxes().filter((box) => box.checked).map((box) => Number(box.value));
        setBusy(saveBtn, true, 'جارٍ الحفظ...');
        try {
            await api('projects.access', { id: project.id, member_ids: memberIds });
            modal.close();
            toast('تم تحديث من يرى المشروع.');
            emit('ft:changed');
        } catch (error) {
            setBusy(saveBtn, false);
            toast(error.message, 'error');
        }
    });
}

/* --------------------------------------------------------------------------
   نموذج المشروع
   -------------------------------------------------------------------------- */

export async function openProjectForm(options = {}) {
    const { project = null } = options;
    const editing = !!project;

    if (!canDo('projects.manage')) {
        toast('إدارة المشاريع متاحة لمن يملك صلاحية إدارة المشاريع.', 'error');
        return;
    }

    let users = [];
    try {
        const data = await api('users.list');
        users = (data.users || []).filter((u) => u.is_active);
    } catch (error) {
        toast(error.message, 'error');
        return;
    }

    const memberIds = new Set((project?.members || []).map((member) => Number(member.id)));
    const selectedColor = (project?.color || '#06b6d4').toLowerCase();

    const memberChoices = users.map((user) => `
        <label class="choice">
            <input type="checkbox" name="member_ids[]" value="${user.id}" ${memberIds.has(Number(user.id)) ? 'checked' : ''}>
            ${avatar(user, 'sm')}
            <span>
                <strong>${esc(user.name)}</strong>
                <small>${esc(user.job_title || roleMeta(user.role).label)}</small>
            </span>
        </label>`).join('');

    const stepUserOptions = users
        .map((user) => `<option value="${user.id}">${esc(user.name)}</option>`)
        .join('');
    const stepPriorityOptions = ['medium', 'high', 'urgent', 'low']
        .map((key) => `<option value="${key}" ${key === 'medium' ? 'selected' : ''}>${esc(PRIORITY_META[key].label)}</option>`)
        .join('');

    const body = `
        <form id="projectForm" autocomplete="off">
            <div class="form-grid">
                <div class="field full">
                    <label for="pfName">اسم المشروع <span class="req">*</span></label>
                    <input class="input" id="pfName" name="name" maxlength="120" required
                        placeholder="مثال: مشروع شبكة الفرع الجديد" value="${esc(project?.name || '')}">
                </div>
                <div class="field full">
                    <label for="pfDesc">الوصف</label>
                    <textarea class="textarea" id="pfDesc" name="description" maxlength="2000"
                        placeholder="نطاق المشروع وأهدافه...">${esc(project?.description || '')}</textarea>
                </div>
                <div class="field">
                    <label for="pfStatus">حالة المشروع</label>
                    <select class="select" id="pfStatus" name="status">
                        ${selectOptions([
                            { value: 'active', label: 'نشط' },
                            { value: 'paused', label: 'متوقف مؤقتًا' },
                            { value: 'completed', label: 'مكتمل' },
                        ], project?.status || 'active')}
                    </select>
                </div>
                <div class="field">
                    <label>لون المشروع</label>
                    <input type="hidden" name="color" id="pfColor" value="${esc(selectedColor)}">
                    <div class="swatches" id="pfSwatches">
                        ${PROJECT_COLORS.map((color) => `<button type="button"
                            class="swatch ${color === selectedColor ? 'active' : ''}"
                            data-color="${color}" style="background:${color};color:${color}"
                            aria-label="لون ${color}"></button>`).join('')}
                    </div>
                </div>
                <div class="field">
                    <label for="pfStart">تاريخ البداية</label>
                    <input class="input" type="date" id="pfStart" name="start_date" value="${esc(project?.start_date || '')}">
                </div>
                <div class="field">
                    <label for="pfEnd">تاريخ النهاية</label>
                    <input class="input" type="date" id="pfEnd" name="end_date" value="${esc(project?.end_date || '')}">
                </div>
                <div class="field full steps-builder">
                    <div class="steps-head">
                        <label>${editing ? 'إضافة خطوات جديدة' : 'خطوات المشروع'}</label>
                        <button class="btn btn-soft btn-sm" type="button" id="pfAddStep">
                            ${icon('plus', 14)} إضافة خطوة
                        </button>
                    </div>
                    <div class="step-list" id="pfSteps"></div>
                    <div class="field-hint">
                        ${editing
                            ? 'كل خطوة جديدة تصبح مهمة في المشروع. الخطوات الحالية تُدار من صفحة المشروع.'
                            : 'أضف خطوات المشروع وأسند كل خطوة لعضو مختلف. تُنشأ كمهام ويُضاف المسند تلقائيًا إلى أعضاء المشروع.'}
                    </div>
                </div>
                <div class="field full">
                    <label>أعضاء المشروع</label>
                    <div class="choice-grid" style="max-height:230px;overflow:auto;padding:2px">
                        ${memberChoices || '<div class="field-hint">لا يوجد أعضاء مسجلون بعد.</div>'}
                    </div>
                    <div class="field-hint">اختر من يرى المشروع. من لا تحدده لن يظهر له المشروع ولن يستطيع فتح صفحته.</div>
                </div>
            </div>
        </form>`;


    const modal = openModal({
        title: editing ? 'تعديل المشروع' : 'مشروع جديد',
        subtitle: editing ? 'حدّث بيانات المشروع وأعضاؤه' : 'أنشئ مشروعًا وأضف خطواته وأسندها للفريق',
        body,
        size: 'wide',
        footer: `
            <button class="btn btn-outline" type="button" data-cancel>إلغاء</button>
            <button class="btn btn-primary" type="button" data-save>
                ${icon(editing ? 'check' : 'plus', 16)}
                ${editing ? 'حفظ التعديلات' : 'إنشاء المشروع'}
            </button>`,
    });

    const formEl = modal.body.querySelector('#projectForm');
    const colorInput = formEl.querySelector('#pfColor');
    const swatches = formEl.querySelector('#pfSwatches');

    swatches.querySelectorAll('[data-color]').forEach((button) => {
        button.addEventListener('click', () => {
            const color = button.dataset.color;
            colorInput.value = color;
            swatches.querySelectorAll('[data-color]').forEach((el) => {
                el.classList.toggle('active', el.dataset.color === color);
            });
        });
    });

    /* بناء خطوات المشروع ديناميكيًا */
    const stepsWrap = formEl.querySelector('#pfSteps');
    const addStepBtn = formEl.querySelector('#pfAddStep');

    const addStepRow = (step = null) => {
        const row = document.createElement('div');
        row.className = 'step-row';
        row.setAttribute('data-step-row', '');
        row.innerHTML = `
            <span class="step-index"></span>
            <div class="step-fields">
                <input class="input" type="text" data-step-title maxlength="190"
                    placeholder="عنوان الخطوة أو المهمة" value="${esc(step?.title || '')}">
                <div class="step-meta">
                    <label class="step-control">
                        <span>المسؤول</span>
                        <select class="select" data-step-assignee>
                            <option value="">غير مسند</option>
                            ${stepUserOptions}
                        </select>
                    </label>
                    <label class="step-control">
                        <span>الموعد</span>
                        <input class="input" type="date" data-step-due value="${esc(step?.due_date || '')}">
                    </label>
                    <label class="step-control">
                        <span>الأولوية</span>
                        <select class="select" data-step-priority>
                            ${stepPriorityOptions}
                        </select>
                    </label>
                </div>
            </div>
            <button class="icon-btn bordered danger step-remove" type="button" data-step-remove
                title="حذف الخطوة" aria-label="حذف الخطوة">${icon('trash', 15)}</button>`;

        stepsWrap.appendChild(row);

        const assignee = row.querySelector('[data-step-assignee]');
        if (step?.assignee_id) assignee.value = String(step.assignee_id);
        if (step?.priority) row.querySelector('[data-step-priority]').value = step.priority;

        // اختيار مسؤول للخطوة يحدّده تلقائيًا ضمن أعضاء المشروع.
        assignee.addEventListener('change', () => {
            if (!assignee.value) return;
            const memberBox = formEl.querySelector(`input[name="member_ids[]"][value="${assignee.value}"]`);
            if (memberBox) memberBox.checked = true;
        });

        row.querySelector('[data-step-remove]').addEventListener('click', () => {
            row.remove();
            renumberSteps();
        });

        renumberSteps();
        return row;
    };

    const renumberSteps = () => {
        stepsWrap.querySelectorAll('[data-step-row]').forEach((row, index) => {
            row.querySelector('.step-index').textContent = index + 1;
        });
    };

    const collectSteps = () => {
        const steps = [];
        let invalid = null;
        stepsWrap.querySelectorAll('[data-step-row]').forEach((row) => {
            const titleEl = row.querySelector('[data-step-title]');
            const title = titleEl.value.trim();
            const assignee = row.querySelector('[data-step-assignee]').value;
            const due = row.querySelector('[data-step-due]').value;
            const priority = row.querySelector('[data-step-priority]').value;

            if (!title && !assignee && !due) return; // صف فارغ يُتجاهل
            if (title.length < 2) {
                invalid = invalid || titleEl;
                return;
            }
            steps.push({
                title,
                assignee_id: assignee ? Number(assignee) : null,
                due_date: due || null,
                priority,
            });
        });
        return { steps, invalid };
    };

    addStepBtn.addEventListener('click', () => {
        const row = addStepRow();
        row.querySelector('[data-step-title]')?.focus();
    });

    if (!editing) addStepRow();

    const save = async () => {
        const data = formValues(formEl);
        if (!data.name || String(data.name).trim().length < 2) {
            toast('يرجى إدخال اسم المشروع.', 'warn');
            formEl.querySelector('[name="name"]').focus();
            return;
        }
        const stepResult = collectSteps();
        if (stepResult.invalid) {
            toast('يرجى إدخال عنوان لكل خطوة، أو اترك صف الخطوة فارغًا.', 'warn');
            stepResult.invalid.focus();
            return;
        }
        data.name = String(data.name).trim();
        data.start_date = data.start_date || null;
        data.end_date = data.end_date || null;
        data.member_ids = Array.isArray(data.member_ids) ? data.member_ids.map(Number) : [];
        data.steps = stepResult.steps;
        if (editing) data.id = project.id;


        const saveBtn = modal.footer.querySelector('[data-save]');
        setBusy(saveBtn, true);
        try {
            const result = await api(editing ? 'projects.update' : 'projects.create', data);
            const added = Number(result?.steps || 0);
            modal.close();
            toast(editing
                ? (added ? 'تم تحديث المشروع وإضافة الخطوات الجديدة.' : 'تم تحديث المشروع.')
                : (added ? 'تم إنشاء المشروع وإضافة خطواته.' : 'تم إنشاء المشروع بنجاح.'));
            emit('ft:changed');
        } catch (error) {
            setBusy(saveBtn, false);
            toast(error.message, 'error');
        }
    };

    modal.footer.querySelector('[data-cancel]').addEventListener('click', modal.close);
    modal.footer.querySelector('[data-save]').addEventListener('click', save);
    formEl.addEventListener('submit', (event) => {
        event.preventDefault();
        save();
    });
    requestAnimationFrame(() => formEl.querySelector('[name="name"]')?.focus());
}

/* --------------------------------------------------------------------------
   نموذج عضو الفريق
   -------------------------------------------------------------------------- */

export async function openMemberForm(options = {}) {
    const { user = null } = options;
    const editing = !!user;

    if (!canDo('users.manage')) {
        toast('إدارة الأعضاء متاحة لمن يملك صلاحية إدارة الأعضاء.', 'error');
        return;
    }

    const isActive = editing ? Number(user.is_active) === 1 : true;
    const canAssignElevated = isOwner();
    const roleItems = [
        { value: 'employee', label: 'عضو فريق' },
        { value: 'admin', label: 'مدير النظام' },
        { value: 'owner', label: 'المالك' },
    ].filter((item) => canAssignElevated
        || item.value === 'employee'
        || (editing && user.role === item.value));

    const body = `
        <form id="memberForm" autocomplete="off">
            <div class="form-grid">
                <div class="field full">
                    <label for="mfName">الاسم الكامل <span class="req">*</span></label>
                    <input class="input" id="mfName" name="name" maxlength="100" required
                        placeholder="مثال: محمد الأحمد" value="${esc(user?.name || '')}">
                </div>
                <div class="field">
                    <label for="mfEmail">البريد الإلكتروني <span class="req">*</span></label>
                    <input class="input" id="mfEmail" name="email" type="email" maxlength="190" required
                        placeholder="name@company.com" value="${esc(user?.email || '')}" dir="ltr">
                </div>
                <div class="field">
                    <label for="mfPhone">رقم واتساب</label>
                    <input class="input" id="mfPhone" name="phone" maxlength="30"
                        placeholder="05xxxxxxxx" value="${esc(user?.phone || '')}" dir="ltr">
                    <div class="field-hint">يُستخدم في روابط واتساب. يمكن إدخال الرقم المحلي أو الدولي.</div>
                </div>
                <div class="field">
                    <label for="mfJob">المسمى الوظيفي</label>
                    <input class="input" id="mfJob" name="job_title" maxlength="100"
                        placeholder="مثال: فني ألياف بصرية" value="${esc(user?.job_title || '')}">
                </div>
                <div class="field">
                    <label for="mfRole">الدور</label>
                    <select class="select" id="mfRole" name="role">
                        ${selectOptions(roleItems, user?.role || 'employee')}
                    </select>
                    <div class="field-hint">${canAssignElevated
                        ? 'المسؤول أعلى صلاحية، ثم مدير النظام، ثم الأعضاء.'
                        : 'تعديل الأدوار الإدارية متاح للمسؤول فقط.'}</div>
                </div>
                ${isOwner() ? `
                <div class="field full" id="mfPermsField">
                    <label>الصلاحيات الدقيقة</label>
                    <div class="perm-grid">
                        ${Object.entries(CAP_META).map(([key, meta]) => `
                            <label class="perm-toggle">
                                <input type="checkbox" data-cap="${key}"
                                    ${new Set(user?.permissions || CAP_DEFAULTS[user?.role || 'employee']).has(key) ? 'checked' : ''}>
                                <span>
                                    <strong>${icon(meta.icon, 11)} ${meta.label}</strong>
                                    <small>${meta.desc}</small>
                                </span>
                            </label>`).join('')}
                    </div>
                    <div class="field-hint">تُمنح فوق صلاحيات الدور أو تُسحب منها. «المسؤول» يملك كل الصلاحيات دائمًا ولا يمكن تقييده.</div>
                </div>` : ''}
                <div class="field full">
                    <label for="mfPassword">${editing ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور <span class="req">*</span>'}</label>
                    <input class="input" id="mfPassword" name="password" type="password" minlength="6"
                        placeholder="${editing ? 'اتركها فارغة للإبقاء على كلمة المرور الحالية' : '6 أحرف على الأقل'}"
                        ${editing ? '' : 'required'} autocomplete="new-password">
                </div>
                ${editing ? `
                <div class="field full">
                    <div class="switch-row" style="padding:4px 0">
                        <div class="switch-copy">
                            <strong>الحساب نشط</strong>
                            <span>عند الإيقاف لن يستطيع العضو تسجيل الدخول.</span>
                        </div>
                        <button type="button" class="switch ${isActive ? 'on' : ''}" data-switch aria-pressed="${isActive}"></button>
                    </div>
                </div>` : ''}
            </div>
        </form>`;

    const modal = openModal({
        title: editing ? 'تعديل بيانات العضو' : 'إضافة عضو جديد',
        subtitle: editing ? 'حدّث الملف الشخصي والصلاحيات' : 'أنشئ حسابًا لعضو من فريقك',
        body,
        footer: `
            <button class="btn btn-outline" type="button" data-cancel>إلغاء</button>
            <button class="btn btn-primary" type="button" data-save>
                ${icon(editing ? 'check' : 'user-plus', 16)}
                ${editing ? 'حفظ التعديلات' : 'إضافة العضو'}
            </button>`,
    });

    const formEl = modal.body.querySelector('#memberForm');
    const switchBtn = formEl.querySelector('[data-switch]');

    const roleSelect = formEl.querySelector('#mfRole');
    const permsField = formEl.querySelector('#mfPermsField');
    if (permsField && roleSelect?.value === 'owner') {
        permsField.style.display = 'none';
    }
    roleSelect?.addEventListener('change', () => {
        if (!permsField) return;
        const role = roleSelect.value;
        permsField.style.display = role === 'owner' ? 'none' : '';
        const caps = CAP_DEFAULTS[role] || [];
        formEl.querySelectorAll('[data-cap]').forEach((box) => {
            box.checked = caps.includes(box.dataset.cap);
        });
    });

    if (switchBtn) {
        switchBtn.addEventListener('click', () => {
            const on = !switchBtn.classList.contains('on');
            switchBtn.classList.toggle('on', on);
            switchBtn.setAttribute('aria-pressed', String(on));
        });
    }

    const save = async () => {
        const data = formValues(formEl);
        if (!data.name || String(data.name).trim().length < 2) {
            toast('يرجى إدخال اسم العضو.', 'warn');
            formEl.querySelector('[name="name"]').focus();
            return;
        }
        if (!data.email) {
            toast('يرجى إدخال البريد الإلكتروني.', 'warn');
            return;
        }
        if (!editing && (!data.password || data.password.length < 6)) {
            toast('كلمة المرور يجب أن تكون 6 أحرف على الأقل.', 'warn');
            return;
        }
        if (editing && data.password && data.password.length < 6) {
            toast('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.', 'warn');
            return;
        }
        data.is_active = switchBtn ? switchBtn.classList.contains('on') : true;
        if (!data.password) delete data.password;
        if (isOwner()) {
            const role = data.role || 'employee';
            if (role !== 'owner') {
                const defaults = CAP_DEFAULTS[role] || [];
                const checked = Array.from(formEl.querySelectorAll('[data-cap]'))
                    .filter((box) => box.checked)
                    .map((box) => box.dataset.cap);
                data.permissions = {
                    grant: checked.filter((cap) => !defaults.includes(cap)),
                    revoke: defaults.filter((cap) => !checked.includes(cap)),
                };
            }
        }
        if (editing) data.id = user.id;

        const saveBtn = modal.footer.querySelector('[data-save]');
        setBusy(saveBtn, true, 'جارٍ الحفظ...');
        try {
            await api(editing ? 'users.update' : 'users.create', data);
            modal.close();
            toast(editing ? 'تم تحديث بيانات العضو.' : 'تمت إضافة العضو بنجاح.');
            emit('ft:changed');
        } catch (error) {
            setBusy(saveBtn, false);
            toast(error.message, 'error');
        }
    };

    modal.footer.querySelector('[data-cancel]').addEventListener('click', modal.close);
    modal.footer.querySelector('[data-save]').addEventListener('click', save);
    formEl.addEventListener('submit', (event) => {
        event.preventDefault();
        save();
    });
    requestAnimationFrame(() => formEl.querySelector('[name="name"]')?.focus());
}

/* --------------------------------------------------------------------------
   مشاركة عبر واتساب
   -------------------------------------------------------------------------- */

export async function openShareModal(options = {}) {
    const {
        title = 'مشاركة المهام عبر واتساب',
        user_ids = [],
        task_ids = [],
    } = options;

    let data;
    try {
        data = await api('whatsapp.prepare', {
            user_ids: Array.isArray(user_ids) ? user_ids : [],
            task_ids: Array.isArray(task_ids) ? task_ids : [],
        });
    } catch (error) {
        toast(error.message, 'error');
        return;
    }

    const targets = data.targets || [];
    const cloud = data.wa_mode === 'cloud' && data.wa_configured;

    const targetsHtml = targets.length
        ? targets.map((target) => {
            const taskLabel = target.task_count === 1 ? 'مهمة واحدة' : `${target.task_count} مهام`;
            return `
                <div class="share-target" style="flex-wrap:wrap">
                    ${avatar(target.user, 'md')}
                    <div class="st-meta">
                        <strong>${esc(target.user.name)}</strong>
                        <span>${esc(taskLabel)}${target.phone ? ' · ' + esc(target.phone) : ''}</span>
                    </div>
                    <div class="st-actions">
                        ${target.has_phone
                            ? `<a class="btn btn-wa btn-sm" href="${esc(target.url)}" target="_blank" rel="noopener">
                                ${icon('whatsapp', 14)} فتح
                            </a>`
                            : `<span class="badge badge-urgent">بدون رقم</span>`}
                        <button class="icon-btn bordered" type="button" data-preview title="معاينة الرسالة">
                            ${icon('eye', 15)}
                        </button>
                        <button class="icon-btn bordered" type="button" data-copy title="نسخ الرسالة">
                            ${icon('copy', 14)}
                        </button>
                    </div>
                    <div class="share-preview hidden" style="flex-basis:100%">${esc(target.message)}</div>
                </div>`;
        }).join('')
        : `<div class="empty" style="padding:26px 16px">
                <div class="empty-ico">${icon('whatsapp', 24)}</div>
                <strong>لا توجد مهام لإرسالها</strong>
                <p>تأكد من وجود مهام غير مكتملة مسندة للأعضاء.</p>
            </div>`;

    const body = `
        <div class="share-info">
            ${icon('whatsapp', 18)}
            <div>
                ${cloud
                    ? 'الإرسال المباشر مفعّل عبر WhatsApp Cloud API. يمكنك فتح الروابط يدويًا أو الإرسال دفعة واحدة من هنا.'
                    : 'وضع الروابط المجاني: اضغط «فتح» لبدء محادثة واتساب مع الرسالة جاهزة، أو انسخ الرسالة وأرسلها يدويًا. لتفعيل الإرسال المباشر اضبط إعدادات واتساب.'}
            </div>
        </div>
        ${targets.length ? `<div class="share-list">${targetsHtml}</div>` : targetsHtml}`;

    const modal = openModal({
        title,
        subtitle: targets.length ? `${targets.length} مستلمًا جاهزًا للإرسال` : 'لا يوجد مستلمون',
        body,
        size: 'wide',
        footer: `
            <div class="foot-start">
                ${cloud && targets.length ? `<button class="btn btn-wa" type="button" data-send>
                    ${icon('send', 16)} إرسال مباشر للجميع
                </button>` : ''}
            </div>
            <button class="btn btn-outline" type="button" data-close>إغلاق</button>`,
    });

    modal.footer.querySelector('[data-close]').addEventListener('click', modal.close);

    modal.body.querySelectorAll('.share-target').forEach((row, index) => {
        const target = targets[index];
        if (!target) return;
        const preview = row.querySelector('.share-preview');
        const previewBtn = row.querySelector('[data-preview]');
        const copyBtn = row.querySelector('[data-copy]');

        previewBtn?.addEventListener('click', () => {
            preview.classList.toggle('hidden');
        });

        copyBtn?.addEventListener('click', async () => {
            try {
                await copyToClipboard(target.message);
                toast('تم نسخ رسالة واتساب.');
            } catch (error) {
                toast('تعذر النسخ، يمكنك تحديد النص يدويًا.', 'error');
            }
        });
    });

    const sendBtn = modal.footer.querySelector('[data-send]');
    if (sendBtn) {
        sendBtn.addEventListener('click', async () => {
            setBusy(sendBtn, true, 'جارٍ الإرسال...');
            try {
                const result = await api('whatsapp.send', {
                    user_ids: Array.isArray(user_ids) ? user_ids : [],
                    task_ids: Array.isArray(task_ids) ? task_ids : [],
                });
                const results = result.results || [];
                const list = results.map((item) => `
                    <div class="wa-result ${item.ok ? 'ok' : 'fail'}">
                        ${icon(item.ok ? 'check-circle' : 'alert', 14)}
                        <strong>${esc(item.user?.name || 'عضو')}</strong>
                        <span>${esc(item.ok ? 'تم الإرسال' : (item.error || 'فشل الإرسال'))}</span>
                    </div>`).join('');
                modal.body.insertAdjacentHTML('beforeend', `
                    <div class="section-label">${icon('send', 12)} نتيجة الإرسال</div>
                    <div class="wa-results">${list || '<div class="muted">لا توجد نتائج.</div>'}</div>`);
                toast(`تم إرسال ${result.sent} وفشل ${result.failed}.`, result.failed ? 'warn' : 'success');
                modal.body.scrollTop = modal.body.scrollHeight;
            } catch (error) {
                toast(error.message, 'error');
            } finally {
                setBusy(sendBtn, false);
            }
        });
    }
}

/* نسخ نص مع بديل للمتصفحات القديمة */
async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch (error) {
            /* قد يرفض المتصفح الوصول إلى الحافظة، نستخدم البديل اليدوي */
        }
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    let copied = false;
    try {
        copied = document.execCommand('copy');
    } finally {
        area.remove();
    }
    if (!copied) throw new Error('copy failed');
}

