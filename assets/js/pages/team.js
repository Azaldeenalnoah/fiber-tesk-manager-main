/* ==========================================================================
   فايبر تك — صفحة الفريق
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    avatar,
    progressBar,
    emptyState,
    toast,
    confirmDialog,
    emit,
    isAdmin,
    isOwner,
    canDo,
    roleMeta,
    roleBadge,
    CAP_DEFAULTS,
} from '../core.js';
import { openMemberForm, openTaskForm, openShareModal } from '../modals.js';

function summaryCard({ value, label, iconName, tone = '' }) {
    return `
        <article class="stat-card ${tone}">
            <div class="stat-top">
                <div>
                    <div class="value">${Number(value) || 0}</div>
                    <div class="label">${esc(label)}</div>
                </div>
                <div class="stat-icon">${icon(iconName, 19)}</div>
            </div>
        </article>`;
}

function memberCard(user) {
    const stats = user.stats || { total: 0, done: 0, pending: 0, in_progress: 0, overdue: 0, percent: 0 };
    const isMe = Number(user.id) === Number(state.user?.id);
    const meta = roleMeta(user.role);
    const inactive = Number(user.is_active) !== 1;
    const open = Math.max(0, (stats.total || 0) - (stats.done || 0));
    const defaults = [...(CAP_DEFAULTS[user.role] || [])].sort().join(',');
    const effective = [...(user.permissions || [])].sort().join(',');
    const customPerms = defaults !== effective;

    return `
        <article class="member-card ${inactive ? 'inactive' : ''} role-${esc(user.role)}" data-member-id="${user.id}">
            <div class="member-top">
                ${avatar(user, 'lg')}
                <div class="mm">
                    <div class="name">
                        ${esc(user.name)}
                        ${roleBadge(user.role)}
                        ${customPerms ? '<span class="badge badge-brand" title="صلاحيات مخصصة فوق الدور">صلاحيات مخصصة</span>' : ''}
                        ${isMe ? '<span class="badge badge-brand">أنت</span>' : ''}
                        ${inactive ? '<span class="badge badge-urgent">موقوف</span>' : ''}
                    </div>
                    <div class="title">${esc(user.job_title || meta.label)}</div>
                </div>
            </div>

            <div class="member-contact">
                ${user.email ? `<span>${icon('mail', 11)} ${esc(user.email)}</span>` : ''}
                ${user.phone ? `<span>${icon('phone', 11)} ${esc(user.phone)}</span>` : ''}
                ${!user.email && !user.phone ? '<span style="color:var(--muted)">لا توجد بيانات تواصل</span>' : ''}
            </div>

            <div class="member-stats">
                <div class="mstat"><b>${stats.total || 0}</b><span>المهام</span></div>
                <div class="mstat"><b>${stats.done || 0}</b><span>مكتملة</span></div>
                <div class="mstat"><b>${stats.overdue || 0}</b><span>متأخرة</span></div>
            </div>

            <div class="mp">
                ${progressBar(stats.percent || 0)}
                <b>${stats.percent || 0}%</b>
            </div>

            <div class="member-foot">
                <button class="icon-btn bordered wa" type="button" data-member-share
                    title="إرسال مهام العضو عبر واتساب" aria-label="واتساب">${icon('whatsapp', 15)}</button>
                <button class="icon-btn bordered" type="button" data-member-task
                    title="إسناد مهمة جديدة" aria-label="إسناد مهمة">${icon('plus', 15)}</button>
                <span class="spacer"></span>
                <button class="icon-btn bordered" type="button" data-member-edit
                    title="تعديل بيانات العضو" aria-label="تعديل">${icon('edit', 14)}</button>
                ${isMe || !(isOwner() || user.role === 'employee') ? '' : `<button class="icon-btn bordered danger" type="button" data-member-delete
                    title="حذف العضو" aria-label="حذف">${icon('trash', 14)}</button>`}
            </div>
        </article>`;
}

export async function renderTeam(root) {
    if (!canDo('users.manage')) {
        root.innerHTML = `<div class="error-page">
            <div class="code">403</div>
            <h2>لا تملك صلاحية الوصول</h2>
            <p>إدارة الفريق متاحة لمن يملك صلاحية إدارة الأعضاء.</p>
            <button class="btn btn-primary mt-2" type="button" data-go="dashboard">${icon('arrow-right', 15)} العودة للوحة التحكم</button>
        </div>`;
        return;
    }

    root.innerHTML = `
        <div class="stats-grid">
            ${[...Array(4)].map(() => '<div class="skeleton sk-card" style="height:104px"></div>').join('')}
        </div>
        <div class="team-grid mt-2">
            ${[...Array(6)].map(() => '<div class="skeleton sk-card" style="height:250px"></div>').join('')}
        </div>`;

    let data;
    try {
        data = await api('users.list');
    } catch (error) {
        root.innerHTML = `<div class="error-page">
            <div class="code">!</div>
            <h2>تعذر تحميل الفريق</h2>
            <p>${esc(error.message)}</p>
            <button class="btn btn-primary mt-2" type="button" data-go="dashboard">${icon('arrow-right', 15)} العودة</button>
        </div>`;
        return;
    }

    const users = data.users || [];
    const active = users.filter((user) => Number(user.is_active) === 1).length;
    const owners = users.filter((user) => user.role === 'owner');
    const admins = users.filter((user) => user.role === 'admin');
    const employees = users.filter((user) => user.role !== 'owner' && user.role !== 'admin');
    const management = owners.length + admins.length;
    const totalTasks = users.reduce((sum, user) => sum + Number(user.stats?.total || 0), 0);
    const overdue = users.reduce((sum, user) => sum + Number(user.stats?.overdue || 0), 0);
    const inactive = users.length - active;
    const groups = [
        { key: 'owner', title: 'المالك', desc: 'أعلى صلاحية في النظام — يدير الإدارة والظهور والأعضاء.', iconName: 'shield', list: owners },
        { key: 'admin', title: 'مديرو النظام', desc: 'صلاحية إدارية كاملة تحت المالك.', iconName: 'shield', list: admins },
        { key: 'employee', title: 'الأعضاء', desc: 'يستلمون المهام ويرون مشاريعهم المسندة إليهم فقط.', iconName: 'users', list: employees },
    ].filter((group) => group.list.length);

    root.innerHTML = `
        <div class="page-head">
            <div>
                <div class="eyebrow">${icon('users', 12)} إدارة الفريق</div>
                <h1>الفريق</h1>
                <p>${users.length ? `${users.length} عضوًا في 3 مجموعات واضحة: المالك، مديرو النظام، الأعضاء.` : 'ابدأ بإضافة أعضاء فريقك لتوزيع المهام.'}</p>
            </div>
            <div class="head-actions">
                <button class="btn btn-primary" type="button" data-add-member>
                    ${icon('user-plus', 16)}<span>إضافة عضو</span>
                </button>
            </div>
        </div>

        <div class="stats-grid">
            ${summaryCard({ value: users.length, label: 'إجمالي الأعضاء', iconName: 'users' })}
            ${summaryCard({ value: active, label: 'حسابات نشطة', iconName: 'check-circle', tone: 'is-success' })}
            ${summaryCard({ value: management, label: 'الإدارة (مالك + مديرو النظام)', iconName: 'shield' })}
            ${summaryCard({
                value: overdue,
                label: 'مهام متأخرة',
                iconName: 'alert',
                tone: overdue ? 'is-danger' : 'is-success',
            })}
        </div>

        ${users.length
            ? `<div class="sub-toolbar">
                    <h2>${icon('users', 16)} مجموعات الصلاحيات <span class="count-pill">${groups.length}</span></h2>
                    ${totalTasks ? `<span class="muted" style="font-size:11px">${totalTasks} مهمة موزعة${inactive ? ` · ${inactive} حساب موقوف` : ''}</span>` : ''}
                </div>
                ${groups.map((group) => `
                    <section class="team-group">
                        <div class="team-group-head">
                            <h3>${icon(group.iconName, 15)} ${group.title} <span class="count-pill">${group.list.length}</span></h3>
                            <p>${group.desc}</p>
                        </div>
                        <div class="team-grid">${group.list.map((user) => memberCard(user)).join('')}</div>
                    </section>`).join('')}`
            : emptyState(
                'users',
                'لا يوجد أعضاء بعد',
                'أضف أول عضو في الفريق ليتمكن من تسجيل الدخول واستلام المهام.',
                `<button class="btn btn-primary" type="button" data-add-member>${icon('user-plus', 15)} إضافة عضو</button>`,
            )}`;

    root.querySelectorAll('[data-add-member]').forEach((button) => {
        button.addEventListener('click', () => openMemberForm());
    });

    const findUser = (element) => {
        const card = element.closest('[data-member-id]');
        return users.find((user) => Number(user.id) === Number(card?.dataset.memberId));
    };

    root.querySelectorAll('[data-member-share]').forEach((button) => {
        button.addEventListener('click', () => {
            const user = findUser(button);
            if (!user) return;
            const openTasks = Math.max(0, Number(user.stats?.total || 0) - Number(user.stats?.done || 0));
            if (!openTasks) {
                toast('لا توجد مهام مفتوحة لهذا العضو.', 'warn');
                return;
            }
            openShareModal({
                title: `مهام ${user.name} عبر واتساب`,
                user_ids: [user.id],
            });
        });
    });

    root.querySelectorAll('[data-member-task]').forEach((button) => {
        button.addEventListener('click', () => {
            const user = findUser(button);
            if (!user) return;
            openTaskForm({ defaults: { assignee_id: user.id } });
        });
    });

    root.querySelectorAll('[data-member-edit]').forEach((button) => {
        button.addEventListener('click', () => {
            const user = findUser(button);
            if (user) openMemberForm({ user });
        });
    });

    root.querySelectorAll('[data-member-delete]').forEach((button) => {
        button.addEventListener('click', async () => {
            const user = findUser(button);
            if (!user) return;
            const ok = await confirmDialog({
                title: 'حذف العضو',
                message: `سيتم حذف حساب «${user.name}» نهائيًا. ستبقى المهام المسندة إليه دون مسؤول. هل تريد المتابعة؟`,
                confirmText: 'حذف الحساب',
                danger: true,
            });
            if (!ok) return;
            button.disabled = true;
            try {
                await api('users.delete', { id: user.id });
                toast('تم حذف العضو.');
                emit('ft:changed');
            } catch (error) {
                button.disabled = false;
                toast(error.message, 'error');
            }
        });
    });
}
