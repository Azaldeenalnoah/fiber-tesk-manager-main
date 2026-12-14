/* ==========================================================================
   فايبر تك — لوحة الأوامر والبحث الشامل (Command Palette)
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    navigate,
    emit,
    toast,
    applyTheme,
    isAdmin,
    canDo,
} from './core.js';
import { openTaskForm, openProjectForm, openShareModal, openTaskDetail } from './modals.js';
import { exportTasksCsv } from './taskviews.js';

const RECENT_KEY = 'ft-cmd-recent';
const CACHE_TTL = 45000;

let overlay = null;
let input = null;
let resultsEl = null;
let isOpen = false;
let activeIndex = 0;
let visibleItems = [];
let data = { tasks: [], projects: [], users: [] };
let loadedAt = 0;
let loading = false;
let loadPromise = null;

/* --------------------------------------------------------------------------
   أدوات مساعدة
   -------------------------------------------------------------------------- */

function normalize(text) {
    return String(text ?? '')
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[ؤئ]/g, 'ء')
        .toLowerCase()
        .trim();
}

function readRecent() {
    try {
        return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((id) => typeof id === 'string');
    } catch (error) {
        return [];
    }
}

function pushRecent(id) {
    try {
        const list = readRecent().filter((item) => item !== id);
        list.unshift(id);
        localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
    } catch (error) {
        /* تجاهل */
    }
}

function dataStatusLabel(status) {
    return { pending: 'قيد الانتظار', in_progress: 'جاري التنفيذ', done: 'مكتملة' }[status] || '';
}

/* --------------------------------------------------------------------------
   بناء الأوامر
   -------------------------------------------------------------------------- */

function navigationItems() {
    const admin = isAdmin();
    const items = [
        { id: 'nav:dashboard', group: 'التنقل', label: 'لوحة التحكم', sub: 'نظرة عامة على العمل', icon: 'grid', run: () => navigate('dashboard') },
        { id: 'nav:tasks', group: 'التنقل', label: 'المهام', sub: 'كل المهام والفلاتر والتقويم', icon: 'tasks', run: () => navigate('tasks') },
        { id: 'nav:projects', group: 'التنقل', label: 'المشاريع', sub: 'مشاريع الشركة والعملاء', icon: 'folder', run: () => navigate('projects') },
    ];
    if (canDo('users.manage')) {
        items.push({ id: 'nav:team', group: 'التنقل', label: 'الفريق', sub: 'الأعضاء والأداء والإسناد', icon: 'users', run: () => navigate('team') });
    }
    if (canDo('settings.manage')) {
        items.push({ id: 'nav:settings', group: 'التنقل', label: 'الإعدادات', sub: 'بيانات الشركة وواتساب', icon: 'settings', run: () => navigate('settings') });
    }
    items.push({ id: 'nav:profile', group: 'التنقل', label: 'الملف الشخصي', sub: 'بياناتك وكلمة المرور', icon: 'user', run: () => navigate('profile') });
    return items;
}

function actionItems() {
    const items = [];
    if (canDo('tasks.manage')) {
        items.push({ id: 'act:new-task', group: 'إجراءات سريعة', label: 'إنشاء مهمة جديدة', sub: 'مع قوالب جاهزة للألياف والشبكات', icon: 'plus-circle', hint: 'N', run: () => openTaskForm() });
        items.push({ id: 'act:share', group: 'إجراءات سريعة', label: 'مشاركة المهام عبر واتساب', sub: 'رسائل جاهزة لكل عضو', icon: 'whatsapp', run: () => openShareModal({ title: 'إرسال المهام عبر واتساب' }) });
    }
    if (canDo('projects.manage')) {
        items.push({ id: 'act:new-project', group: 'إجراءات سريعة', label: 'إنشاء مشروع جديد', sub: 'اجمع المهام تحت مشروع واحد', icon: 'folder', run: () => openProjectForm() });
    }
    items.push({
        id: 'act:calendar',
        group: 'إجراءات سريعة',
        label: 'عرض التقويم الشهري',
        sub: 'المهام حسب تاريخ الاستحقاق',
        icon: 'calendar',
        run: () => navigate('tasks?view=calendar'),
    });
    items.push({
        id: 'act:export',
        group: 'إجراءات سريعة',
        label: 'تصدير المهام إلى CSV',
        sub: 'ملف متوافق مع Excel العربي',
        icon: 'download',
        run: () => {
            if (!data.tasks.length) {
                toast('لا توجد مهام لتصديرها.', 'info');
                return;
            }
            exportTasksCsv(data.tasks);
            toast('تم تجهيز ملف CSV للمهام.');
        },
    });
    items.push({
        id: 'act:theme',
        group: 'إجراءات سريعة',
        label: state.theme === 'dark' ? 'التبديل إلى المظهر الفاتح' : 'التبديل إلى الوضع الليلي',
        sub: 'تغيير مظهر الواجهة',
        icon: state.theme === 'dark' ? 'sun' : 'moon',
        run: () => {
            applyTheme(state.theme === 'dark' ? 'light' : 'dark');
            emit('ft:changed');
        },
    });
    return items;
}

function taskItems() {
    return data.tasks.map((task) => ({
        id: 'task:' + task.id,
        group: 'المهام',
        label: task.title,
        sub: [
            task.project_name,
            task.client_name,
            task.site_location,
            dataStatusLabel(task.status),
        ].filter(Boolean).join(' · '),
        icon: task.status === 'done' ? 'check-circle' : 'tasks',
        hint: task.due_date || '',
        run: () => openTaskDetail(task.id),
    }));
}

function projectItems() {
    return data.projects.map((project) => ({
        id: 'project:' + project.id,
        group: 'المشاريع',
        label: project.name,
        sub: [project.description, project.status === 'active' ? 'نشط' : ''].filter(Boolean).join(' · ') || 'مشروع',
        icon: 'folder',
        run: () => navigate('project/' + project.id),
    }));
}

function userItems() {
    if (!canDo('users.manage')) return [];
    return data.users.map((user) => ({
        id: 'user:' + user.id,
        group: 'الفريق',
        label: user.name,
        sub: [user.job_title, user.email].filter(Boolean).join(' · ') || 'عضو فريق',
        icon: 'user',
        run: () => navigate('team'),
    }));
}

function allItems() {
    return [...navigationItems(), ...actionItems(), ...taskItems(), ...projectItems(), ...userItems()];
}

/* --------------------------------------------------------------------------
   جلب البيانات
   -------------------------------------------------------------------------- */

async function loadData(force = false) {
    if (!force && Date.now() - loadedAt < CACHE_TTL) return;
    if (loadPromise) return loadPromise;
    loading = true;
    renderList();
    loadPromise = (async () => {
        try {
            const [tasksData, projectsData, usersData] = await Promise.all([
                api('tasks.list', {}),
                api('projects.list'),
                isAdmin() || canDo('tasks.manage') ? api('users.list') : Promise.resolve({ users: [] }),
            ]);
            data = {
                tasks: tasksData.tasks || [],
                projects: projectsData.projects || [],
                users: usersData.users || [],
            };
            loadedAt = Date.now();
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            loading = false;
            loadPromise = null;
            if (isOpen) renderList();
        }
    })();
    return loadPromise;
}

/* --------------------------------------------------------------------------
   العرض
   -------------------------------------------------------------------------- */

function buildResults(query) {
    const q = normalize(query);
    const all = allItems();
    if (!q) {
        const recent = readRecent();
        const recentItems = recent
            .map((id) => all.find((item) => item.id === id))
            .filter(Boolean)
            .map((item) => ({ ...item, group: 'الأخير' }));
        const pinned = all.filter((item) => item.group === 'التنقل' || item.group === 'إجراءات سريعة');
        const quickTasks = all.filter((item) => item.group === 'المهام').slice(0, 5);
        const seen = new Set();
        return [...recentItems, ...pinned, ...quickTasks].filter((item) => {
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
        }).slice(0, 26);
    }
    return all
        .map((item) => {
            const haystack = normalize(item.label + ' ' + (item.sub || ''));
            if (!haystack.includes(q)) return null;
            const labelNorm = normalize(item.label);
            let score = 0;
            if (labelNorm === q) score += 100;
            else if (labelNorm.startsWith(q)) score += 60;
            else if (labelNorm.includes(q)) score += 30;
            if (normalize(item.sub || '').includes(q)) score += 8;
            return { item, score };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score)
        .slice(0, 40)
        .map((entry) => entry.item);
}

function renderList() {
    if (!resultsEl) return;
    if (loading) {
        resultsEl.innerHTML = `
            <div class="cmd-empty">
                <span class="btn-spinner" style="display:inline-block;margin-bottom:10px"></span>
                <strong>جارٍ البحث في مساحة العمل...</strong>
            </div>`;
        return;
    }

    visibleItems = buildResults(input.value);
    if (!visibleItems.length) {
        resultsEl.innerHTML = `
            <div class="cmd-empty">
                <strong>لا توجد نتائج مطابقة</strong>
                جرّب كلمة أخرى مثل «مهمة»، «عميل»، أو اسم مشروع.
            </div>`;
        return;
    }

    let lastGroup = '';
    activeIndex = Math.min(activeIndex, visibleItems.length - 1);
    if (activeIndex < 0) activeIndex = 0;

    resultsEl.innerHTML = visibleItems.map((item, index) => {
        const heading = item.group !== lastGroup
            ? `<div class="cmd-group">${esc(item.group)}</div>`
            : '';
        lastGroup = item.group;
        return `${heading}
            <button class="cmd-item ${index === activeIndex ? 'active' : ''}" type="button"
                data-cmd-index="${index}" role="option">
                <span class="ci-ico">${icon(item.icon || 'command', 15)}</span>
                <span class="ci-body">
                    <strong>${esc(item.label)}</strong>
                    ${item.sub ? `<span>${esc(item.sub)}</span>` : ''}
                </span>
                ${item.hint ? `<span class="ci-hint">${esc(item.hint)}</span>` : ''}
            </button>`;
    }).join('');
}

function setActive(index) {
    if (!visibleItems.length) return;
    activeIndex = (index + visibleItems.length) % visibleItems.length;
    const nodes = resultsEl.querySelectorAll('[data-cmd-index]');
    nodes.forEach((node) => node.classList.toggle('active', Number(node.dataset.cmdIndex) === activeIndex));
    const active = resultsEl.querySelector(`[data-cmd-index="${activeIndex}"]`);
    if (active) active.scrollIntoView({ block: 'nearest' });
}

/* --------------------------------------------------------------------------
   الفتح والإغلاق
   -------------------------------------------------------------------------- */

function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'cmd-overlay';
    overlay.innerHTML = `
        <div class="cmd-panel" role="dialog" aria-modal="true" aria-label="لوحة الأوامر">
            <div class="cmd-search">
                ${icon('search', 19)}
                <input type="text" placeholder="ابحث عن مهمة، مشروع، عضو، أو إجراء..." autocomplete="off" spellcheck="false">
                <span class="cmd-esc">ESC</span>
            </div>
            <div class="cmd-results" role="listbox"></div>
            <div class="cmd-foot">
                <span><kbd>↑</kbd><kbd>↓</kbd> للتنقل</span>
                <span><kbd>Enter</kbd> للفتح</span>
                <span><kbd>Esc</kbd> للإغلاق</span>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    input = overlay.querySelector('input');
    resultsEl = overlay.querySelector('.cmd-results');

    const close = () => closePalette();

    overlay.addEventListener('mousedown', (event) => {
        if (event.target === overlay) close();
    });

    input.addEventListener('input', () => {
        activeIndex = 0;
        renderList();
    });

    input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive(activeIndex + 1);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive(activeIndex - 1);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            runItem(visibleItems[activeIndex]);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    });

    resultsEl.addEventListener('click', (event) => {
        const node = event.target.closest('[data-cmd-index]');
        if (!node) return;
        runItem(visibleItems[Number(node.dataset.cmdIndex)]);
    });

    resultsEl.addEventListener('mousemove', (event) => {
        const node = event.target.closest('[data-cmd-index]');
        if (!node) return;
        const index = Number(node.dataset.cmdIndex);
        if (index !== activeIndex) setActive(index);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isOpen) {
            event.preventDefault();
            close();
        }
    });
}

function runItem(item) {
    if (!item) return;
    pushRecent(item.id);
    closePalette();
    setTimeout(() => {
        try {
            item.run();
        } catch (error) {
            toast('تعذر تنفيذ الأمر: ' + error.message, 'error');
        }
    }, 60);
}

export function openCommandPalette(initialQuery = '') {
    if (!state.user) return;
    ensureOverlay();
    isOpen = true;
    activeIndex = 0;
    overlay.classList.add('show');
    document.body.style.overflow = 'hidden';
    input.value = initialQuery;
    renderList();
    loadData();
    requestAnimationFrame(() => {
        input.focus();
        input.select();
    });
}

export function closePalette() {
    if (!overlay) return;
    isOpen = false;
    overlay.classList.remove('show');
    if (!document.querySelector('.modal-backdrop')) {
        document.body.style.overflow = '';
    }
}

let delegated = false;

export function mountCommand() {
    ensureOverlay();
    if (delegated) return;
    delegated = true;
    document.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-command-open]');
        if (!trigger) return;
        event.preventDefault();
        openCommandPalette();
    });
}
