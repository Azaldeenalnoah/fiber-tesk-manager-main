/* ==========================================================================
   فايبر تك — لوحة التحكم
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    avatar,
    ring,
    progressBar,
    emptyState,
    dueBadge,
    greeting,
    fullToday,
    todayStr,
    timeAgo,
    activityInfo,
    isAdmin,
} from '../core.js';
import { bindTaskActions } from '../taskviews.js';
import { openShareModal } from '../modals.js';
import { projectCardHtml } from './projects.js';

function statCard({ value, label, iconName, tone = '', foot, footIcon = 'info' }) {
    return `
        <article class="stat-card ${tone}">
            <div class="stat-top">
                <div>
                    <div class="value">${Number(value) || 0}</div>
                    <div class="label">${esc(label)}</div>
                </div>
                <div class="stat-icon">${icon(iconName, 19)}</div>
            </div>
            <div class="foot">${icon(footIcon, 11)} ${foot}</div>
        </article>`;
}

function miniTasks(tasks, emptyTitle, emptyText) {
    if (!tasks || !tasks.length) {
        return emptyState('check-circle', emptyTitle, emptyText);
    }
    return `<div class="mini-list">${tasks.map((task) => {
        const done = task.status === 'done';
        return `
            <div class="mini-task ${done ? 'is-done' : ''}" data-task-id="${task.id}">
                <button class="mini-check" type="button" data-task-toggle data-status="${task.status}"
                    style="${done ? 'border-color:var(--success);background:var(--success);color:#fff' : ''}"
                    title="${done ? 'إعادة إلى قيد الانتظار' : 'إكمال المهمة'}">
                    ${icon('check', 11)}
                </button>
                <div class="mt-body" data-task-open style="cursor:pointer">
                    <div class="mt-title">${esc(task.title)}</div>
                    <div class="mt-meta">
                        ${task.project_name ? `<span>${esc(task.project_name)}</span>` : ''}
                        ${task.assignee_name ? `<span>${esc(task.assignee_name)}</span>` : ''}
                        ${dueBadge(task)}
                    </div>
                </div>
            </div>`;
    }).join('')}</div>`;
}

function weeklyChart(week) {
    const max = Math.max(1, ...week.map((day) => Number(day.count) || 0));
    return `<div class="chart">${week.map((day) => {
        const count = Number(day.count) || 0;
        const pct = count > 0 ? Math.max(7, Math.round((count / max) * 100)) : 2;
        const isToday = day.date === todayStr();
        return `
            <div class="col ${isToday ? 'is-today' : ''}" title="${esc(day.label)}: ${count} مهمة">
                <div class="bar-wrap">
                    <div class="bar-fill" style="height:${pct}%">
                        ${count > 0 ? `<span class="bar-value">${count}</span>` : ''}
                    </div>
                </div>
                <span class="bar-label">${esc(day.label)}</span>
            </div>`;
    }).join('')}</div>`;
}

function teamRows(team) {
    if (!team || !team.length) {
        return emptyState('users', 'لا يوجد أعضاء بعد', 'أضف أعضاء الفريق لتظهر إحصائياتهم هنا.');
    }
    return team.map((member) => `
        <div class="team-row">
            ${avatar({ name: member.name, avatar_color: member.avatar_color }, 'sm')}
            <div class="tr-meta">
                <strong>${esc(member.name)}</strong>
                <span>${esc(member.job_title || 'عضو فريق')} · ${member.done} من ${member.total}</span>
            </div>
            <div class="tr-bar">
                <div class="bar"><span style="width:${member.percent}%"></span></div>
                <b>${member.percent}%</b>
            </div>
        </div>`).join('');
}

function activityList(activity) {
    if (!activity || !activity.length) {
        return emptyState('info', 'لا توجد نشاطات بعد', 'ستظهر هنا آخر التحديثات على المهام والمشاريع.');
    }
    return `<div class="activity">${activity.map((item) => {
        const info = activityInfo(item);
        return `
            <div class="act">
                <div class="act-ico ${info.tone}">${icon(info.icon, 15)}</div>
                <div class="act-body">
                    ${info.html}
                    <span class="act-time">${esc(timeAgo(item.created_at))}</span>
                </div>
            </div>`;
    }).join('')}</div>`;
}

export async function renderDashboard(root) {
    root.innerHTML = `
        <div class="stats-grid">
            ${[...Array(4)].map(() => '<div class="skeleton sk-card" style="height:118px"></div>').join('')}
        </div>`;

    let data;
    try {
        data = await api('dashboard');
    } catch (error) {
        root.innerHTML = `<div class="error-page">
            <div class="code">!</div>
            <h2>تعذر تحميل لوحة التحكم</h2>
            <p>${esc(error.message)}</p>
            <button class="btn btn-primary mt-2" type="button" data-go="dashboard">${icon('refresh', 15)} إعادة المحاولة</button>
        </div>`;
        return;
    }

    const stats = data.stats || {};
    const admin = isAdmin();
    const firstName = String(state.user?.name || '').split(' ')[0] || 'بك';
    const projects = (data.projects || []).slice(0, 3);
    const focusTask = (data.overdue && data.overdue[0])
        || (data.today && data.today[0])
        || (data.upcoming && data.upcoming[0])
        || null;
    const focusOverdue = !!(focusTask && (data.overdue || []).some((task) => Number(task.id) === Number(focusTask.id)));
    const percent = stats.percent || 0;
    const focusMeta = focusTask
        ? [
            focusTask.client_name ? `${icon('briefcase', 10)} ${esc(focusTask.client_name)}` : '',
            focusTask.site_location ? `${icon('map-pin', 10)} ${esc(focusTask.site_location)}` : '',
            focusTask.assignee_name ? `${icon('user', 10)} ${esc(focusTask.assignee_name)}` : '',
        ].filter(Boolean).join(' <span class="hf-sep" style="opacity:.4">·</span> ')
        : '';

    const statCards = [
        statCard({
            value: stats.total,
            label: 'إجمالي المهام',
            iconName: 'tasks',
            foot: admin && data.unassigned ? `${data.unassigned} مهمة غير مسندة` : `${stats.pending || 0} قيد الانتظار`,
            footIcon: 'info',
        }),
        statCard({
            value: stats.done,
            label: 'المهام المكتملة',
            iconName: 'check-circle',
            tone: 'is-success',
            foot: `${stats.percent || 0}% من إجمالي المهام`,
            footIcon: 'trending-up',
        }),
        statCard({
            value: stats.in_progress,
            label: 'جاري التنفيذ',
            iconName: 'clock',
            tone: 'is-warn',
            foot: `${stats.pending || 0} لم تبدأ بعد`,
            footIcon: 'play',
        }),
        statCard({
            value: stats.overdue,
            label: 'مهام متأخرة',
            iconName: 'alert',
            tone: 'is-danger',
            foot: stats.overdue ? 'تحتاج متابعة عاجلة' : 'لا توجد مهام متأخرة',
            footIcon: stats.overdue ? 'alert' : 'check',
        }),
    ].join('');

    root.innerHTML = `
        <section class="dash-hero">
            <div class="hero-main">
                <span class="hero-pill">${icon('sparkles', 12)} نبض العمل اليوم</span>
                <h1>${greeting()}، <span class="grad">${esc(firstName)}</span></h1>
                <span class="hero-date">${icon('calendar', 13)} ${fullToday()}</span>
                <p class="hero-lead">
                    ${admin
                        ? `لديك ${stats.pending || 0} مهمة قيد الانتظار و${stats.in_progress || 0} قيد التنفيذ، ونسبة إنجاز الفريق ${percent}%. إليك ما يحتاج انتباهك الآن.`
                        : `لديك ${stats.pending || 0} مهمة لم تبدأ و${stats.in_progress || 0} قيد التنفيذ. أنجز أولى المهام لترفع نسبة إنجازك من ${percent}%.`}
                </p>
                <div class="hero-actions">
                    ${admin
                        ? `<button class="btn btn-primary btn-sm" type="button" data-new-task>${icon('plus', 15)} مهمة جديدة</button>`
                        : `<button class="btn btn-primary btn-sm" type="button" data-go="tasks">${icon('tasks', 15)} مهامي</button>`}
                    ${admin ? `<button class="btn btn-sm hero-ghost" type="button" data-dash-share>${icon('whatsapp', 15)} مشاركة واتساب</button>` : ''}
                    <button class="btn btn-sm hero-ghost" type="button" data-command-open>${icon('command', 15)} بحث سريع</button>
                    <button class="btn btn-sm hero-ghost" type="button" data-go="tasks?view=calendar">${icon('calendar', 15)} التقويم</button>
                </div>
            </div>

            <div class="hero-side">
                <div class="hero-ring-wrap">${ring(percent, 134, 11, 'إنجاز')}</div>
                <div class="hero-kpis">
                    <span>${icon('check-circle', 11)} <b>${stats.done || 0}</b> مكتملة</span>
                    <span>${icon('clock', 11)} <b>${stats.in_progress || 0}</b> جارية</span>
                    <span>${icon('alert', 11)} <b>${stats.overdue || 0}</b> متأخرة</span>
                </div>
            </div>

            ${focusTask ? `
                <div class="hero-focus ${focusOverdue ? 'is-danger' : ''}" data-task-id="${focusTask.id}" data-task-open>
                    <span class="hf-ico">${icon(focusOverdue ? 'alert' : 'target', 18)}</span>
                    <div class="hf-body">
                        <span class="hf-label">${focusOverdue ? 'مهمة متأخرة تحتاج انتباهك' : 'أولوية اليوم'}</span>
                        <span class="hf-title">${esc(focusTask.title)}</span>
                        <span class="hf-meta">${focusMeta}</span>
                    </div>
                    <span class="hf-due">${dueBadge(focusTask)}</span>
                    <span class="hf-cta">فتح المهمة ${icon('chevron-left', 12)}</span>
                </div>` : ''}
        </section>

        <div class="stats-grid">${statCards}</div>

        <div class="dash-grid">
            <div class="dash-col">
                <section class="card">
                    <div class="card-head">
                        <div>
                            <div class="card-title">${icon('calendar', 16)} مهام اليوم</div>
                            <div class="card-sub">${data.today?.length ? `${data.today.length} مهمة مستحقة اليوم` : 'لا مهام مستحقة اليوم'}</div>
                        </div>
                        <button class="link-more" type="button" data-go="tasks?due=today">
                            عرض الكل ${icon('chevron-left', 14)}
                        </button>
                    </div>
                    <div class="card-body">
                        ${miniTasks(data.today, 'لا مهام اليوم', 'استمتع بيومك، أو أضف مهمة جديدة للفريق.')}
                    </div>
                </section>

                <section class="card">
                    <div class="card-head">
                        <div>
                            <div class="card-title">${icon('trending-up', 16)} الإنجاز خلال 7 أيام</div>
                            <div class="card-sub">عدد المهام المكتملة يوميًا</div>
                        </div>
                        <div class="chart-legend"><span class="lg-dot"></span> مكتملة</div>
                    </div>
                    <div class="card-body">${weeklyChart(data.week || [])}</div>
                </section>
            </div>

            <div class="dash-col">
                <section class="card card-pad">
                    <div class="focus">
                        ${ring(stats.percent || 0, 124, 11, 'إنجاز')}
                        <div class="focus-copy">
                            <h3>نسبة الإنجاز الكلية</h3>
                            <p>${admin ? 'إجمالي إنجاز الفريق' : 'إنجازك الشخصي'} منذ بداية العمل.</p>
                            <div class="focus-nums">
                                <div><strong>${stats.done || 0}</strong><span>مكتملة</span></div>
                                <div><strong>${stats.in_progress || 0}</strong><span>جارية</span></div>
                                <div><strong>${stats.overdue || 0}</strong><span>متأخرة</span></div>
                            </div>
                        </div>
                    </div>
                    <div class="mt-2">${progressBar(stats.percent || 0)}</div>
                </section>

                <section class="card">
                    <div class="card-head">
                        <div>
                            <div class="card-title">${icon('calendar', 16)} القادمة خلال أسبوع</div>
                            <div class="card-sub">مهام تحتاج متابعة قريبة</div>
                        </div>
                        <button class="link-more" type="button" data-go="tasks?due=week">
                            عرض الكل ${icon('chevron-left', 14)}
                        </button>
                    </div>
                    <div class="card-body">
                        ${miniTasks(data.upcoming, 'لا مهام قادمة', 'لا توجد مهام مستحقة خلال الأيام السبعة القادمة.')}
                    </div>
                </section>
            </div>
        </div>

        <div class="dash-grid equal">
            <section class="card">
                <div class="card-head">
                    <div>
                        <div class="card-title">${icon(admin ? 'users' : 'alert', 16)} ${admin ? 'أداء الفريق' : 'المهام المتأخرة'}</div>
                        <div class="card-sub">${admin ? 'ترتيب الأعضاء حسب الإنجاز' : 'تحتاج انتباهك'}</div>
                    </div>
                    ${admin ? `<button class="link-more" type="button" data-go="team">كل الفريق ${icon('chevron-left', 14)}</button>` : ''}
                </div>
                <div class="card-body">
                    ${admin ? teamRows(data.team) : miniTasks(data.overdue, 'لا مهام متأخرة', 'ممتاز! لا توجد مهام تجاوزت موعدها.')}
                </div>
            </section>

            <section class="card">
                <div class="card-head">
                    <div>
                        <div class="card-title">${icon('info', 16)} آخر النشاطات</div>
                        <div class="card-sub">تحديثات الفريق والمهام</div>
                    </div>
                </div>
                <div class="card-body">${activityList(data.activity)}</div>
            </section>
        </div>

        ${projects.length ? `
            <div class="sub-toolbar mt-1">
                <h2>${icon('folder', 16)} المشاريع النشطة</h2>
                <button class="link-more" type="button" data-go="projects">كل المشاريع ${icon('chevron-left', 14)}</button>
            </div>
            <div class="projects-grid">
                ${projects.map((project) => projectCardHtml(project)).join('')}
            </div>

            <div class="sub-toolbar mt-2">
                <h2>${icon('users', 16)} إنجاز الفريق في المشاريع</h2>
                <button class="link-more" type="button" data-go="projects">تفاصيل ${icon('chevron-left', 14)}</button>
            </div>
            <div class="dash-projects-progress">
                ${projects.map((project) => `
                    <section class="card card-pad">
                        <div class="row between mb-2">
                            <h3 style="margin:0;font-size:13.5px;font-weight:800;display:flex;align-items:center;gap:8px">
                                ${icon('folder', 14)} ${esc(project.name)}
                            </h3>
                            <span class="count-pill">${project.stats?.percent || 0}%</span>
                        </div>
                        <div class="team-progress-list">
                            ${(project.member_progress || []).length
                                ? (project.member_progress || []).map((member) => `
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
                                `).join('')
                                : emptyState('users', 'لا توجد بيانات', 'لا توجد مهام في هذا المشروع بعد.')}
                        </div>
                    </section>
                `).join('')}
            </div>` : ''}`;

    bindTaskActions(root);

    const shareBtn = root.querySelector('[data-dash-share]');
    if (shareBtn) {
        shareBtn.addEventListener('click', () => openShareModal({ title: 'إرسال المهام عبر واتساب' }));
    }
}
