<?php
/**
 * المصادقة والحساب الشخصي.
 */
declare(strict_types=1);

const AVATAR_COLORS = ['#06b6d4', '#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9'];

function action_me(): array
{
    $user = current_user();
    $userCount = (int) db()->query('SELECT COUNT(*) FROM users')->fetchColumn();
    return [
        'user'     => $user ? clean_user($user) : null,
        'csrf'     => csrf_token(),
        'settings' => public_settings(),
        'first_run'=> $userCount === 0,
        'version'  => APP_VERSION,
    ];
}

function action_login(): array
{
    if (current_user()) {
        return ['user' => clean_user(current_user()), 'csrf' => csrf_token()];
    }

    $now = time();
    $tries = array_values(array_filter(
        (array) ($_SESSION['login_tries'] ?? []),
        static fn ($t) => is_int($t) && $t > $now - 600
    ));
    if (count($tries) >= 8) {
        fail('محاولات تسجيل دخول كثيرة. حاول بعد عدة دقائق.', 429);
    }

    $body = request_body();
    $email = strtolower(input_str($body['email'] ?? ''));
    $password = (string) ($body['password'] ?? '');

    if ($email === '' || $password === '') {
        fail('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
    }

    $stmt = db()->prepare('SELECT * FROM users WHERE email = ?');
    $stmt->execute([$email]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        $tries[] = $now;
        $_SESSION['login_tries'] = $tries;
        fail('البريد الإلكتروني أو كلمة المرور غير صحيحة.', 401);
    }
    if ((int) $user['is_active'] !== 1) {
        fail('هذا الحساب موقوف. تواصل مع مدير النظام.', 403);
    }

    unset($_SESSION['login_tries']);
    session_regenerate_id(true);
    $_SESSION['uid'] = (int) $user['id'];
    $_SESSION['csrf'] = bin2hex(random_bytes(20));

    $remember = !array_key_exists('remember', $body) || filter_var($body['remember'], FILTER_VALIDATE_BOOLEAN);
    if ($remember) {
        issue_remember_token((int) $user['id']);
    } else {
        revoke_current_remember_token();
    }

    $up = db()->prepare('UPDATE users SET last_login_at = ? WHERE id = ?');
    $up->execute([now(), (int) $user['id']]);

    log_activity((int) $user['id'], 'auth.login', 'user', (int) $user['id']);

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([(int) $user['id']]);
    return [
        'user'     => clean_user($stmt->fetch()),
        'csrf'     => csrf_token(),
        'settings' => public_settings(),
    ];
}

function action_register(): array
{
    $body = request_body();
    $usersCount = (int) db()->query('SELECT COUNT(*) FROM users')->fetchColumn();
    $isFirst = $usersCount === 0;

    if (!$isFirst && setting('allow_registration') !== '1') {
        fail('التسجيل الذاتي مغلق حاليًا. تواصل مع مدير الشركة لإنشاء حسابك.', 403);
    }

    $name = input_str($body['name'] ?? '', 100);
    $email = strtolower(input_str($body['email'] ?? '', 190));
    $password = (string) ($body['password'] ?? '');
    $phone = input_str($body['phone'] ?? '', 30);
    $jobTitle = input_str($body['job_title'] ?? '', 100);

    if (function_exists('mb_strlen') ? mb_strlen($name) < 2 : strlen($name) < 2) {
        fail('يرجى إدخال الاسم الكامل.');
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('البريد الإلكتروني غير صحيح.');
    }
    if (strlen($password) < 6) {
        fail('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
    }

    $role = $isFirst ? 'admin' : 'employee';
    $color = AVATAR_COLORS[array_rand(AVATAR_COLORS)];

    try {
        $stmt = db()->prepare('INSERT INTO users (name, email, phone, password_hash, role, job_title, avatar_color, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)');
        $stmt->execute([
            $name,
            $email,
            normalize_phone($phone),
            password_hash($password, PASSWORD_DEFAULT),
            $role,
            $jobTitle,
            $color,
            now(),
        ]);
    } catch (PDOException $e) {
        if (str_contains($e->getMessage(), 'UNIQUE')) {
            fail('هذا البريد الإلكتروني مسجل بالفعل.', 409);
        }
        throw $e;
    }

    $id = (int) db()->lastInsertId();
    session_regenerate_id(true);
    $_SESSION['uid'] = $id;
    $_SESSION['csrf'] = bin2hex(random_bytes(20));

    log_activity($id, $isFirst ? 'system.setup' : 'auth.register', 'user', $id, ['name' => $name]);

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([$id]);
    return [
        'user'     => clean_user($stmt->fetch()),
        'csrf'     => csrf_token(),
        'settings' => public_settings(),
        'is_admin' => $role === 'admin',
    ];
}

function action_logout(): array
{
    $user = current_user();
    if ($user) {
        log_activity((int) $user['id'], 'auth.logout', 'user', (int) $user['id']);
    }
    revoke_current_remember_token();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], (bool) $params['secure'], (bool) $params['httponly']);
    }
    session_destroy();
    return ['ok' => true];
}

function action_profile_update(): array
{
    $user = require_user();
    $body = request_body();
    $name = input_str($body['name'] ?? '', 100);
    $phone = input_str($body['phone'] ?? '', 30);
    $jobTitle = input_str($body['job_title'] ?? '', 100);

    if (function_exists('mb_strlen') ? mb_strlen($name) < 2 : strlen($name) < 2) {
        fail('يرجى إدخال الاسم الكامل.');
    }

    $stmt = db()->prepare('UPDATE users SET name = ?, phone = ?, job_title = ? WHERE id = ?');
    $stmt->execute([$name, normalize_phone($phone), $jobTitle, (int) $user['id']]);

    $fresh = db()->prepare('SELECT * FROM users WHERE id = ?');
    $fresh->execute([(int) $user['id']]);
    return ['user' => clean_user($fresh->fetch())];
}

function action_profile_password(): array
{
    $user = require_user();
    $body = request_body();
    $current = (string) ($body['current_password'] ?? '');
    $new = (string) ($body['new_password'] ?? '');

    if (!password_verify($current, $user['password_hash'])) {
        fail('كلمة المرور الحالية غير صحيحة.');
    }
    if (strlen($new) < 6) {
        fail('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.');
    }

    $stmt = db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
    $stmt->execute([password_hash($new, PASSWORD_DEFAULT), (int) $user['id']]);
    revoke_user_remember_tokens((int) $user['id']);
    clear_remember_cookie();
    log_activity((int) $user['id'], 'auth.password', 'user', (int) $user['id']);
    return ['ok' => true];
}

function request_body(): array
{
    static $cached = null;
    static $generation = -1;
    $currentGeneration = (int) ($GLOBALS['FT_REQUEST_GEN'] ?? 0);
    if ($cached !== null && $generation === $currentGeneration) {
        return $cached;
    }
    // يسمح لخادم MCP بحقن وسائط الأداة بدل قراءة php://input.
    if (array_key_exists('FT_REQUEST_BODY', $GLOBALS)) {
        $cached = (array) $GLOBALS['FT_REQUEST_BODY'];
        $generation = $currentGeneration;
        return $cached;
    }
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        $cached = $_POST;
        $generation = $currentGeneration;
        return $cached;
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        fail('صيغة الطلب غير صحيحة.');
    }
    $cached = $decoded;
    $generation = $currentGeneration;
    return $cached;
}

function get_user_by_id(int $id): ?array
{
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    return $row ?: null;
}
