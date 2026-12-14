/* ==========================================================================
   فايبر تك — شاشة الدخول والتسجيل
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    logoImg,
    toast,
    setBusy,
    emit,
} from '../core.js';

let mode = null;

function brandPlate(plateCls, imgCls) {
    return `<div class="brand-plate ${plateCls}">${logoImg(imgCls)}</div>`;
}

function themeButton() {
    return `<button class="icon-btn bordered" type="button" data-theme-toggle title="تبديل المظهر">
        ${icon(state.theme === 'dark' ? 'sun' : 'moon', 18)}
    </button>`;
}

function authBrand() {
    const company = esc(state.settings.company_name || 'فايبر تك');
    return `
        <aside class="auth-brand">
            <svg class="auth-lines" viewBox="0 0 600 800" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                    <linearGradient id="authLine" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stop-color="#22d3ee" stop-opacity=".5"/>
                        <stop offset="1" stop-color="#6366f1" stop-opacity="0"/>
                    </linearGradient>
                </defs>
                <path d="M-20 150 C150 60 280 260 420 180 S620 120 720 210" fill="none" stroke="url(#authLine)" stroke-width="1.4"/>
                <path d="M-20 420 C140 330 300 520 430 430 S600 360 720 470" fill="none" stroke="url(#authLine)" stroke-width="1.2"/>
                <path d="M-20 640 C180 560 300 720 460 640 S640 590 760 680" fill="none" stroke="url(#authLine)" stroke-width="1"/>
            </svg>

            <div class="brand-row">
                ${brandPlate('auth-brand-plate', 'auth-brand-img')}
            </div>

            <div class="auth-hero">
                <h1>نظّم مهام فريقك<br>وتابع الإنجاز <span class="grad">لحظة بلحظة</span></h1>
                <p>منصة متكاملة لإدارة مشاريع ومهام فريق ${company}. أسند المهام، تابع نسب الإنجاز، وأرسل التذكيرات عبر واتساب بضغطة واحدة.</p>
                <div class="auth-features">
                    <div class="feat"><span class="fi">${icon('tasks', 15)}</span> مهام واضحة لكل عضو مع نسب إنجاز دقيقة</div>
                    <div class="feat"><span class="fi">${icon('repeat', 15)}</span> مهام متكررة يوميًا وشهريًا تعمل تلقائيًا</div>
                    <div class="feat"><span class="fi">${icon('whatsapp', 15)}</span> إشعارات واتساب جاهزة بضغطة واحدة</div>
                </div>
                <div class="auth-mock">
                    <div class="mock-copy">
                        <strong>إنجاز الفريق هذا الأسبوع</strong>
                        <span>نمو مستمر في المهام المكتملة</span>
                        <div class="mini-bars">
                            <i style="height:38%"></i><i style="height:56%"></i><i style="height:44%"></i>
                            <i style="height:72%"></i><i style="height:64%"></i><i style="height:88%"></i><i style="height:100%"></i>
                        </div>
                    </div>
                    <div class="ring" style="width:74px;height:74px">
                        <svg width="74" height="74" viewBox="0 0 74 74">
                            <circle cx="37" cy="37" r="30" fill="none" stroke="rgba(148,163,184,.18)" stroke-width="9"/>
                            <circle cx="37" cy="37" r="30" fill="none" stroke="#22d3ee" stroke-width="9"
                                stroke-linecap="round" stroke-dasharray="188.5" stroke-dashoffset="47.1"
                                transform="rotate(-90 37 37)"/>
                        </svg>
                        <div class="ring-text"><strong style="color:#e2e8f0;font-size:17px">75%</strong><span>إنجاز</span></div>
                    </div>
                </div>
            </div>

            <div class="brand-foot">
                <span>© ${new Date().getFullYear()} ${company}</span>
                <span>نظام إدارة المهام</span>
            </div>
        </aside>`;
}

function passwordField(id, label, autocomplete) {
    return `
        <div class="field">
            <label for="${id}">${label}</label>
            <div class="input-wrap">
                ${icon('lock', 15)}
                <input class="input" id="${id}" name="password" type="password" required
                    minlength="6" autocomplete="${autocomplete}" placeholder="••••••••">
                <button class="peek" type="button" data-peek="${id}" aria-label="إظهار كلمة المرور">
                    ${icon('eye', 16)}
                </button>
            </div>
        </div>`;
}

function loginForm() {
    return `
        <form id="authForm" autocomplete="on">
            <div class="field">
                <label for="loginEmail">البريد الإلكتروني</label>
                <div class="input-wrap">
                    ${icon('mail', 15)}
                    <input class="input" id="loginEmail" name="email" type="email" required
                        autocomplete="username" placeholder="name@company.com" dir="ltr">
                </div>
            </div>
            ${passwordField('loginPassword', 'كلمة المرور', 'current-password')}
            <label class="remember-line">
                <input type="checkbox" name="remember" checked>
                <span>${icon('clock', 13)} إبقاء تسجيل الدخول لمدة شهرين على هذا الجهاز</span>
            </label>
            <div class="auth-error" id="authError" role="alert"></div>
            <button class="btn btn-primary btn-lg btn-block" type="submit">
                ${icon('log-out', 17)} تسجيل الدخول
            </button>
        </form>
        ${state.settings.allow_registration && !state.firstRun ? `
            <div class="switch-line">ليس لديك حساب؟ <button type="button" id="switchMode">إنشاء حساب جديد</button></div>` : ''}`;
}

function registerForm() {
    return `
        <form id="authForm" autocomplete="on">
            <div class="form-grid">
                <div class="field full">
                    <label for="regName">الاسم الكامل</label>
                    <div class="input-wrap">
                        ${icon('user', 15)}
                        <input class="input" id="regName" name="name" required maxlength="100"
                            autocomplete="name" placeholder="مثال: محمد الأحمد">
                    </div>
                </div>
                <div class="field full">
                    <label for="regEmail">البريد الإلكتروني</label>
                    <div class="input-wrap">
                        ${icon('mail', 15)}
                        <input class="input" id="regEmail" name="email" type="email" required
                            autocomplete="email" placeholder="name@company.com" dir="ltr">
                    </div>
                </div>
                <div class="field">
                    <label for="regPhone">رقم واتساب</label>
                    <div class="input-wrap">
                        ${icon('phone', 15)}
                        <input class="input" id="regPhone" name="phone" maxlength="30"
                            autocomplete="tel" placeholder="05xxxxxxxx" dir="ltr">
                    </div>
                </div>
                <div class="field">
                    <label for="regJob">المسمى الوظيفي</label>
                    <input class="input" id="regJob" name="job_title" maxlength="100"
                        placeholder="مثال: فني ألياف بصرية">
                </div>
                <div class="field">
                    <label for="regPassword">كلمة المرور</label>
                    <div class="input-wrap">
                        ${icon('lock', 15)}
                        <input class="input" id="regPassword" name="password" type="password" required
                            minlength="6" autocomplete="new-password" placeholder="6 أحرف على الأقل">
                        <button class="peek" type="button" data-peek="regPassword" aria-label="إظهار كلمة المرور">
                            ${icon('eye', 16)}
                        </button>
                    </div>
                </div>
                <div class="field">
                    <label for="regConfirm">تأكيد كلمة المرور</label>
                    <div class="input-wrap">
                        ${icon('lock', 15)}
                        <input class="input" id="regConfirm" name="confirm" type="password" required
                            minlength="6" autocomplete="new-password" placeholder="أعد كتابة كلمة المرور">
                        <button class="peek" type="button" data-peek="regConfirm" aria-label="إظهار كلمة المرور">
                            ${icon('eye', 16)}
                        </button>
                    </div>
                </div>
            </div>
            <div class="auth-error" id="authError" role="alert"></div>
            <button class="btn btn-primary btn-lg btn-block" type="submit">
                ${icon(state.firstRun ? 'sparkles' : 'user-plus', 17)}
                ${state.firstRun ? 'إنشاء حساب المدير' : 'إنشاء الحساب'}
            </button>
        </form>
        ${!state.firstRun ? `
            <div class="switch-line">لديك حساب بالفعل؟ <button type="button" id="switchMode">تسجيل الدخول</button></div>` : ''}`;
}

/* --------------------------------------------------------------------------
   العرض الرئيسي
   -------------------------------------------------------------------------- */

export function renderAuth(root) {
    const canRegister = state.firstRun || state.settings.allow_registration;

    if (!canRegister) mode = 'login';
    if (mode === null || (mode === 'register' && !canRegister)) {
        mode = state.firstRun ? 'register' : 'login';
    }

    const company = esc(state.settings.company_name || 'فايبر تك');
    const isRegister = mode === 'register';

    let alert = '';
    if (state.firstRun) {
        alert = `<div class="auth-alert">
            ${icon('sparkles', 16)}
            <div>مرحبًا بك في نظام <strong>${company}</strong>! لا يوجد حساب مدير بعد. أنشئ الحساب الأول لتبدأ إدارة الفريق والمهام.</div>
        </div>`;
    } else if (!state.settings.allow_registration) {
        alert = `<div class="auth-alert warn">
            ${icon('info', 16)}
            <div>التسجيل الذاتي مغلق حاليًا. تواصل مع مدير الشركة لإنشاء حسابك أو لإعادة تفعيل التسجيل.</div>
        </div>`;
    }

    root.innerHTML = `
        <div class="auth">
            ${authBrand()}
            <section class="auth-panel">
                <div class="auth-card">
                    <div class="row" style="justify-content:flex-end;margin-bottom:8px">${themeButton()}</div>
                    <div class="mobile-brand">
                        ${brandPlate('mobile-brand-plate', 'mobile-brand-img')}
                    </div>
                    <h2>${isRegister ? (state.firstRun ? 'ابدأ إعداد النظام' : 'إنشاء حساب جديد') : 'تسجيل الدخول'}</h2>
                    <p class="sub">${isRegister
                        ? (state.firstRun ? 'الحساب الأول يصبح مدير النظام تلقائيًا.' : 'سجّل بياناتك ليظهر لك مدير الشركة مهامك.')
                        : 'أدخل بياناتك للوصول إلى مهامك ومشاريعك.'}</p>

                    ${alert}
                    ${isRegister ? registerForm() : loginForm()}

                    <div class="auth-foot">
                        © ${new Date().getFullYear()} ${company} — جميع الحقوق محفوظة
                    </div>
                </div>
            </section>
        </div>`;

    bindAuth(root);
}

function bindAuth(root) {
    const form = root.querySelector('#authForm');
    if (!form) return;

    form.querySelectorAll('[data-peek]').forEach((button) => {
        button.addEventListener('click', () => {
            const input = root.querySelector('#' + button.dataset.peek);
            if (!input) return;
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.innerHTML = icon(show ? 'eye-off' : 'eye', 16);
            button.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
        });
    });

    const switchBtn = root.querySelector('#switchMode');
    if (switchBtn) {
        switchBtn.addEventListener('click', () => {
            mode = mode === 'login' ? 'register' : 'login';
            renderAuth(root);
        });
    }

    const errorBox = root.querySelector('#authError');
    const showError = (message) => {
        if (!errorBox) return;
        errorBox.innerHTML = `${icon('alert', 15)}<span>${esc(message)}</span>`;
        errorBox.classList.add('show');
    };

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const isRegister = mode === 'register';
        const submitBtn = form.querySelector('button[type="submit"]');
        const data = {};

        form.querySelectorAll('input[name]').forEach((input) => {
            data[input.name] = input.type === 'checkbox' ? input.checked : input.value.trim();
        });

        if (!data.email) {
            showError('يرجى إدخال البريد الإلكتروني.');
            return;
        }
        if (!data.password) {
            showError('يرجى إدخال كلمة المرور.');
            return;
        }

        if (isRegister) {
            if (!data.name || data.name.length < 2) {
                showError('يرجى إدخال الاسم الكامل.');
                return;
            }
            if (data.password.length < 6) {
                showError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
                return;
            }
            if (data.password !== data.confirm) {
                showError('كلمتا المرور غير متطابقتين.');
                return;
            }
            delete data.confirm;
        }

        setBusy(submitBtn, true, isRegister ? 'جارٍ إنشاء الحساب...' : 'جارٍ الدخول...');
        try {
            const result = await api(isRegister ? 'register' : 'login', data);
            state.user = result.user;
            state.csrf = result.csrf || state.csrf;
            if (result.settings) state.settings = result.settings;
            state.firstRun = false;
            mode = null;
            toast(isRegister
                ? (result.is_admin ? 'تم إنشاء حساب المدير. أهلاً بك!' : 'تم إنشاء حسابك بنجاح. أهلاً بك!')
                : `مرحبًا ${String(result.user?.name || '').split(' ')[0] || 'بعودتك'}!`);
            emit('ft:changed');
        } catch (error) {
            showError(error.message);
            setBusy(submitBtn, false);
        }
    });
}

export function resetAuthMode() {
    mode = null;
}
