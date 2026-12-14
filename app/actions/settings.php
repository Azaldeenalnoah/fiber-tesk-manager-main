<?php
/**
 * الإعدادات، واتساب، والنسخ الاحتياطي.
 */
declare(strict_types=1);

function action_settings_get(): array
{
    require_cap('settings.manage');
    $all = settings_all(true);
    $all['wa_configured'] = wa_cloud_configured();
    if (($all['cron_token'] ?? '') === '') {
        $newToken = bin2hex(random_bytes(16));
        save_settings(['cron_token' => $newToken]);
        $all['cron_token'] = $newToken;
    }

    return [
        'settings' => $all,
        'info'     => [
            'version'    => APP_VERSION,
            'php'        => PHP_VERSION,
            'sqlite'     => (function (): string {
                try {
                    return (string) db()->query('SELECT sqlite_version()')->fetchColumn();
                } catch (Throwable $e) {
                    return 'غير معروف';
                }
            })(),
            'db_size'    => file_exists(DB_PATH) ? (int) filesize(DB_PATH) : 0,
            'users'      => (int) db()->query('SELECT COUNT(*) FROM users')->fetchColumn(),
            'tasks'      => (int) db()->query('SELECT COUNT(*) FROM tasks')->fetchColumn(),
            'projects'   => (int) db()->query('SELECT COUNT(*) FROM projects')->fetchColumn(),
            'server_time'=> now(),
        ],
    ];
}

function action_settings_save(): array
{
    $admin = require_cap('settings.manage');
    $body = request_body();

    $values = [];
    if (array_key_exists('company_name', $body)) {
        $name = input_str($body['company_name'], 120);
        if ($name === '') {
            fail('اسم الشركة مطلوب.');
        }
        $values['company_name'] = $name;
    }
    if (array_key_exists('company_tagline', $body)) {
        $values['company_tagline'] = input_str($body['company_tagline'], 160);
    }
    if (array_key_exists('country_code', $body)) {
        $cc = preg_replace('/\D+/', '', (string) $body['country_code']) ?? '';
        if ($cc === '' || strlen($cc) > 4) {
            fail('مفتاح الدولة يجب أن يتكون من أرقام فقط (مثال: 966).');
        }
        $values['country_code'] = $cc;
    }
    if (array_key_exists('timezone', $body)) {
        $values['timezone'] = valid_timezone((string) $body['timezone']);
    }
    if (array_key_exists('allow_registration', $body)) {
        $values['allow_registration'] = $body['allow_registration'] ? '1' : '0';
    }
    if (array_key_exists('site_url', $body)) {
        $url = trim((string) $body['site_url']);
        if ($url !== '' && !filter_var($url, FILTER_VALIDATE_URL)) {
            fail('رابط الموقع غير صحيح. اتركه فارغًا للكشف التلقائي.');
        }
        $values['site_url'] = rtrim($url, '/');
    }
    if (array_key_exists('wa_mode', $body)) {
        $values['wa_mode'] = ($body['wa_mode'] === 'cloud') ? 'cloud' : 'link';
    }
    if (array_key_exists('wa_phone_id', $body)) {
        $values['wa_phone_id'] = input_str($body['wa_phone_id'], 60);
    }
    if (array_key_exists('wa_token', $body)) {
        $values['wa_token'] = trim((string) $body['wa_token']);
    }
    if (array_key_exists('wa_template', $body)) {
        $values['wa_template'] = input_str($body['wa_template'], 120);
    }
    if (array_key_exists('wa_template_lang', $body)) {
        $values['wa_template_lang'] = input_str($body['wa_template_lang'], 12) ?: 'ar';
    }
    if (array_key_exists('wa_api_version', $body)) {
        $version = trim((string) $body['wa_api_version']);
        if ($version !== '' && !preg_match('/^v\d+\.\d+$/', $version)) {
            fail('إصدار Graph API غير صحيح (مثال: v21.0).');
        }
        $values['wa_api_version'] = $version ?: 'v21.0';
    }

    if (array_key_exists('auto_remind_enabled', $body)) {
        $values['auto_remind_enabled'] = $body['auto_remind_enabled'] ? '1' : '0';
    }
    if (array_key_exists('auto_remind_days', $body)) {
        $days = (int) $body['auto_remind_days'];
        if ($days < 0 || $days > 14) {
            fail('عدد أيام التذكير يجب أن يكون بين 0 و14.');
        }
        $values['auto_remind_days'] = (string) $days;
    }
    if (array_key_exists('auto_remind_overdue', $body)) {
        $values['auto_remind_overdue'] = $body['auto_remind_overdue'] ? '1' : '0';
    }
    if (array_key_exists('auto_remind_email', $body)) {
        $values['auto_remind_email'] = $body['auto_remind_email'] ? '1' : '0';
    }
    if (array_key_exists('auto_remind_whatsapp', $body)) {
        $values['auto_remind_whatsapp'] = $body['auto_remind_whatsapp'] ? '1' : '0';
    }
    if (array_key_exists('cron_token', $body)) {
        $token = trim((string) $body['cron_token']);
        if ($token !== '' && !preg_match('/^[a-f0-9]{16,64}$/i', $token)) {
            fail('رمز cron غير صالح.');
        }
        $values['cron_token'] = $token;
    }

    save_settings($values);
    log_activity((int) $admin['id'], 'settings.updated', 'settings', null, array_keys($values));

    return ['settings' => settings_all(true), 'wa_configured' => wa_cloud_configured()];
}

function action_whatsapp_prepare(): array
{
    require_cap('settings.manage');
    $body = request_body();
    $userIds = null;
    if (!empty($body['user_ids']) && is_array($body['user_ids'])) {
        $userIds = array_map('intval', $body['user_ids']);
    }
    $taskIds = null;
    if (!empty($body['task_ids']) && is_array($body['task_ids'])) {
        $taskIds = array_map('intval', $body['task_ids']);
    }

    return [
        'targets'          => wa_prepare_targets($userIds, $taskIds),
        'wa_mode'          => setting('wa_mode'),
        'wa_configured'    => wa_cloud_configured(),
    ];
}

function action_whatsapp_send(): array
{
    $admin = require_cap('settings.manage');
    $body = request_body();

    if (setting('wa_mode') !== 'cloud' || !wa_cloud_configured()) {
        fail('الإرسال المباشر غير مفعّل. فعّل وضع WhatsApp Cloud API من الإعدادات، أو استخدم روابط واتساب الجاهزة.');
    }

    $userIds = !empty($body['user_ids']) && is_array($body['user_ids']) ? array_map('intval', $body['user_ids']) : null;
    $taskIds = !empty($body['task_ids']) && is_array($body['task_ids']) ? array_map('intval', $body['task_ids']) : null;
    $targets = wa_prepare_targets($userIds, $taskIds);
    $results = [];

    foreach ($targets as $target) {
        if (!$target['has_phone']) {
            $results[] = [
                'user'  => $target['user'],
                'ok'    => false,
                'error' => 'لا يوجد رقم هاتف مسجل.',
            ];
            continue;
        }
        try {
            wa_send_cloud($target['phone'], $target['message']);
            $results[] = ['user' => $target['user'], 'ok' => true, 'error' => null];
            log_activity((int) $admin['id'], 'wa.sent', 'user', (int) $target['user']['id'], ['tasks' => $target['task_count']]);
        } catch (Throwable $e) {
            $results[] = ['user' => $target['user'], 'ok' => false, 'error' => $e->getMessage()];
        }
    }

    $sent = count(array_filter($results, static fn ($r) => $r['ok']));
    return ['results' => $results, 'sent' => $sent, 'failed' => count($results) - $sent];
}

function action_whatsapp_test(): array
{
    require_cap('settings.manage');
    $body = request_body();
    $phone = normalize_phone((string) ($body['phone'] ?? ''));
    if ($phone === '') {
        fail('يرجى إدخال رقم هاتف صحيح.');
    }
    if (!wa_cloud_configured()) {
        fail('أضف Phone Number ID و Access Token أولًا ثم احفظ الإعدادات.');
    }
    $message = trim((string) ($body['message'] ?? ''));
    if ($message === '') {
        $message = "✅ رسالة تجريبية من نظام *" . setting('company_name') . "*\nإعداد واتساب يعمل بنجاح.\n" . site_url();
    }
    $result = wa_send_cloud($phone, $message);
    return ['result' => $result];
}

function action_export(): array
{
    $admin = require_cap('settings.manage');

    $users = [];
    foreach (db()->query('SELECT * FROM users ORDER BY id')->fetchAll() as $row) {
        $users[] = clean_user($row);
    }
    $projects = db()->query('SELECT * FROM projects ORDER BY id')->fetchAll();
    $members = db()->query('SELECT * FROM project_members')->fetchAll();
    $tasks = db()->query('SELECT * FROM tasks ORDER BY id')->fetchAll();
    $comments = db()->query('SELECT * FROM comments ORDER BY id')->fetchAll();
    $activity = db()->query('SELECT * FROM activity ORDER BY id')->fetchAll();

    $settings = settings_all(true);
    unset($settings['wa_token']);

    log_activity((int) $admin['id'], 'data.exported', 'system', null);

    return [
        'exported_at' => now(),
        'app_version' => APP_VERSION,
        'company'     => setting('company_name'),
        'users'       => $users,
        'projects'    => $projects,
        'project_members' => $members,
        'tasks'       => $tasks,
        'comments'    => $comments,
        'activity'    => $activity,
        'settings'    => $settings,
    ];
}
