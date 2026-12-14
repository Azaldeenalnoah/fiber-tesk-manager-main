/* ==========================================================================
   فايبر تك — إعدادات النظام
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    formValues,
    setBusy,
    toast,
    emit,
    todayStr,
    isAdmin,
    canDo,
    copyText,
    confirmDialog,
    timeAgo,
    fmtDate,
} from '../core.js';

const TIMEZONES = [
    ['Asia/Riyadh', 'الرياض'],
    ['Asia/Aden', 'عدن'],
    ['Asia/Dubai', 'دبي'],
    ['Asia/Kuwait', 'الكويت'],
    ['Asia/Qatar', 'قطر'],
    ['Asia/Bahrain', 'البحرين'],
    ['Asia/Muscat', 'مسقط'],
    ['Asia/Baghdad', 'بغداد'],
    ['Asia/Amman', 'عمّان'],
    ['Asia/Beirut', 'بيروت'],
    ['Asia/Damascus', 'دمشق'],
    ['Asia/Gaza', 'غزة'],
    ['Asia/Hebron', 'الخليل'],
    ['Asia/Cairo', 'القاهرة'],
    ['Africa/Khartoum', 'الخرطوم'],
    ['Africa/Casablanca', 'الدار البيضاء'],
    ['Africa/Algiers', 'الجزائر'],
    ['Africa/Tunis', 'تونس'],
    ['Africa/Tripoli', 'طرابلس'],
    ['Europe/Istanbul', 'إسطنبول'],
    ['UTC', 'UTC'],
];

function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} بايت`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} كيلوبايت`;
    return `${(value / (1024 * 1024)).toFixed(2)} ميجابايت`;
}

function options(items, selected) {
    return items.map(([value, label]) => (
        `<option value="${esc(value)}"${String(selected) === String(value) ? ' selected' : ''}>${esc(label)}</option>`
    )).join('');
}

function infoItem(label, value) {
    return `<div class="info-item"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
}

/* --------------------------------------------------------------------------
   مفاتيح API وخادم MCP
   -------------------------------------------------------------------------- */

async function mountApiTokens(root) {
    const box = root.querySelector('#apiTokensBox');
    if (!box) return;

    let data;
    try {
        data = await api('tokens.list');
    } catch (error) {
        box.innerHTML = `<div class="field-hint">${esc(error.message)}</div>`;
        return;
    }

    let tokens = data.tokens || [];
    let revealed = null;
    const mcpUrl = data.mcp_url || `${location.origin}/mcp.php`;
    const apiUrl = data.api_url || `${location.origin}/api.php`;

    const revealHtml = () => {
        if (!revealed) return '';
        return `<div class="token-reveal">
            <strong>${icon('alert', 13)} انسخ المفتاح الآن — لن يظهر مرة أخرى</strong>
            <div class="row" style="gap:8px;flex-wrap:wrap">
                <code dir="ltr">${esc(revealed)}</code>
                <button class="btn btn-outline btn-sm" type="button" data-copy="${esc(revealed)}">${icon('copy', 13)} نسخ</button>
            </div>
        </div>`;
    };

    const render = () => {
        box.innerHTML = `
            <div class="token-endpoints">
                <div class="token-endpoint">
                    <span>MCP</span><code dir="ltr">${esc(mcpUrl)}</code>
                    <button class="icon-btn" type="button" data-copy="${esc(mcpUrl)}" title="نسخ الرابط">${icon('copy', 13)}</button>
                </div>
                <div class="token-endpoint">
                    <span>API</span><code dir="ltr">${esc(apiUrl)}</code>
                    <button class="icon-btn" type="button" data-copy="${esc(apiUrl)}" title="نسخ الرابط">${icon('copy', 13)}</button>
                </div>
            </div>
            <div class="token-create">
                <input class="input" id="tokenName" maxlength="80" placeholder="اسم المفتاح (مثال: MCP OpenCode)">
                <select class="select" id="tokenExpiry" aria-label="مدة المفتاح">
                    <option value="">بدون انتهاء</option>
                    <option value="30">30 يومًا</option>
                    <option value="90">90 يومًا</option>
                    <option value="365">سنة</option>
                </select>
                <button class="btn btn-primary btn-sm" type="button" data-token-create>${icon('plus', 14)} إنشاء مفتاح</button>
            </div>
            <div id="tokenReveal">${revealHtml()}</div>
            <div class="token-list">
                ${tokens.length ? tokens.map((token) => `
                    <div class="token-row ${token.revoked ? 'is-revoked' : ''}">
                        <span class="token-ico">${icon('lock', 14)}</span>
                        <div class="token-main">
                            <strong>${esc(token.name)}</strong>
                            <small dir="ltr">${esc(token.prefix)}…</small>
                            <small>${token.revoked
                                ? 'ملغى'
                                : (token.last_used_at ? `آخر استخدام ${esc(timeAgo(token.last_used_at))}` : 'لم يُستخدم بعد')}
                                ${token.expires_at ? ` · ينتهي ${esc(fmtDate(String(token.expires_at).slice(0, 10), { year: true }))}` : ''}
                            </small>
                        </div>
                        ${token.revoked ? '' : `<button class="btn btn-outline btn-sm" type="button" data-token-revoke="${token.id}">${icon('trash', 13)} إلغاء</button>`}
                    </div>`).join('')
                    : '<div class="field-hint">لا توجد مفاتيح بعد. أنشئ مفتاحًا لربط MCP أو أي تكامل خارجي.</div>'}
            </div>
            <div class="field-hint mt-1">
                المفتاح يُعرض مرة واحدة فقط. أرسله في الترويسة:
                <code dir="ltr">Authorization: Bearer ftk_...</code>
            </div>`;
    };
    render();

    box.addEventListener('click', async (event) => {
        const copy = event.target.closest('[data-copy]');
        if (copy) {
            await copyText(copy.dataset.copy || '');
            toast('تم النسخ.');
            return;
        }

        const createBtn = event.target.closest('[data-token-create]');
        if (createBtn) {
            const name = (box.querySelector('#tokenName')?.value || '').trim() || 'مفتاح API';
            const days = box.querySelector('#tokenExpiry')?.value;
            setBusy(createBtn, true, '');
            try {
                const created = await api('tokens.create', {
                    name,
                    expires_in_days: days ? Number(days) : null,
                });
                revealed = created.token;
                tokens = (await api('tokens.list')).tokens || [];
                render();
                toast('تم إنشاء المفتاح. انسخه الآن قبل أن يختفي.');
            } catch (error) {
                setBusy(createBtn, false);
                toast(error.message, 'error');
            }
            return;
        }

        const revokeBtn = event.target.closest('[data-token-revoke]');
        if (revokeBtn) {
            const id = Number(revokeBtn.dataset.tokenRevoke);
            const target = tokens.find((token) => Number(token.id) === id);
            const ok = await confirmDialog({
                title: 'إلغاء مفتاح API',
                message: `سيتوقف عمل «${target?.name || 'المفتاح'}» فورًا. هل تريد المتابعة؟`,
                confirmText: 'إلغاء المفتاح',
                danger: true,
            });
            if (!ok) return;
            try {
                await api('tokens.revoke', { id });
                tokens = (await api('tokens.list')).tokens || [];
                render();
                toast('تم إلغاء المفتاح.');
            } catch (error) {
                toast(error.message, 'error');
            }
        }
    });
}

export async function renderSettings(root) {
    if (!canDo('settings.manage')) {
        root.innerHTML = `<div class="error-page">
            <div class="code">403</div>
            <h2>لا تملك صلاحية الوصول</h2>
            <p>إعدادات النظام متاحة لمن يملك صلاحية الإعدادات.</p>
            <button class="btn btn-primary mt-2" type="button" data-go="dashboard">${icon('arrow-right', 15)} العودة للوحة التحكم</button>
        </div>`;
        return;
    }

    root.innerHTML = `
        <div class="skeleton" style="height:44px;width:220px;margin-bottom:20px"></div>
        <div class="settings-grid">
            <div class="settings-main">
                ${[...Array(3)].map(() => '<div class="skeleton sk-card" style="height:230px"></div>').join('')}
            </div>
            <div class="settings-side">
                ${[...Array(2)].map(() => '<div class="skeleton sk-card" style="height:180px"></div>').join('')}
            </div>
        </div>`;

    let data;
    try {
        data = await api('settings.get');
    } catch (error) {
        root.innerHTML = `<div class="error-page">
            <div class="code">!</div>
            <h2>تعذر تحميل الإعدادات</h2>
            <p>${esc(error.message)}</p>
            <button class="btn btn-primary mt-2" type="button" data-go="dashboard">${icon('arrow-right', 15)} العودة</button>
        </div>`;
        return;
    }

    const s = data.settings || {};
    const info = data.info || {};
    const registrationOn = s.allow_registration === '1' || s.allow_registration === true;
    const cloudOn = s.wa_mode === 'cloud';
    const siteUrl = state.settings.site_url || s.site_url || location.origin;

    root.innerHTML = `
        <div class="page-head">
            <div>
                <div class="eyebrow">${icon('settings', 12)} تفضيلات النظام</div>
                <h1>الإعدادات</h1>
                <p>اضبط بيانات الشركة، التسجيل، وإعدادات واتساب والنسخ الاحتياطي.</p>
            </div>
            <div class="head-actions">
                <button class="btn btn-primary" type="button" data-save-settings>
                    ${icon('check', 16)}<span>حفظ الإعدادات</span>
                </button>
            </div>
        </div>

        <div class="settings-grid">
            <div class="settings-main">
                <form id="settingsForm" autocomplete="off">
                    <section class="card settings-section mb-2">
                        <h3>${icon('building', 16)} بيانات الشركة</h3>
                        <div class="sec-desc">تظهر هذه البيانات في واجهة الدخول، القائمة الجانبية، ورسائل واتساب.</div>
                        <div class="form-grid">
                            <div class="field">
                                <label for="setCompany">اسم الشركة <span class="req">*</span></label>
                                <input class="input" id="setCompany" name="company_name" maxlength="120" required
                                    value="${esc(s.company_name || '')}" placeholder="فايبر تك">
                            </div>
                            <div class="field">
                                <label for="setTagline">الوصف المختصر</label>
                                <input class="input" id="setTagline" name="company_tagline" maxlength="160"
                                    value="${esc(s.company_tagline || '')}" placeholder="حلول الألياف البصرية والشبكات">
                            </div>
                            <div class="field">
                                <label for="setCountry">مفتاح الدولة</label>
                                <input class="input" id="setCountry" name="country_code" maxlength="4" dir="ltr"
                                    value="${esc(s.country_code || '966')}" placeholder="966">
                                <div class="field-hint">يستخدم لتوحيد أرقام واتساب (مثال: 966).</div>
                            </div>
                            <div class="field">
                                <label for="setTimezone">المنطقة الزمنية</label>
                                <select class="select" id="setTimezone" name="timezone">
                                    ${options(TIMEZONES, s.timezone || 'Asia/Riyadh')}
                                </select>
                                <div class="field-hint">تؤثر على المواعيد وتواريخ الاستحقاق.</div>
                            </div>
                            <div class="field full">
                                <label for="setSiteUrl">رابط النظام</label>
                                <input class="input" id="setSiteUrl" name="site_url" dir="ltr" maxlength="190"
                                    value="${esc(s.site_url || '')}" placeholder="https://tasks.example.com">
                                <div class="field-hint">اتركه فارغًا للكشف التلقائي. ${esc(siteUrl)}</div>
                            </div>
                        </div>
                    </section>

                    <section class="card settings-section mb-2">
                        <h3>${icon('user-plus', 16)} التسجيل والانضمام</h3>
                        <div class="sec-desc">تحكم في إمكانية إنشاء الأعضاء لحساباتهم بأنفسهم من شاشة الدخول.</div>
                        <div class="switch-row">
                            <div class="switch-copy">
                                <strong>السماح بالتسجيل الذاتي</strong>
                                <span>عند الإيقاف، يمكن للمدير فقط إضافة أعضاء جدد من صفحة الفريق.</span>
                            </div>
                            <button type="button" class="switch ${registrationOn ? 'on' : ''}"
                                data-reg-switch aria-pressed="${registrationOn ? 'true' : 'false'}"
                                aria-label="السماح بالتسجيل الذاتي"></button>
                        </div>
                    </section>

                    <section class="card settings-section">
                        <h3>${icon('whatsapp', 16)} إرسال المهام عبر واتساب</h3>
                        <div class="sec-desc">
                            الوضع الافتراضي «روابط واتساب» مجاني ويعمل بدون أي إعداد. الإرسال المباشر يتطلب حساب WhatsApp Business API.
                        </div>
                        <div class="wa-note">
                            <strong>${icon('info', 13)} طريقة العمل</strong>
                            <ol>
                                <li>وضع الروابط: يفتح واتساب برسالة جاهزة لكل عضو، وأنت تضغط إرسال بنفسك.</li>
                                <li>وضع الإرسال المباشر: يرسل النظام الرسائل من الخادم دفعة واحدة بعد ضبط البيانات أدناه.</li>
                            </ol>
                        </div>
                        <div class="form-grid mt-2">
                            <div class="field">
                                <label for="setWaMode">طريقة الإرسال</label>
                                <select class="select" id="setWaMode" name="wa_mode">
                                    <option value="link"${!cloudOn ? ' selected' : ''}>روابط واتساب (مجاني)</option>
                                    <option value="cloud"${cloudOn ? ' selected' : ''}>WhatsApp Cloud API (مباشر)</option>
                                </select>
                            </div>
                            <div class="field">
                                <label for="setWaVersion">إصدار Graph API</label>
                                <input class="input" id="setWaVersion" name="wa_api_version" dir="ltr" maxlength="12"
                                    value="${esc(s.wa_api_version || 'v21.0')}" placeholder="v21.0">
                            </div>
                            <div class="field">
                                <label for="setWaPhoneId">Phone Number ID</label>
                                <input class="input" id="setWaPhoneId" name="wa_phone_id" dir="ltr" maxlength="60"
                                    value="${esc(s.wa_phone_id || '')}" placeholder="123456789012345">
                            </div>
                            <div class="field">
                                <label for="setWaToken">Access Token</label>
                                <input class="input" id="setWaToken" name="wa_token" type="password" dir="ltr"
                                    value="${esc(s.wa_token || '')}" autocomplete="off" placeholder="EAAG...">
                                <div class="field-hint">يبقى محفوظًا على الخادم ولا يظهر للأعضاء.</div>
                            </div>
                            <div class="field">
                                <label for="setWaTemplate">اسم القالب (اختياري)</label>
                                <input class="input" id="setWaTemplate" name="wa_template" dir="ltr" maxlength="120"
                                    value="${esc(s.wa_template || '')}" placeholder="task_notification">
                                <div class="field-hint">اتركه فارغًا لإرسال رسالة نصية عادية.</div>
                            </div>
                            <div class="field">
                                <label for="setWaLang">لغة القالب</label>
                                <input class="input" id="setWaLang" name="wa_template_lang" dir="ltr" maxlength="12"
                                    value="${esc(s.wa_template_lang || 'ar')}" placeholder="ar">
                            </div>
                        </div>

                        <div class="test-row">
                            <div class="field">
                                <label for="waTestPhone">رقم تجريبي</label>
                                <input class="input" id="waTestPhone" dir="ltr" maxlength="30"
                                    placeholder="05xxxxxxxx" value="${esc(state.user?.phone || '')}">
                            </div>
                            <button class="btn btn-outline" type="button" data-wa-test>
                                ${icon('send', 15)} إرسال رسالة تجريبية
                            </button>
                        </div>
                        <div class="field-hint mt-1">يتطلب حفظ بيانات Cloud API أولًا. يعمل فقط عند تفعيل الإرسال المباشر.</div>
                    </section>
                </form>
            </div>

            <aside class="settings-side">
                <section class="card settings-section">
                    <h3>${icon('bell', 16)} تذكيرات تلقائية (بريد + واتساب)</h3>
                        <div class="sec-desc">
                            إرسال تذكيرات تلقائية للمهام قيد الانتظار/المتأخرة. يتطلب إعداد cron job على الخادم (cPanel → Cron Jobs).
                        </div>
                        <div class="form-grid mt-2">
                            <div class="field full">
                                <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
                                    <input type="checkbox" name="auto_remind_enabled" ${s.auto_remind_enabled === '1' ? 'checked' : ''} style="width:18px;height:18px">
                                    <span><strong>تفعيل التذكيرات التلقائية</strong></span>
                                </label>
                            </div>
                            <div class="field">
                                <label for="setRemindDays">تذكير قبل (أيام)</label>
                                <input class="input" id="setRemindDays" name="auto_remind_days" type="number" min="0" max="14"
                                    value="${esc(s.auto_remind_days || '1')}" placeholder="1">
                            </div>
                            <div class="field">
                                <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
                                    <input type="checkbox" name="auto_remind_overdue" ${s.auto_remind_overdue === '1' ? 'checked' : ''} style="width:18px;height:18px">
                                    <span><strong>تذكير بالمتأخرة</strong></span>
                                </label>
                            </div>
                            <div class="field">
                                <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
                                    <input type="checkbox" name="auto_remind_email" ${s.auto_remind_email === '1' ? 'checked' : ''} style="width:18px;height:18px">
                                    <span><strong>إرسال بالبريد</strong></span>
                                </label>
                            </div>
                            <div class="field">
                                <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
                                    <input type="checkbox" name="auto_remind_whatsapp" ${s.auto_remind_whatsapp === '1' ? 'checked' : ''} style="width:18px;height:18px">
                                    <span><strong>إرسال عبر واتساب</strong></span>
                                </label>
                            </div>
                            <div class="field full">
                                <label for="setCronToken">رمز cron (سري)</label>
                                <input class="input" id="setCronToken" name="cron_token" dir="ltr" maxlength="64"
                                    value="${esc(s.cron_token || '')}" placeholder="token">
                                <div class="field-hint">
                                    رابط Cron: <code dir="ltr">${esc((state.settings.site_url || location.origin) + '/cron.php?token=' + (s.cron_token || ''))}</code><br>
                                    cPanel (كل 15 دقيقة): <code dir="ltr">*/15 * * * * curl -s "URL" >/dev/null 2>&1</code>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section class="card settings-section">
                        <h3>${icon('database', 16)} معلومات النظام</h3>
                    <div class="sec-desc">بيانات التشخيص الحالية للخادم وقاعدة البيانات.</div>
                    <div class="info-grid">
                        ${infoItem('الإصدار', info.version || state.version)}
                        ${infoItem('PHP', info.php || '—')}
                        ${infoItem('SQLite', info.sqlite || '—')}
                        ${infoItem('حجم القاعدة', formatBytes(info.db_size))}
                        ${infoItem('الأعضاء', String(info.users ?? '—'))}
                        ${infoItem('المشاريع', String(info.projects ?? '—'))}
                        ${infoItem('المهام', String(info.tasks ?? '—'))}
                        ${infoItem('وقت الخادم', info.server_time || '—')}
                    </div>
                </section>

                <section class="card settings-section">
                    <h3>${icon('download', 16)} النسخ الاحتياطي</h3>
                    <div class="sec-desc">نزّل نسخة كاملة بصيغة JSON من الأعضاء والمشاريع والمهام والإعدادات (بدون رمز واتساب).</div>
                    <button class="btn btn-outline btn-block" type="button" data-export>
                        ${icon('download', 15)} تصدير نسخة احتياطية
                    </button>
                    <div class="field-hint mt-1">احتفظ بنسخة دورية من قاعدة البيانات قبل أي تحديث.</div>
                </section>

                <section class="card settings-section">
                    <h3>${icon('zap', 16)} API و MCP</h3>
                    <div class="sec-desc">مفاتيح وصول دائمة لخادم MCP والتكاملات الخارجية (n8n، وكلاء AI). المفتاح يعمل بهوية من أنشأه.</div>
                    <div id="apiTokensBox"><div class="skeleton" style="height:120px;border-radius:12px"></div></div>
                </section>

                <section class="card settings-section">
                    <h3>${icon('shield', 16)} حفظ التغييرات</h3>
                    <div class="sec-desc">لن تُطبَّق التعديلات إلا بعد الضغط على حفظ.</div>
                    <button class="btn btn-primary btn-block" type="button" data-save-settings>
                        ${icon('check', 15)} حفظ الإعدادات
                    </button>
                </section>
            </aside>
        </div>`;

    mountApiTokens(root);

    const formEl = root.querySelector('#settingsForm');
    const regSwitch = root.querySelector('[data-reg-switch]');

    regSwitch?.addEventListener('click', () => {
        const on = !regSwitch.classList.contains('on');
        regSwitch.classList.toggle('on', on);
        regSwitch.setAttribute('aria-pressed', String(on));
    });

    const save = async (button) => {
        const payload = formValues(formEl);
        payload.allow_registration = regSwitch?.classList.contains('on') || false;
        if (!payload.company_name || String(payload.company_name).trim().length < 2) {
            toast('يرجى إدخال اسم الشركة.', 'warn');
            formEl.querySelector('[name="company_name"]')?.focus();
            return;
        }

        setBusy(button, true);
        try {
            const result = await api('settings.save', payload);
            const saved = result.settings || {};
            state.settings = {
                ...state.settings,
                company_name: saved.company_name || payload.company_name,
                company_tagline: saved.company_tagline || '',
                country_code: saved.country_code || payload.country_code,
                timezone: saved.timezone || payload.timezone,
                allow_registration: saved.allow_registration === '1' || saved.allow_registration === true,
                wa_mode: saved.wa_mode || payload.wa_mode,
                site_url: state.settings.site_url,
            };
            toast('تم حفظ الإعدادات بنجاح.');
            emit('ft:changed');
        } catch (error) {
            setBusy(button, false);
            toast(error.message, 'error');
        }
    };

    root.querySelectorAll('[data-save-settings]').forEach((button) => {
        button.addEventListener('click', () => save(button));
    });

    formEl.addEventListener('submit', (event) => {
        event.preventDefault();
        save(root.querySelector('[data-save-settings]'));
    });

    const testBtn = root.querySelector('[data-wa-test]');
    testBtn?.addEventListener('click', async () => {
        const phone = root.querySelector('#waTestPhone')?.value.trim() || '';
        if (!phone) {
            toast('يرجى إدخال رقم هاتف للتجربة.', 'warn');
            return;
        }
        setBusy(testBtn, true, 'جارٍ الإرسال...');
        try {
            await api('whatsapp.test', { phone });
            toast('تم إرسال الرسالة التجريبية بنجاح.');
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            setBusy(testBtn, false);
        }
    });

    const exportBtn = root.querySelector('[data-export]');
    exportBtn?.addEventListener('click', async () => {
        setBusy(exportBtn, true, 'جارٍ التصدير...');
        try {
            const payload = await api('export');
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `fibertech-backup-${todayStr()}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            toast('تم تصدير النسخة الاحتياطية.');
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            setBusy(exportBtn, false);
        }
    });
}
