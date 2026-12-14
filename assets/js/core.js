/* ==========================================================================
   فايبر تك — النواة: الحالة، الاتصال بالخادم، والمساعدات
   ========================================================================== */

const boot = window.__BOOT__ || {};

export const state = {
    user: boot.user || null,
    csrf: boot.csrf || '',
    settings: boot.settings || {},
    firstRun: !!boot.firstRun,
    version: boot.version || '1.0.0',
    route: 'dashboard',
    routeId: null,
    params: new URLSearchParams(),
    theme: 'light',
};

/* --------------------------------------------------------------------------
   الاتصال بالخادم
   -------------------------------------------------------------------------- */

export class ApiError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

export async function api(action, data = {}) {
    let res;
    try {
        res = await fetch(`api.php?action=${encodeURIComponent(action)}`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'X-CSRF-Token': state.csrf,
            },
            body: JSON.stringify(data || {}),
        });
    } catch (e) {
        throw new ApiError('تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.', 0);
    }

    let json = null;
    try {
        json = await res.json();
    } catch (e) {
        throw new ApiError('استجابة غير صالحة من الخادم.', res.status);
    }

    if (!res.ok || !json || json.ok === false) {
        const message = (json && json.error) || 'حدث خطأ غير متوقع. حاول مرة أخرى.';
        if (res.status === 401 && state.user) {
            state.user = null;
            window.dispatchEvent(new Event('ft:unauthorized'));
        }
        throw new ApiError(message, res.status);
    }
    return json.data;
}

/* --------------------------------------------------------------------------
   أدوات عامة
   -------------------------------------------------------------------------- */

export function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function debounce(fn, wait = 300) {
    let t = null;
    return (...args) => {
        clearTimeout(t);
        t = setTimeout(() => fn(...args), wait);
    };
}

export function emit(name, detail = null) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function navigate(path, replace = false) {
    const hash = '#/' + String(path).replace(/^#?\/?/, '');
    if (location.hash === hash) {
        emit('ft:changed');
        return;
    }
    if (replace) {
        history.replaceState(null, '', hash);
        emit('ft:changed');
    } else {
        location.hash = hash;
    }
}

export function initials(name = '') {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2);
    return (parts[0][0] || '') + (parts[1][0] || '');
}

export function avatar(user, size = 'md', extra = '') {
    const name = typeof user === 'string' ? user : (user && user.name) || 'عضو';
    const color = (user && (user.avatar_color || user.color)) || '#06b6d4';
    return `<span class="avatar ${size} ${extra}" style="background:${esc(color)}" title="${esc(name)}">${esc(initials(name))}</span>`;
}

export function avatarStack(users, max = 4) {
    const list = Array.isArray(users) ? users : [];
    const shown = list.slice(0, max);
    const more = list.length - shown.length;
    return `<span class="avatar-stack">${shown.map((u) => avatar(u, 'sm')).join('')}${more > 0 ? `<span class="avatar sm more" title="${more} عضو آخر">+${more}</span>` : ''}</span>`;
}

export function taskWord(n) {
    if (n === 1) return 'مهمة';
    if (n === 2) return 'مهمتان';
    if (n >= 3 && n <= 10) return 'مهام';
    return 'مهمة';
}

function arabicPlural(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${few}`;
    return many;
}

/* --------------------------------------------------------------------------
   الأيقونات
   -------------------------------------------------------------------------- */

const ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    tasks: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    'check-circle': '<circle cx="12" cy="12" r="10"/><path d="m8.5 12 2.4 2.4 4.6-4.8"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    'log-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    'trending-up': '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    circle: '<circle cx="12" cy="12" r="9"/>',
    play: '<path d="m8 5 12 7-12 7z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.5 0 10 7 10 7a17.2 17.2 0 0 1-2.16 3.19"/><path d="M6.61 6.61A17.3 17.3 0 0 0 2 11s3.5 7 10 7a9.7 9.7 0 0 0 5.39-1.61"/>',
    'arrow-left': '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    'arrow-right': '<path d="M5 12h14M12 5l7 7-7 7"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    zap: '<path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z"/>',
    building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z"/>',
    sparkles: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    'bell-ring': '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/><path d="M2 8a9 9 0 0 1 2-6M22 8a9 9 0 0 0-2-6"/>',
    command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 0-6H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3Z"/>',
    'map-pin': '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
    'chevron-up': '<path d="m18 15-6-6-6 6"/>',
    cable: '<path d="M17 21v-4a3 3 0 0 0-3-3h-4a3 3 0 0 1-3-3V7"/><rect x="14" y="17" width="6" height="4" rx="1"/><rect x="4" y="3" width="6" height="4" rx="1"/><path d="M7 7v2a3 3 0 0 0 3 3h4a3 3 0 0 1 3 3v2"/>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><path d="M12 20h.01"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2-2Z"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2M7.8 16.2a6 6 0 0 1 0-8.5M16.2 7.8a6 6 0 0 1 0 8.5"/>',
    'plus-circle': '<circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8"/>',
    'calendar-plus': '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4"/>',
    'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    whatsapp: '<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>',
};

export function icon(name, size = 18, cls = '') {
    const body = ICONS[name];
    if (!body) return '';
    if (name === 'whatsapp') {
        return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;
    }
    return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function logoSvg(size = 30) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
        <defs><linearGradient id="ftLogoGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7e2dad"/><stop offset=".55" stop-color="#a35acd"/><stop offset="1" stop-color="#cc84f5"/></linearGradient></defs>
        <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#ftLogoGrad)"/>
        <path d="M20 44V22h9c5.5 0 9 3.4 9 8.2 0 4.9-3.5 8.3-9 8.3h-3.8V44" fill="none" stroke="#fff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M38 42c4.6 0 7.5-3.6 7.5-8.8S42.6 24 38 24" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3.4" stroke-linecap="round"/>
        <circle cx="46" cy="18" r="3.2" fill="#fff"/>
    </svg>`;
}

/* الشعار الرسمي الكامل (PNG شفاف) — يُحدَّث كاشه تلقائيًا مع إصدار التطبيق */
export function logoImg(cls = '') {
    const src = `assets/img/logo-full.png?v=${encodeURIComponent(state.version)}`;
    const alt = esc(state.settings.company_name || 'فايبر تك');
    return `<img class="brand-logo${cls ? ' ' + cls : ''}" src="${src}" alt="${alt}"
        width="1012" height="415" decoding="async" draggable="false">`;
}

/* --------------------------------------------------------------------------
   الحالات والوسوم
   -------------------------------------------------------------------------- */

export const STATUS_META = {
    pending: { label: 'قيد الانتظار', cls: 'badge-pending', dot: 'pending', tone: '#94a3b8' },
    in_progress: { label: 'جاري التنفيذ', cls: 'badge-progress', dot: 'progress', tone: '#6366f1' },
    done: { label: 'مكتملة', cls: 'badge-done', dot: 'done', tone: '#10b981' },
};

export const PRIORITY_META = {
    low: { label: 'منخفضة', cls: 'badge-low', color: '#64748b' },
    medium: { label: 'متوسطة', cls: 'badge-medium', color: '#0ea5e9' },
    high: { label: 'عالية', cls: 'badge-high', color: '#f59e0b' },
    urgent: { label: 'عاجلة', cls: 'badge-urgent', color: '#ef4444' },
};

export const RECURRENCE_META = {
    none: { label: 'بدون تكرار' },
    daily: { label: 'يوميًا' },
    weekly: { label: 'أسبوعيًا' },
    biweekly: { label: 'كل أسبوعين' },
    monthly: { label: 'شهريًا' },
    quarterly: { label: 'كل 3 أشهر' },
    yearly: { label: 'سنويًا' },
};

export const ROLE_META = {
    owner: { label: 'المسؤول', cls: 'badge-owner', tone: '#f59e0b', icon: 'shield' },
    admin: { label: 'مدير النظام', cls: 'badge-admin', tone: '#8b5cf6', icon: 'shield' },
    employee: { label: 'عضو فريق', cls: 'badge-brand', tone: '#06b6d4', icon: 'user' },
};

export const CAP_META = {
    'users.manage': { label: 'إدارة الأعضاء', desc: 'إضافة وتعديل الأعضاء والأدوار', icon: 'users' },
    'projects.manage': { label: 'إدارة المشاريع', desc: 'إنشاء وتعديل المشاريع والتحكم بظهورها', icon: 'folder' },
    'tasks.manage': { label: 'إدارة مهام الفريق', desc: 'إنشاء وتعديل وحذف مهام أي عضو', icon: 'tasks' },
    'settings.manage': { label: 'الإعدادات والمفاتيح', desc: 'إعدادات النظام ومفاتيح API', icon: 'settings' },
};

export const CAP_DEFAULTS = {
    owner: Object.keys(CAP_META),
    admin: Object.keys(CAP_META),
    employee: [],
};

export function canDo(capability) {
    if (!state.user) return false;
    return (state.user.permissions || []).includes(capability);
}

export function roleMeta(role) {
    return ROLE_META[role] || ROLE_META.employee;
}

export function roleBadge(role) {
    const meta = roleMeta(role);
    return `<span class="badge ${meta.cls}">${meta.label}</span>`;
}

export const PROJECT_STATUS_META = {
    active: { label: 'نشط', color: '#10b981' },
    paused: { label: 'متوقف مؤقتًا', color: '#f59e0b' },
    completed: { label: 'مكتمل', color: '#6366f1' },
};

export function statusBadge(status) {
    const meta = STATUS_META[status] || STATUS_META.pending;
    return `<span class="badge ${meta.cls}"><span class="dot"></span>${meta.label}</span>`;
}

export function priorityBadge(priority) {
    const meta = PRIORITY_META[priority] || PRIORITY_META.medium;
    return `<span class="badge ${meta.cls}">${icon('flag', 11)} ${meta.label}</span>`;
}

export function dueMeta(task) {
    const due = task && task.due_date;
    if (!due) return { label: 'بدون موعد', cls: 'none' };
    const diff = dayDiff(due);
    const done = task.status === 'done';
    if (done) return { label: fmtDate(due), cls: 'none' };
    if (diff === 0) return { label: 'اليوم', cls: 'today' };
    if (diff === 1) return { label: 'غدًا', cls: 'soon' };
    if (diff === -1) return { label: 'متأخر يوم', cls: 'overdue' };
    if (diff < 0) return { label: `متأخر ${Math.abs(diff)} ${arabicPlural(Math.abs(diff), 'يوم', 'يومين', 'أيام', 'يومًا')}`, cls: 'overdue' };
    const label = fmtDate(due, { year: new Date().getFullYear() !== Number(due.slice(0, 4)) });
    return { label, cls: diff <= 7 ? 'soon' : 'none' };
}

export function dueBadge(task) {
    const meta = dueMeta(task);
    return `<span class="due ${meta.cls}">${icon('calendar', 11)} ${esc(meta.label)}</span>`;
}

/* --------------------------------------------------------------------------
   التواريخ
   -------------------------------------------------------------------------- */

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export { AR_MONTHS, AR_DAYS };

export function monthLabel(year, month) {
    return `${AR_MONTHS[month]} ${year}`;
}

export function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(dateStr, days) {
    const d = parseYmd(dateStr);
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseYmd(ymd) {
    const [y, m, d] = String(ymd).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}

export function dayDiff(ymd) {
    const today = parseYmd(todayStr());
    const target = parseYmd(ymd);
    const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const b = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
    return Math.round((b - a) / 86400000);
}

export function fmtDate(ymd, opts = {}) {
    if (!ymd) return 'بدون موعد';
    const d = parseYmd(ymd);
    if (Number.isNaN(d.getTime())) return String(ymd);
    let out = `${d.getDate()} ${AR_MONTHS[d.getMonth()]}`;
    if (opts.year) out += ` ${d.getFullYear()}`;
    if (opts.weekday) out = `${AR_DAYS[d.getDay()]} ${out}`;
    return out;
}

export function fullToday() {
    const d = new Date();
    return `${AR_DAYS[d.getDay()]}، ${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function timeAgo(datetime) {
    if (!datetime) return '';
    const then = new Date(String(datetime).replace(' ', 'T'));
    if (Number.isNaN(then.getTime())) return String(datetime);
    const diff = Math.floor((Date.now() - then.getTime()) / 1000);
    if (diff < 45) return 'الآن';
    if (diff < 3600) {
        const n = Math.floor(diff / 60);
        return `قبل ${n} ${arabicPlural(n, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')}`;
    }
    if (diff < 86400) {
        const n = Math.floor(diff / 3600);
        return `قبل ${n} ${arabicPlural(n, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
    }
    if (diff < 86400 * 7) {
        const n = Math.floor(diff / 86400);
        return `قبل ${n} ${arabicPlural(n, 'يوم', 'يومين', 'أيام', 'يومًا')}`;
    }
    const d = then;
    return `${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function clockTime(datetime) {
    if (!datetime) return '';
    const d = new Date(String(datetime).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return '';
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'م' : 'ص';
    const hh = h % 12 === 0 ? 12 : h % 12;
    return `${hh}:${m} ${suffix}`;
}

/* --------------------------------------------------------------------------
   واجهة المستخدم: تنبيهات، نوافذ، تأكيدات
   -------------------------------------------------------------------------- */

export function toast(message, type = 'success') {
    let stack = qs('.toast-stack');
    if (!stack) {
        stack = document.createElement('div');
        stack.className = 'toast-stack';
        document.body.appendChild(stack);
    }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const icoName = type === 'error' ? 'alert' : type === 'info' ? 'info' : type === 'warn' ? 'alert' : 'check-circle';
    el.innerHTML = `<span class="toast-ico">${icon(icoName, 17)}</span><div class="toast-text">${esc(message)}</div><button class="toast-close" type="button" aria-label="إغلاق">${icon('x', 14)}</button>`;
    stack.appendChild(el);
    const remove = () => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(8px)';
        el.style.transition = 'opacity .2s, transform .2s';
        setTimeout(() => el.remove(), 220);
    };
    el.querySelector('.toast-close').addEventListener('click', remove);
    setTimeout(remove, 4600);
}

const modalStack = [];

export function openModal(options = {}) {
    const {
        title = '',
        subtitle = '',
        body = '',
        footer = '',
        size = '',
        onMount = null,
        onClose = null,
        closeOnBackdrop = true,
    } = options;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
        <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
            <div class="modal-head">
                <div>
                    <h3>${title}</h3>
                    ${subtitle ? `<div class="modal-sub">${subtitle}</div>` : ''}
                </div>
                <button class="modal-close" type="button" aria-label="إغلاق">${icon('x', 18)}</button>
            </div>
            <div class="modal-body">${body}</div>
            ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
        </div>`;
    document.body.appendChild(backdrop);
    document.body.style.overflow = 'hidden';

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        const idx = modalStack.indexOf(entry);
        if (idx >= 0) modalStack.splice(idx, 1);
        document.removeEventListener('keydown', onKey);
        backdrop.style.opacity = '0';
        backdrop.style.transition = 'opacity .15s';
        setTimeout(() => {
            backdrop.remove();
            if (!modalStack.length) document.body.style.overflow = '';
            if (typeof onClose === 'function') onClose();
        }, 150);
    };

    const onKey = (e) => {
        if (e.key === 'Escape' && modalStack[modalStack.length - 1] === entry) {
            e.preventDefault();
            close();
        }
    };

    const entry = { backdrop, close };
    backdrop.querySelector('.modal-close').addEventListener('click', close);
    if (closeOnBackdrop) {
        backdrop.addEventListener('mousedown', (e) => {
            if (e.target === backdrop) close();
        });
    }
    document.addEventListener('keydown', onKey);
    modalStack.push(entry);

    const api = {
        el: backdrop,
        modal: backdrop.querySelector('.modal'),
        body: backdrop.querySelector('.modal-body'),
        footer: backdrop.querySelector('.modal-foot'),
        close,
    };
    if (typeof onMount === 'function') {
        requestAnimationFrame(() => onMount(api));
    }
    return api;
}

export function confirmDialog(options = {}) {
    const {
        title = 'تأكيد العملية',
        message = 'هل أنت متأكد؟',
        confirmText = 'تأكيد',
        cancelText = 'إلغاء',
        danger = false,
    } = options;

    return new Promise((resolve) => {
        let answered = false;
        const modal = openModal({
            title,
            size: 'narrow',
            body: `<p style="font-size:13px;line-height:1.8;color:var(--text-soft)">${esc(message)}</p>`,
            footer: `<button class="btn btn-outline" data-cancel type="button">${esc(cancelText)}</button>
                     <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm type="button">${esc(confirmText)}</button>`,
            onClose: () => {
                if (!answered) resolve(false);
            },
        });
        modal.el.querySelector('[data-cancel]').addEventListener('click', () => {
            answered = true;
            modal.close();
            resolve(false);
        });
        modal.el.querySelector('[data-confirm]').addEventListener('click', () => {
            answered = true;
            modal.close();
            resolve(true);
        });
    });
}

export function ring(percent, size = 118, stroke = 10, caption = 'إنجاز') {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - value / 100);
    return `<div class="ring" style="width:${size}px;height:${size}px">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
            <defs>
                <linearGradient id="ftRingGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#6366f1"/>
                </linearGradient>
            </defs>
            <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke-width="${stroke}"/>
            <circle class="ring-fill" cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke-width="${stroke}"
                stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"/>
        </svg>
        <div class="ring-text"><strong>${value}%</strong><span>${esc(caption)}</span></div>
    </div>`;
}

export function progressBar(percent, cls = '') {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    return `<div class="bar ${cls}"><span style="width:${value}%"></span></div>`;
}

export function emptyState(iconName, title, text = '', action = '') {
    return `<div class="empty">
        <div class="empty-ico">${icon(iconName, 24)}</div>
        <strong>${esc(title)}</strong>
        ${text ? `<p>${esc(text)}</p>` : ''}
        ${action}
    </div>`;
}

export function formValues(form) {
    const data = {};
    const fd = new FormData(form);
    for (const [key, value] of fd.entries()) {
        if (key.endsWith('[]')) {
            const k = key.slice(0, -2);
            if (!Array.isArray(data[k])) data[k] = [];
            data[k].push(value);
        } else if (Object.prototype.hasOwnProperty.call(data, key)) {
            if (!Array.isArray(data[key])) data[key] = [data[key]];
            data[key].push(value);
        } else {
            data[key] = value;
        }
    }
    qsa('input[type="checkbox"][name]', form).forEach((cb) => {
        if (cb.name.endsWith('[]')) return;
        data[cb.name] = cb.checked;
    });
    return data;
}

export function setBusy(button, busy = true, busyText = null) {
    if (!button) return;
    if (busy) {
        button.dataset.originalHtml = button.innerHTML;
        button.disabled = true;
        button.innerHTML = `<span class="btn-spinner"></span>${busyText || 'جارٍ الحفظ...'}`;
    } else {
        button.disabled = false;
        if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
    }
}

export function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand('copy');
    } finally {
        ta.remove();
    }
    return Promise.resolve();
}

export function greeting() {
    const h = new Date().getHours();
    if (h < 12) return 'صباح الخير';
    if (h < 17) return 'مساء الخير';
    return 'مساء الخير';
}

export function activityInfo(activity) {
    const meta = activity.meta || {};
    const who = `<strong>${esc(activity.user_name)}</strong>`;
    const title = meta.title ? `«${esc(meta.title)}»` : 'مهمة';
    const name = meta.name ? `«${esc(meta.name)}»` : 'عضو';
    switch (activity.action) {
        case 'auth.login':
            return { icon: 'user', tone: '', html: `${who} سجّل الدخول إلى النظام` };
        case 'auth.logout':
            return { icon: 'log-out', tone: '', html: `${who} خرج من النظام` };
        case 'auth.register':
            return { icon: 'user-plus', tone: 'brand', html: `${who} انضم إلى الفريق` };
        case 'auth.password':
            return { icon: 'lock', tone: '', html: `${who} غيّر كلمة المرور` };
        case 'system.setup':
            return { icon: 'sparkles', tone: 'brand', html: `${who} أنشأ حساب المدير وبدأ استخدام النظام` };
        case 'user.created':
            return { icon: 'user-plus', tone: 'brand', html: `${who} أضاف عضوًا جديدًا ${name}` };
        case 'user.updated':
            return { icon: 'edit', tone: '', html: `${who} حدّث بيانات العضو ${name}` };
        case 'user.deleted':
            return { icon: 'trash', tone: '', html: `${who} حذف العضو ${name}` };
        case 'project.created':
            return { icon: 'folder', tone: 'brand', html: `${who} أنشأ مشروع ${name}` };
        case 'project.updated':
            return { icon: 'edit', tone: '', html: `${who} حدّث مشروع ${name}` };
        case 'project.access':
            return { icon: 'shield', tone: '', html: `${who} حدّث من يرى مشروع ${name}${meta.members !== undefined ? ` (${meta.members} عضو)` : ''}` };
        case 'project.deleted':
            return { icon: 'trash', tone: '', html: `${who} حذف مشروع ${name}` };
        case 'task.created':
            return { icon: 'tasks', tone: 'brand', html: `${who} أنشأ مهمة ${title}` };
        case 'task.updated':
            return { icon: 'edit', tone: '', html: `${who} عدّل مهمة ${title}` };
        case 'task.assigned':
            return { icon: 'user-plus', tone: '', html: `${who} أسند مهمة ${title}` };
        case 'task.completed':
            return { icon: 'check-circle', tone: 'good', html: `${who} أكمل مهمة ${title}` };
        case 'task.status':
            return { icon: 'repeat', tone: '', html: `${who} غيّر حالة مهمة ${title}` };
        case 'task.deleted':
            return { icon: 'trash', tone: '', html: `${who} حذف مهمة ${title}` };
        case 'task.note':
            return { icon: 'clipboard', tone: '', html: `${who} حدّث ملاحظة مهمة ${title}` };
        case 'task.inquiry':
            return { icon: 'message', tone: '', html: `${who} أرسل استفسارًا على ${title}` };
        case 'task.suggestion':
            return { icon: 'sparkles', tone: 'brand', html: `${who} أضاف اقتراحًا على ${title}` };
        case 'suggestion.accepted':
            return { icon: 'check-circle', tone: 'good', html: `${who} قبِل اقتراحًا على ${title}` };
        case 'suggestion.rejected':
            return { icon: 'x', tone: '', html: `${who} رفض اقتراحًا على ${title}` };
        case 'comment.added':
            return { icon: 'message', tone: '', html: `${who} علّق على ${title}` };
        case 'wa.sent':
            return { icon: 'whatsapp', tone: 'good', html: `${who} أرسل مهامًا عبر واتساب` };
        case 'settings.updated':
            return { icon: 'settings', tone: '', html: `${who} حدّث إعدادات النظام` };
        case 'data.exported':
            return { icon: 'download', tone: '', html: `${who} صدّر نسخة احتياطية من البيانات` };
        default:
            return { icon: 'info', tone: '', html: `${who} نفّذ عملية في النظام` };
    }
}

/* --------------------------------------------------------------------------
   الوضع الليلي
   -------------------------------------------------------------------------- */

export function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    try {
        localStorage.setItem('ft-theme', state.theme);
    } catch (e) { /* تجاهل */ }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#05020c' : '#f6f0fd');
}

export function initTheme() {
    let theme = 'dark';
    try {
        theme = localStorage.getItem('ft-theme') || 'dark';
    } catch (e) { /* تجاهل */ }
    applyTheme(theme);
}

export function isAdmin() {
    return !!state.user && (state.user.role === 'admin' || state.user.role === 'owner');
}

export function isOwner() {
    return !!state.user && state.user.role === 'owner';
}

export function canManageTask(task) {
    return !!state.user && (isAdmin() || (task && Number(task.assignee_id) === Number(state.user.id)));
}
