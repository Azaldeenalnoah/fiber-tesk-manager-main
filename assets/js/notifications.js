/* ==========================================================================
   فايبر تك — مركز الإشعارات الذكي
   ========================================================================== */

import { api, esc, icon, navigate } from './core.js';

const SEEN_KEY = 'ft-notif-seen';
let pollId = null;
let outsideBound = false;

function getSeen() {
    try {
        return localStorage.getItem(SEEN_KEY) || '';
    } catch (error) {
        return '';
    }
}

function setSeen(value) {
    try {
        localStorage.setItem(SEEN_KEY, value);
    } catch (error) {
        /* تجاهل */
    }
}

function itemHtml(item) {
    const tone = ['danger', 'warn', 'info', 'brand'].includes(item.tone) ? item.tone : '';
    return `
        <button class="notif-item ${tone}" type="button"
            data-notif-id="${esc(item.id)}"
            data-task="${item.task_id ? Number(item.task_id) : ''}"
            data-route="${esc(item.route || 'tasks')}">
            <span class="ni-ico">${icon(item.icon || 'bell', 15)}</span>
            <span class="ni-body">
                <strong>${esc(item.title)}</strong>
                <span>${esc(item.text)}</span>
            </span>
        </button>`;
}

export function mountNotifications() {
    const wrap = document.querySelector('[data-notif-wrap]');
    if (!wrap) return;
    if (pollId) {
        clearInterval(pollId);
        pollId = null;
    }

    const toggle = wrap.querySelector('[data-notif-toggle]');
    const menu = wrap.querySelector('[data-notif-menu]');
    const dot = wrap.querySelector('[data-notif-dot]');
    if (!toggle || !menu) return;

    let items = [];
    let loaded = false;

    const signature = () => items.map((item) => item.id).join('|');

    const updateBadge = () => {
        if (!dot) return;
        const unseen = items.length > 0 && signature() !== getSeen();
        dot.hidden = !unseen;
        dot.textContent = items.length > 9 ? '9+' : String(items.length);
        dot.classList.toggle('is-hot', items.some((item) => item.tone === 'danger'));
    };

    const render = () => {
        if (!loaded) {
            menu.innerHTML = `
                <div class="notif-head"><strong>${icon('bell-ring', 14)} الإشعارات</strong></div>
                <div class="notif-loading">
                    <span class="btn-spinner"></span> جارٍ التحديث...
                </div>`;
            return;
        }
        if (!items.length) {
            menu.innerHTML = `
                <div class="notif-head"><strong>${icon('bell-ring', 14)} الإشعارات</strong></div>
                <div class="notif-empty">
                    <span>${icon('check-circle', 22)}</span>
                    <strong>كل شيء تحت السيطرة</strong>
                    <p>لا توجد تنبيهات تحتاج انتباهك الآن.</p>
                </div>`;
            return;
        }
        const urgent = items.filter((item) => item.tone === 'danger').length;
        menu.innerHTML = `
            <div class="notif-head">
                <div>
                    <strong>${icon('bell-ring', 14)} الإشعارات</strong>
                    <span>${items.length} تنبيه${urgent ? ` · ${urgent} عاجل` : ''}</span>
                </div>
                <button class="notif-read" type="button" data-notif-read title="تعليم الكل كمقروء">
                    ${icon('check', 12)} تم
                </button>
            </div>
            <div class="notif-list">${items.map(itemHtml).join('')}</div>
            <div class="notif-foot">
                <button type="button" data-notif-refresh>${icon('refresh', 12)} تحديث</button>
                <button type="button" data-notif-tasks>كل المهام ${icon('chevron-left', 12)}</button>
            </div>`;
    };

    const load = async (silent = false) => {
        if (!silent) render();
        try {
            const data = await api('notifications');
            items = data.items || [];
            loaded = true;
            updateBadge();
            if (wrap.classList.contains('open')) render();
        } catch (error) {
            loaded = true;
            items = [];
            if (!silent && wrap.classList.contains('open')) {
                menu.innerHTML = `<div class="notif-empty"><span>${icon('alert', 22)}</span><strong>تعذر تحميل الإشعارات</strong><p>${esc(error.message)}</p></div>`;
            }
        }
    };

    const close = () => wrap.classList.remove('open');

    toggle.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const open = wrap.classList.toggle('open');
        if (open) {
            render();
            if (!loaded) load(true);
            setSeen(signature());
            updateBadge();
        }
    });

    menu.addEventListener('click', async (event) => {
        const target = event.target;
        if (target.closest('[data-notif-refresh]')) {
            load(false);
            return;
        }
        if (target.closest('[data-notif-read]')) {
            setSeen(signature());
            updateBadge();
            close();
            return;
        }
        if (target.closest('[data-notif-tasks]')) {
            close();
            navigate('tasks');
            return;
        }
        const item = target.closest('[data-notif-id]');
        if (!item) return;
        close();
        const taskId = Number(item.dataset.task || 0);
        if (taskId) {
            try {
                const modals = await import('./modals.js');
                modals.openTaskDetail(taskId);
            } catch (error) {
                navigate('tasks');
            }
            return;
        }
        navigate(item.dataset.route || 'tasks');
    });

    if (!outsideBound) {
        outsideBound = true;
        document.addEventListener('click', (event) => {
            if (!event.target.closest('[data-notif-wrap]')) {
                document.querySelectorAll('[data-notif-wrap].open').forEach((el) => el.classList.remove('open'));
            }
        });
    }

    load(false);
    pollId = setInterval(() => {
        if (document.visibilityState === 'visible') load(true);
    }, 90000);
}
