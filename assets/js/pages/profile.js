/* ==========================================================================
   فايبر تك — الملف الشخصي
   ========================================================================== */

import {
    state,
    api,
    esc,
    icon,
    avatar,
    fmtDate,
    toast,
    setBusy,
    emit,
    isAdmin,
    roleMeta,
} from '../core.js';

function roleLabel(role) {
    return roleMeta(role).label;
}

function stat(value, label) {
    return `<div class="mstat"><b>${Number(value) || 0}</b><span>${esc(label)}</span></div>`;
}

export async function renderProfile(root) {
    const user = state.user;
    if (!user) return;

    root.innerHTML = `
        <div class="profile-grid">
            <div class="skeleton sk-card" style="height:340px"></div>
            <div class="settings-main">
                <div class="skeleton sk-card" style="height:210px"></div>
                <div class="skeleton sk-card" style="height:230px"></div>
            </div>
        </div>`;

    let stats = null;
    try {
        if (isAdmin()) {
            const data = await api('users.list');
            const me = (data.users || []).find((item) => Number(item.id) === Number(user.id));
            stats = me?.stats || null;
        } else {
            const data = await api('dashboard');
            stats = data.stats || null;
        }
    } catch (error) {
        stats = null;
    }

    const info = stats || { total: 0, done: 0, overdue: 0, percent: 0 };
    const created = user.created_at
        ? fmtDate(String(user.created_at).slice(0, 10), { year: true })
        : '—';

    root.innerHTML = `
        <div class="page-head">
            <div>
                <div class="eyebrow">${icon('user', 12)} حسابي</div>
                <h1>الملف الشخصي</h1>
                <p>حدّث بياناتك الشخصية وكلمة المرور الخاصة بحسابك.</p>
            </div>
        </div>

        <div class="profile-grid">
            <aside class="card profile-card">
                ${avatar(user, 'xl')}
                <h2>${esc(user.name)}</h2>
                <div class="p-role">${esc(user.job_title || roleLabel(user.role))} · ${esc(roleLabel(user.role))}</div>
                <div class="p-email">${esc(user.email || '—')}</div>
                ${user.phone ? `<div class="p-email" style="margin-top:4px">${esc(user.phone)}</div>` : ''}

                <div class="profile-stats">
                    ${stat(info.total, 'المهام')}
                    ${stat(info.done, 'مكتملة')}
                    ${stat(info.overdue, 'متأخرة')}
                </div>

                <div class="info-grid mt-2" style="grid-template-columns:1fr">
                    <div class="info-item"><span>نسبة الإنجاز</span><strong>${Number(info.percent) || 0}%</strong></div>
                    <div class="info-item"><span>عضو منذ</span><strong>${esc(created)}</strong></div>
                </div>
            </aside>

            <div class="settings-main">
                <section class="card settings-section">
                    <h3>${icon('edit', 16)} البيانات الشخصية</h3>
                    <div class="sec-desc">اسمك ورقم واتسابك يظهران لمدير الشركة وأعضاء الفريق.</div>
                    <form id="profileForm" class="profile-form">
                        <div class="form-grid">
                            <div class="field">
                                <label for="prName">الاسم الكامل <span class="req">*</span></label>
                                <input class="input" id="prName" name="name" maxlength="100" required
                                    value="${esc(user.name || '')}" placeholder="الاسم الكامل">
                            </div>
                            <div class="field">
                                <label for="prJob">المسمى الوظيفي</label>
                                <input class="input" id="prJob" name="job_title" maxlength="100"
                                    value="${esc(user.job_title || '')}" placeholder="مثال: فني ألياف بصرية">
                            </div>
                            <div class="field">
                                <label for="prPhone">رقم واتساب</label>
                                <input class="input" id="prPhone" name="phone" maxlength="30" dir="ltr"
                                    value="${esc(user.phone || '')}" placeholder="05xxxxxxxx">
                                <div class="field-hint">يُستخدم لاستلام المهام عبر واتساب.</div>
                            </div>
                            <div class="field">
                                <label for="prEmail">البريد الإلكتروني</label>
                                <input class="input" id="prEmail" type="email" dir="ltr" disabled
                                    value="${esc(user.email || '')}">
                                <div class="field-hint">لا يمكن تغيير البريد من هنا. تواصل مع المدير.</div>
                            </div>
                        </div>
                        <div class="row" style="justify-content:flex-start">
                            <button class="btn btn-primary" type="submit" data-profile-save>
                                ${icon('check', 15)} حفظ البيانات
                            </button>
                        </div>
                    </form>
                </section>

                <section class="card settings-section">
                    <h3>${icon('lock', 16)} تغيير كلمة المرور</h3>
                    <div class="sec-desc">استخدم كلمة مرور قوية لا تقل عن 6 أحرف.</div>
                    <form id="passwordForm" class="profile-form" autocomplete="off">
                        <div class="form-grid">
                            <div class="field full">
                                <label for="pwCurrent">كلمة المرور الحالية <span class="req">*</span></label>
                                <input class="input" id="pwCurrent" name="current_password" type="password" required
                                    autocomplete="current-password" placeholder="••••••••">
                            </div>
                            <div class="field">
                                <label for="pwNew">كلمة المرور الجديدة <span class="req">*</span></label>
                                <input class="input" id="pwNew" name="new_password" type="password" required
                                    minlength="6" autocomplete="new-password" placeholder="6 أحرف على الأقل">
                            </div>
                            <div class="field">
                                <label for="pwConfirm">تأكيد كلمة المرور <span class="req">*</span></label>
                                <input class="input" id="pwConfirm" name="confirm_password" type="password" required
                                    minlength="6" autocomplete="new-password" placeholder="أعد كتابة كلمة المرور">
                            </div>
                        </div>
                        <div class="row" style="justify-content:flex-start">
                            <button class="btn btn-outline" type="submit" data-password-save>
                                ${icon('lock', 15)} تحديث كلمة المرور
                            </button>
                        </div>
                    </form>
                </section>
            </div>
        </div>`;

    const profileForm = root.querySelector('#profileForm');
    profileForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = profileForm.querySelector('[data-profile-save]');
        const name = profileForm.querySelector('[name="name"]').value.trim();
        const job = profileForm.querySelector('[name="job_title"]').value.trim();
        const phone = profileForm.querySelector('[name="phone"]').value.trim();

        if (name.length < 2) {
            toast('يرجى إدخال الاسم الكامل.', 'warn');
            profileForm.querySelector('[name="name"]').focus();
            return;
        }

        setBusy(button, true);
        try {
            const result = await api('profile.update', { name, job_title: job, phone });
            state.user = result.user;
            toast('تم تحديث بياناتك بنجاح.');
            emit('ft:changed');
        } catch (error) {
            setBusy(button, false);
            toast(error.message, 'error');
        }
    });

    const passwordForm = root.querySelector('#passwordForm');
    passwordForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = passwordForm.querySelector('[data-password-save]');
        const current = passwordForm.querySelector('[name="current_password"]').value;
        const next = passwordForm.querySelector('[name="new_password"]').value;
        const confirm = passwordForm.querySelector('[name="confirm_password"]').value;

        if (!current) {
            toast('يرجى إدخال كلمة المرور الحالية.', 'warn');
            return;
        }
        if (next.length < 6) {
            toast('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.', 'warn');
            return;
        }
        if (next !== confirm) {
            toast('كلمتا المرور الجديدتان غير متطابقتين.', 'warn');
            return;
        }

        setBusy(button, true);
        try {
            await api('profile.password', { current_password: current, new_password: next });
            passwordForm.reset();
            toast('تم تحديث كلمة المرور بنجاح.');
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            setBusy(button, false);
        }
    });
}
