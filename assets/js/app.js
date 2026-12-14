/* ==========================================================================
   فايبر تك — نقطة تشغيل التطبيق: الهيكل، التنقل، والأحداث العامة
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    logoImg,
    avatar,
    initTheme,
    applyTheme,
    toast,
    navigate,
    isAdmin,
    canDo,
} from './core.js';
import { renderAuth, resetAuthMode } from './pages/auth.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderTasks } from './pages/tasks.js';
import { renderProjects, renderProject } from './pages/projects.js';
import { renderTeam } from './pages/team.js';
import { renderSettings } from './pages/settings.js';
import { renderProfile } from './pages/profile.js';
import { openTaskForm, openProjectForm } from './modals.js';
import { mountNotifications } from './notifications.js';
import { mountCommand, openCommandPalette } from './command.js';

const TITLES = {
    dashboard: 'لوحة التحكم',
    tasks: 'المهام',
    projects: 'المشاريع',
    project: 'المشروع',
    team: 'الفريق',
    settings: 'الإعدادات',
    profile: 'الملف الشخصي',
};

let renderToken = 0;

/* --------------------------------------------------------------------------
   قراءة المسار
   -------------------------------------------------------------------------- */

function parseRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    const segments = pathPart.split('/').filter(Boolean);
    const route = segments[0] || 'dashboard';
    const routeId = segments[1] || null;

    state.route = route;
    state.routeId = routeId;
    state.params = new URLSearchParams(queryPart || '');
    return { route, routeId };
}

function activeNav() {
    if (state.route === 'project') return 'projects';
    return TITLES[state.route] ? state.route : 'dashboard';
}

/* --------------------------------------------------------------------------
   هيكل التطبيق
   -------------------------------------------------------------------------- */

function navItem(nav, label, iconName, path) {
    return `<button class="nav-item" type="button" data-nav="${nav}" data-go="${esc(path)}">
        ${icon(iconName, 17)}<span>${esc(label)}</span>
    </button>`;
}

function shellHtml() {
    const user = state.user;
    const admin = isAdmin();
    const company = state.settings.company_name || 'فايبر تك';
    const dark = state.theme === 'dark';
    const active = activeNav();

    return `
    <div class="app-shell">
        <aside class="sidebar" id="sidebar">
            <div class="side-logo">
                <div class="brand-plate side-logo-plate">${logoImg('side-logo-img')}</div>
            </div>

            <div class="nav-label">القائمة الرئيسية</div>
            ${navItem('dashboard', 'لوحة التحكم', 'grid', 'dashboard')}
            ${navItem('tasks', 'المهام', 'tasks', 'tasks')}
            ${navItem('projects', 'المشاريع', 'folder', 'projects')}
            ${canDo('users.manage') ? navItem('team', 'الفريق', 'users', 'team') : ''}

            <div class="nav-label">الإدارة</div>
            ${canDo('settings.manage') ? navItem('settings', 'الإعدادات', 'settings', 'settings') : ''}
            ${navItem('profile', 'الملف الشخصي', 'user', 'profile')}

            <div class="side-foot">
                <div class="side-tip">
                    ${admin
                        ? `<strong>${icon('whatsapp', 13)} مهام الفريق بضغطة</strong>
                           <p>أرسل مهام كل عضو عبر واتساب من صفحة الفريق أو المشاريع مباشرة.</p>`
                        : `<strong>${icon('target', 13)} يومك منظّم</strong>
                           <p>حدّث حالة مهامك أولًا بأول ليعرف المدير نسبة إنجازك.</p>`}
                </div>

                <div class="side-user">
                    ${avatar(user, 'md')}
                    <div class="meta">
                        <span class="name">${esc(user.name)}</span>
                        <span class="role">${user.role === 'owner' ? 'المسؤول' : (admin ? 'مدير النظام' : (user.job_title || 'عضو فريق'))}</span>
                    </div>
                </div>

                <div class="side-actions">
                    <button class="side-btn" type="button" data-theme-toggle>
                        ${icon(dark ? 'sun' : 'moon', 15)}<span>${dark ? 'المظهر الفاتح' : 'الوضع الليلي'}</span>
                    </button>
                    <button class="side-btn" type="button" data-logout>
                        ${icon('log-out', 15)}<span>خروج</span>
                    </button>
                </div>
            </div>
        </aside>

        <div class="sidebar-overlay" data-sidebar-close></div>

        <div class="main">
            <header class="topbar">
                <button class="icon-btn bordered only-mobile" type="button" data-menu-toggle aria-label="القائمة">
                    ${icon('menu', 18)}
                </button>
                <div class="topbar-brand only-mobile">
                    <div class="brand-plate topbar-brand-plate">${logoImg('topbar-brand-img')}</div>
                </div>

                <button class="cmd-trigger" type="button" data-command-open
                    aria-label="فتح لوحة الأوامر والبحث السريع" title="بحث سريع (Ctrl + K)">
                    <span class="cmd-ico">${icon('search', 16)}</span>
                    <span class="cmd-text">ابحث عن مهمة، مشروع، أو عضو...</span>
                    <kbd class="cmd-kbd">Ctrl</kbd><kbd class="cmd-kbd">K</kbd>
                </button>

                <div class="spacer"></div>

                ${admin ? `<button class="btn btn-primary btn-sm quick-add" type="button" data-new-task>
                    ${icon('plus', 15)}<span>مهمة جديدة</span>
                </button>` : ''}

                <div class="notif-wrap" data-notif-wrap>
                    <button class="icon-btn bordered notif-toggle" type="button" data-notif-toggle
                        aria-label="الإشعارات" aria-haspopup="true">
                        ${icon('bell', 18)}
                        <span class="notif-dot" data-notif-dot hidden></span>
                    </button>
                    <div class="notif-menu" data-notif-menu role="menu"></div>
                </div>

                <button class="icon-btn theme-toggle" type="button" data-theme-toggle title="تبديل المظهر" aria-label="تبديل المظهر">
                    ${icon(dark ? 'sun' : 'moon', 18)}
                </button>

                <div class="user-menu">
                    <button class="user-chip" type="button" data-user-menu aria-haspopup="true">
                        ${avatar(user, 'sm')}
                        <span class="user-meta">
                            <strong>${esc(user.name)}</strong>
                            <span>${user.role === 'owner' ? 'المسؤول' : (admin ? 'مدير النظام' : 'عضو فريق')}</span>
                        </span>
                        <span class="chev">${icon('chevron-down', 14)}</span>
                    </button>
                    <div class="menu" id="userMenu">
                        <div class="menu-head">
                            <strong>${esc(user.name)}</strong>
                            <span>${esc(user.email || '')}</span>
                        </div>
                        <button class="menu-item" type="button" data-go="profile">${icon('user', 15)} الملف الشخصي</button>
                        <button class="menu-item" type="button" data-go="tasks">${icon('tasks', 15)} مهامي</button>
                        ${admin ? `<button class="menu-item" type="button" data-go="settings">${icon('settings', 15)} الإعدادات</button>` : ''}
                        <div class="menu-sep"></div>
                        <button class="menu-item" type="button" data-theme-toggle>${icon(dark ? 'sun' : 'moon', 15)} تبديل المظهر</button>
                        <button class="menu-item danger" type="button" data-logout>${icon('log-out', 15)} تسجيل الخروج</button>
                    </div>
                </div>
            </header>

            <main class="page" id="pageContent"></main>

            <footer class="app-footer">
                © ${new Date().getFullYear()} ${esc(company)} — نظام إدارة المهام · v${esc(state.version)}
            </footer>
        </div>
    </div>`;
}

function syncNav() {
    const active = activeNav();
    document.querySelectorAll('.nav-item').forEach((item) => {
        item.classList.toggle('active', item.dataset.nav === active);
    });
}

/* --------------------------------------------------------------------------
   صفحات الأخطاء
   -------------------------------------------------------------------------- */

function errorPage(root, code, title, text) {
    root.innerHTML = `<div class="error-page">
        <div class="code">${esc(code)}</div>
        <h2>${esc(title)}</h2>
        <p>${esc(text)}</p>
        <button class="btn btn-primary mt-2" type="button" data-go="dashboard">
            ${icon('arrow-right', 15)} العودة للوحة التحكم
        </button>
    </div>`;
}

/* --------------------------------------------------------------------------
   العرض الرئيسي
   -------------------------------------------------------------------------- */

async function render() {
    renderToken += 1;
    const token = renderToken;
    const { route, routeId } = parseRoute();
    const app = document.getElementById('app');
    if (!app) return;

    if (!state.user) {
        app.innerHTML = '';
        resetAuthMode();
        renderAuth(app);
        const company = state.settings.company_name || 'فايبر تك';
        document.title = state.firstRun
            ? `ابدأ إعداد النظام — ${company}`
            : `تسجيل الدخول — ${company}`;
        return;
    }

    app.innerHTML = shellHtml();
    syncNav();
    mountNotifications();
    mountCommand();

    const page = app.querySelector('#pageContent');
    const pageTitle = TITLES[route] || '';
    document.title = pageTitle
        ? `${pageTitle} — ${state.settings.company_name || 'فايبر تك'}`
        : `فايبر تك — إدارة المهام`;

    const result = (async () => {
        switch (route) {
            case 'dashboard':
                await renderDashboard(page);
                break;
            case 'tasks':
                await renderTasks(page);
                break;
            case 'projects':
                await renderProjects(page);
                break;
            case 'project':
                if (!routeId) {
                    errorPage(page, '404', 'المشروع غير موجود', 'لم يتم تحديد مشروع لعرضه.');
                } else {
                    await renderProject(page, routeId);
                }
                break;
            case 'team':
                if (!canDo('users.manage')) {
                    errorPage(page, '403', 'لا تملك صلاحية الوصول', 'إدارة الفريق متاحة لمن يملك صلاحية إدارة الأعضاء.');
                } else {
                    await renderTeam(page);
                }
                break;
            case 'settings':
                if (!canDo('settings.manage')) {
                    errorPage(page, '403', 'لا تملك صلاحية الوصول', 'إعدادات النظام متاحة لمن يملك صلاحية الإعدادات.');
                } else {
                    await renderSettings(page);
                }
                break;
            case 'profile':
                await renderProfile(page);
                break;
            default:
                errorPage(page, '404', 'الصفحة غير موجودة', 'الرابط الذي فتحته غير صحيح.');
                break;
        }
    })();

    await result;
    if (token !== renderToken) return;
}

/* --------------------------------------------------------------------------
   المساعدات العامة
   -------------------------------------------------------------------------- */

function closeMenus() {
    document.querySelectorAll('.menu.open').forEach((menu) => menu.classList.remove('open'));
}

function closeSidebar() {
    document.querySelector('.sidebar')?.classList.remove('open');
    document.querySelector('.sidebar-overlay')?.classList.remove('show');
}

function openSidebar() {
    document.querySelector('.sidebar')?.classList.add('open');
    document.querySelector('.sidebar-overlay')?.classList.add('show');
}

function syncThemeIcons() {
    const name = state.theme === 'dark' ? 'sun' : 'moon';
    const label = state.theme === 'dark' ? 'المظهر الفاتح' : 'الوضع الليلي';
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
        if (button.classList.contains('side-btn')) {
            button.innerHTML = `${icon(name, 15)}<span>${label}</span>`;
            return;
        }
        const svg = button.querySelector('svg');
        if (!svg) return;
        const size = Number(svg.getAttribute('width')) || 18;
        const holder = document.createElement('span');
        holder.innerHTML = icon(name, size);
        svg.replaceWith(holder.firstElementChild);
    });
}

async function doLogout() {
    try {
        await api('logout');
    } catch (error) {
        /* الجلسة قد تكون منتهية بالفعل */
    }
    state.user = null;
    state.firstRun = false;
    resetAuthMode();
    closeMenus();
    closeSidebar();
    location.hash = '#/dashboard';
    render();
    toast('تم تسجيل الخروج. نراك قريبًا!', 'info');
}

/* --------------------------------------------------------------------------
   الأحداث العامة
   -------------------------------------------------------------------------- */

document.addEventListener('click', (event) => {
    const target = event.target;

    const go = target.closest('[data-go]');
    if (go) {
        event.preventDefault();
        closeMenus();
        closeSidebar();
        navigate(go.dataset.go);
        return;
    }

    if (target.closest('[data-menu-toggle]')) {
        event.preventDefault();
        openSidebar();
        return;
    }

    if (target.closest('[data-sidebar-close]')) {
        closeSidebar();
        return;
    }

    const themeButton = target.closest('[data-theme-toggle]');
    if (themeButton) {
        event.preventDefault();
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
        syncThemeIcons();
        closeMenus();
        return;
    }

    const userChip = target.closest('[data-user-menu]');
    if (userChip) {
        event.preventDefault();
        const menu = userChip.closest('.user-menu')?.querySelector('.menu');
        const wasOpen = menu?.classList.contains('open');
        closeMenus();
        if (menu && !wasOpen) menu.classList.add('open');
        return;
    }

    if (target.closest('[data-logout]')) {
        event.preventDefault();
        doLogout();
        return;
    }

    if (target.closest('[data-new-task]')) {
        event.preventDefault();
        closeMenus();
        closeSidebar();
        if (canDo('tasks.manage')) openTaskForm();
        else toast('إضافة المهام متاحة لمن يملك صلاحية إدارة المهام.', 'error');
        return;
    }

    if (target.closest('[data-new-project]')) {
        event.preventDefault();
        closeMenus();
        closeSidebar();
        if (canDo('projects.manage')) openProjectForm();
        else toast('إدارة المشاريع متاحة لمن يملك صلاحية إدارة المشاريع.', 'error');
        return;
    }

    const projectOpen = target.closest('[data-project-open]');
    if (projectOpen) {
        event.preventDefault();
        closeMenus();
        closeSidebar();
        const pid = projectOpen.dataset.projectOpen;
        if (location.hash !== '#/project/' + pid) {
            location.hash = '#/project/' + pid;
        } else {
            emit('ft:changed');
        }
        return;
    }

    if (!target.closest('.user-menu')) closeMenus();
});

document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k') {
        event.preventDefault();
        closeMenus();
        openCommandPalette();
        return;
    }
    if (event.key !== 'Escape') return;
    closeMenus();
    closeSidebar();
});

window.addEventListener('hashchange', () => {
    closeMenus();
    closeSidebar();
    render();
});

window.addEventListener('ft:changed', () => {
    render();
});

window.addEventListener('ft:unauthorized', () => {
    state.user = null;
    resetAuthMode();
    closeMenus();
    closeSidebar();
    toast('انتهت جلستك. يرجى تسجيل الدخول مرة أخرى.', 'warn');
    render();
});

/* --------------------------------------------------------------------------
   التشغيل
   -------------------------------------------------------------------------- */

initTheme();
render();
