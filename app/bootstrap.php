<?php
/**
 * فايبر تك — نظام إدارة المهام
 * Bootstrap: الإعدادات، قاعدة البيانات، الجلسات، الصلاحيات، والمساعدات العامة.
 */
declare(strict_types=1);

define('APP_ROOT', dirname(__DIR__));
define('DATA_DIR', APP_ROOT . DIRECTORY_SEPARATOR . 'data');
define('DB_PATH', DATA_DIR . DIRECTORY_SEPARATOR . 'app.sqlite');
define('APP_VERSION', '1.11.1');

error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
if (!is_dir(DATA_DIR)) {
    @mkdir(DATA_DIR, 0775, true);
}
ini_set('error_log', DATA_DIR . DIRECTORY_SEPARATOR . 'php-error.log');

date_default_timezone_set('UTC');

/** استثناء يُترجم إلى رد JSON واضح للواجهة. */
class ApiException extends RuntimeException
{
    public function __construct(string $message, public int $status = 400)
    {
        parent::__construct($message);
    }
}

function fail(string $message, int $status = 400): void
{
    throw new ApiException($message, $status);
}

/* -------------------------------------------------------------------------- */
/*                                 قاعدة البيانات                              */
/* -------------------------------------------------------------------------- */

const SETTING_DEFAULTS = [
    'company_name'       => 'فايبر تك',
    'company_tagline'    => 'حلول الألياف البصرية والشبكات',
    'country_code'       => '966',
    'timezone'           => 'Asia/Riyadh',
    'allow_registration' => '1',
    'wa_mode'            => 'link',
    'wa_phone_id'        => '',
    'wa_token'           => '',
    'wa_template'        => '',
    'wa_template_lang'   => 'ar',
    'wa_api_version'     => 'v21.0',
    'site_url'           => '',
    'auto_remind_enabled'   => '0',
    'auto_remind_days'      => '1',
    'auto_remind_overdue'   => '1',
    'auto_remind_email'     => '1',
    'auto_remind_whatsapp'  => '0',
    'cron_token'            => '',
];

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $pdo = new PDO('sqlite:' . DB_PATH, null, null, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA busy_timeout = 5000');
    init_schema($pdo);
    return $pdo;
}

function init_schema(PDO $pdo): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone         TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'employee',
    permissions   TEXT NOT NULL DEFAULT '',
    job_title     TEXT NOT NULL DEFAULT '',
    avatar_color  TEXT NOT NULL DEFAULT '#06b6d4',
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    last_login_at TEXT
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS projects (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color       TEXT NOT NULL DEFAULT '#06b6d4',
    status      TEXT NOT NULL DEFAULT 'active',
    start_date  TEXT,
    end_date    TEXT,
    created_by  INTEGER,
    created_at  TEXT NOT NULL
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS project_members (
    project_id INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    PRIMARY KEY (project_id, user_id),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS tasks (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id      INTEGER,
    parent_id       INTEGER,
    title           TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    client_name     TEXT NOT NULL DEFAULT '',
    site_location   TEXT NOT NULL DEFAULT '',
    assignee_id     INTEGER,
    created_by      INTEGER,
    priority        TEXT NOT NULL DEFAULT 'medium',
    status          TEXT NOT NULL DEFAULT 'pending',
    due_date        TEXT,
    recurrence      TEXT NOT NULL DEFAULT 'none',
    series_id       TEXT,
    completed_at    TEXT,
    completed_by    INTEGER,
    completion_note TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    FOREIGN KEY (project_id)  REFERENCES projects(id) ON DELETE SET NULL,
    FOREIGN KEY (parent_id)   REFERENCES tasks(id)    ON DELETE SET NULL,
    FOREIGN KEY (assignee_id) REFERENCES users(id)    ON DELETE SET NULL
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS comments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id    INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'comment',
    target_user_id INTEGER,
    status     TEXT NOT NULL DEFAULT '',
    resolved_at TEXT,
    resolved_by INTEGER,
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS activity (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER,
    action     TEXT NOT NULL,
    entity     TEXT,
    entity_id  INTEGER,
    meta       TEXT,
    created_at TEXT NOT NULL
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS api_tokens (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    name         TEXT NOT NULL DEFAULT '',
    token_hash   TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL DEFAULT '',
    scopes       TEXT NOT NULL DEFAULT 'full',
    last_used_at TEXT,
    expires_at   TEXT,
    revoked_at   TEXT,
    created_at   TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
SQL);

    $pdo->exec(<<<'SQL'
CREATE TABLE IF NOT EXISTS remember_tokens (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL,
    selector       TEXT NOT NULL UNIQUE,
    validator_hash TEXT NOT NULL,
    expires_at     TEXT NOT NULL,
    last_used_at   TEXT,
    created_at     TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
SQL);

    $userColumns = [];
    foreach ($pdo->query('PRAGMA table_info(users)')->fetchAll() as $column) {
        $userColumns[(string) $column['name']] = true;
    }
    if (!isset($userColumns['permissions'])) {
        $pdo->exec("ALTER TABLE users ADD COLUMN permissions TEXT NOT NULL DEFAULT ''");
    }

    // ترقية قواعد البيانات القديمة: إضافة أعمدة العميل والموقع بدون فقدان البيانات.
    $columns = [];
    foreach ($pdo->query('PRAGMA table_info(tasks)')->fetchAll() as $column) {
        $columns[(string) $column['name']] = true;
    }
    if (!isset($columns['client_name'])) {
        $pdo->exec("ALTER TABLE tasks ADD COLUMN client_name TEXT NOT NULL DEFAULT ''");
    }
    if (!isset($columns['site_location'])) {
        $pdo->exec("ALTER TABLE tasks ADD COLUMN site_location TEXT NOT NULL DEFAULT ''");
    }
    if (!isset($columns['last_reminded_at'])) {
        $pdo->exec("ALTER TABLE tasks ADD COLUMN last_reminded_at TEXT");
    }
    // المهام الفرعية والملاحظات اليدوية (ترقية 1.5.0).
    if (!isset($columns['parent_id'])) {
        $pdo->exec('ALTER TABLE tasks ADD COLUMN parent_id INTEGER');
    }
    if (!isset($columns['note'])) {
        $pdo->exec("ALTER TABLE tasks ADD COLUMN note TEXT NOT NULL DEFAULT ''");
    }

    // الاستفسارات والاقتراحات على التعليقات (ترقية 1.7.0).
    $commentColumns = [];
    foreach ($pdo->query('PRAGMA table_info(comments)')->fetchAll() as $column) {
        $commentColumns[(string) $column['name']] = true;
    }
    if (!isset($commentColumns['kind'])) {
        $pdo->exec("ALTER TABLE comments ADD COLUMN kind TEXT NOT NULL DEFAULT 'comment'");
    }
    if (!isset($commentColumns['target_user_id'])) {
        $pdo->exec('ALTER TABLE comments ADD COLUMN target_user_id INTEGER');
    }
    if (!isset($commentColumns['status'])) {
        $pdo->exec("ALTER TABLE comments ADD COLUMN status TEXT NOT NULL DEFAULT ''");
    }
    if (!isset($commentColumns['resolved_at'])) {
        $pdo->exec('ALTER TABLE comments ADD COLUMN resolved_at TEXT');
    }
    if (!isset($commentColumns['resolved_by'])) {
        $pdo->exec('ALTER TABLE comments ADD COLUMN resolved_by INTEGER');
    }

    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_comments_task   ON comments(task_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_comments_kind   ON comments(kind, status)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_user_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_api_tokens_hash ON api_tokens(token_hash)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_remember_user   ON remember_tokens(user_id)');

    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_tasks_parent   ON tasks(parent_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_tasks_status   ON tasks(status)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_tasks_due      ON tasks(due_date)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_tasks_project  ON tasks(project_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_tasks_series   ON tasks(series_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_activity_time  ON activity(created_at)');

    $stmt = $pdo->prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    foreach (SETTING_DEFAULTS as $key => $value) {
        $stmt->execute([$key, $value]);
    }

    // حماية مجلد البيانات على خوادم Apache
    $htaccess = DATA_DIR . DIRECTORY_SEPARATOR . '.htaccess';
    if (!file_exists($htaccess)) {
        @file_put_contents(
            $htaccess,
            "<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n" .
            "<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n"
        );
    }
}

/* -------------------------------------------------------------------------- */
/*                                  الإعدادات                                  */
/* -------------------------------------------------------------------------- */

function settings_all(bool $fresh = false): array
{
    static $cache = null;
    if ($cache !== null && !$fresh) {
        return $cache;
    }
    $rows = db()->query('SELECT key, value FROM settings')->fetchAll();
    $out = SETTING_DEFAULTS;
    foreach ($rows as $row) {
        $out[$row['key']] = $row['value'];
    }
    $cache = $out;
    return $out;
}

function setting(string $key, string $default = ''): string
{
    $all = settings_all();
    return array_key_exists($key, $all) ? (string) $all[$key] : $default;
}

function save_settings(array $values): void
{
    $stmt = db()->prepare('INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    foreach ($values as $key => $value) {
        if (!array_key_exists($key, SETTING_DEFAULTS)) {
            continue;
        }
        $stmt->execute([$key, (string) $value]);
    }
    settings_all(true);
}

function valid_timezone(string $tz): string
{
    static $allowed = [
        'Asia/Riyadh', 'Asia/Aden', 'Asia/Dubai', 'Asia/Kuwait', 'Asia/Qatar',
        'Asia/Bahrain', 'Asia/Muscat', 'Asia/Baghdad', 'Asia/Amman',
        'Asia/Beirut', 'Asia/Damascus', 'Asia/Gaza', 'Asia/Hebron',
        'Asia/Cairo', 'Africa/Khartoum', 'Africa/Casablanca', 'Africa/Algiers',
        'Africa/Tunis', 'Africa/Tripoli', 'Europe/Istanbul', 'UTC',
    ];
    return in_array($tz, $allowed, true) ? $tz : 'Asia/Riyadh';
}

/* -------------------------------------------------------------------------- */
/*                                   الجلسة                                    */
/* -------------------------------------------------------------------------- */

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || (($_SERVER['SERVER_PORT'] ?? '') === '443');
    session_name('FT_SESSION');
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure'   => $secure,
    ]);
    session_start();
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(20));
    }
    return (string) $_SESSION['csrf'];
}

function csrf_check(): void
{
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['_csrf'] ?? '');
    if (!is_string($token) || $token === '' || !hash_equals(csrf_token(), $token)) {
        fail('انتهت صلاحية الجلسة، يرجى تحديث الصفحة والمحاولة مجددًا.', 419);
    }
}

/* -------------------------------------------------------------------------- */
/*                              المستخدم والصلاحيات                             */
/* -------------------------------------------------------------------------- */

function current_user(): ?array
{
    static $loaded = false;
    static $user = null;
    if ($loaded) {
        return $user;
    }
    $loaded = true;
    // مصادقة API/MCP عبر مفتاح دائم (Bearer token).
    if (!empty($GLOBALS['FT_API_USER'])) {
        $user = $GLOBALS['FT_API_USER'];
        return $user;
    }
    $id = $_SESSION['uid'] ?? null;
    if (!$id) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? AND is_active = 1');
    $stmt->execute([(int) $id]);
    $row = $stmt->fetch();
    if (!$row) {
        unset($_SESSION['uid']);
        return null;
    }
    $user = $row;
    return $user;
}

function require_user(): array
{
    $user = current_user();
    if (!$user) {
        fail('يجب تسجيل الدخول للمتابعة.', 401);
    }
    return $user;
}

const ROLE_LEVELS = [
    'owner'    => 100,
    'admin'    => 80,
    'employee' => 10,
];

function role_level(?string $role): int
{
    return ROLE_LEVELS[$role ?? ''] ?? 0;
}

function role_label(string $role): string
{
    return [
        'owner'    => 'المسؤول',
        'admin'    => 'مدير النظام',
        'employee' => 'عضو فريق',
    ][$role] ?? $role;
}

/* -------------------------------------------------------------------------- */
/*                            الصلاحيات الدقيقة                               */
/* -------------------------------------------------------------------------- */

const CAPABILITIES = [
    'users.manage'    => 'إدارة الأعضاء والأدوار',
    'projects.manage' => 'إدارة المشاريع والظهور',
    'tasks.manage'    => 'إدارة مهام الفريق',
    'settings.manage' => 'الإعدادات والمفاتيح',
];

const CAPABILITY_DEFAULTS = [
    'owner'    => ['users.manage', 'projects.manage', 'tasks.manage', 'settings.manage'],
    'admin'    => ['users.manage', 'projects.manage', 'tasks.manage', 'settings.manage'],
    'employee' => [],
];

function sanitize_permission_overrides(mixed $raw): array
{
    $clean = ['grant' => [], 'revoke' => []];
    if (!is_array($raw)) {
        return $clean;
    }
    $valid = array_keys(CAPABILITIES);
    foreach (['grant', 'revoke'] as $key) {
        $list = $raw[$key] ?? [];
        if (!is_array($list)) {
            continue;
        }
        foreach ($list as $cap) {
            if (is_string($cap) && in_array($cap, $valid, true) && !in_array($cap, $clean[$key], true)) {
                $clean[$key][] = $cap;
            }
        }
    }
    // لا يمكن منح وسحب نفس الصلاحية معًا؛ السحب يفوز.
    $clean['grant'] = array_values(array_diff($clean['grant'], $clean['revoke']));
    return $clean;
}

function user_capabilities(array $user): array
{
    if (($user['role'] ?? '') === 'owner') {
        return array_keys(CAPABILITIES);
    }
    $caps = CAPABILITY_DEFAULTS[$user['role'] ?? 'employee'] ?? [];
    $overrides = json_decode((string) ($user['permissions'] ?? ''), true);
    if (is_array($overrides)) {
        $clean = sanitize_permission_overrides($overrides);
        $caps = array_merge($caps, $clean['grant']);
        $caps = array_diff($caps, $clean['revoke']);
    }
    return array_values(array_unique($caps));
}

function can(string $capability, ?array $user = null): bool
{
    $user ??= current_user();
    return $user !== null && in_array($capability, user_capabilities($user), true);
}

function require_cap(string $capability): array
{
    $user = require_user();
    if (!can($capability, $user)) {
        fail('لا تملك صلاحية هذه العملية. تواصل مع المسؤول.', 403);
    }
    return $user;
}

function require_admin(): array
{
    $user = require_user();
    if (!is_admin($user)) {
        fail('هذه العملية متاحة للإدارة فقط.', 403);
    }
    return $user;
}

function is_admin(?array $user = null): bool
{
    $user ??= current_user();
    return $user !== null && role_level($user['role']) >= ROLE_LEVELS['admin'];
}

function is_owner(?array $user = null): bool
{
    $user ??= current_user();
    if ($user === null) {
        return false;
    }
    if ($user['role'] === 'owner') {
        return true;
    }
    // قبل تعيين مالك أول، يتصرف المدير كمالك حتى لا يُقفل النظام.
    static $hasOwner = null;
    if ($hasOwner === null) {
        $hasOwner = (int) db()->query("SELECT COUNT(*) FROM users WHERE role = 'owner' AND is_active = 1")->fetchColumn() > 0;
    }
    return !$hasOwner && $user['role'] === 'admin';
}

function require_owner(): array
{
    $user = require_user();
    if (!is_owner($user)) {
        fail('هذه العملية متاحة للمسؤول فقط.', 403);
    }
    return $user;
}

function clean_user(array $row, bool $withEmail = true): array
{
    return [
        'id'           => (int) $row['id'],
        'name'         => $row['name'],
        'email'        => $withEmail ? $row['email'] : null,
        'phone'        => $row['phone'],
        'role'         => $row['role'],
        'permissions'  => user_capabilities($row),
        'job_title'    => $row['job_title'],
        'avatar_color' => $row['avatar_color'],
        'is_active'    => (int) $row['is_active'],
        'created_at'   => $row['created_at'],
        'last_login_at'=> $row['last_login_at'],
    ];
}

/* -------------------------------------------------------------------------- */
/*                                مساعدات عامة                                */
/* -------------------------------------------------------------------------- */

function now(): string
{
    return date('Y-m-d H:i:s');
}

function today(): string
{
    return date('Y-m-d');
}

function new_series_id(): string
{
    return bin2hex(random_bytes(10));
}

function input_str(mixed $value, int $max = 190): string
{
    $value = trim((string) $value);
    if (function_exists('mb_substr')) {
        return mb_substr($value, 0, $max);
    }
    return substr($value, 0, $max);
}

function input_int(mixed $value): ?int
{
    if ($value === null || $value === '' || $value === false) {
        return null;
    }
    return (int) $value;
}

function normalize_color(mixed $value, string $fallback = '#06b6d4'): string
{
    $value = is_string($value) ? trim($value) : '';
    return preg_match('/^#[0-9a-fA-F]{6}$/', $value) ? strtolower($value) : $fallback;
}

function normalize_phone(string $phone, ?string $cc = null): string
{
    $digits = preg_replace('/\D+/', '', $phone) ?? '';
    if ($digits === '') {
        return '';
    }
    $cc = preg_replace('/\D+/', '', $cc ?? setting('country_code', '966')) ?? '';
    if (str_starts_with($digits, '00')) {
        $digits = substr($digits, 2);
    } elseif (str_starts_with($digits, '0')) {
        $digits = $cc . substr($digits, 1);
    } elseif ($cc !== '' && !str_starts_with($digits, $cc) && strlen($digits) <= 10) {
        $digits = $cc . $digits;
    }
    return $digits;
}

function valid_date(mixed $value): ?string
{
    if ($value === null || $value === '') {
        return null;
    }
    $value = trim((string) $value);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        fail('صيغة التاريخ غير صحيحة.');
    }
    [$y, $m, $d] = array_map('intval', explode('-', $value));
    if (!checkdate($m, $d, $y)) {
        fail('التاريخ غير موجود.');
    }
    return $value;
}

function valid_choice(mixed $value, array $allowed, string $fallback): string
{
    $value = is_string($value) ? trim($value) : '';
    return in_array($value, $allowed, true) ? $value : $fallback;
}

function ar_date(?string $ymd, bool $withYear = false): string
{
    if (!$ymd) {
        return 'بدون موعد';
    }
    $ts = strtotime($ymd . ' 00:00:00');
    if ($ts === false) {
        return $ymd;
    }
    static $months = [
        1 => 'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
        'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
    ];
    $out = (int) date('j', $ts) . ' ' . $months[(int) date('n', $ts)];
    if ($withYear) {
        $out .= ' ' . date('Y', $ts);
    }
    return $out;
}

function site_url(): string
{
    $configured = trim(setting('site_url'));
    if ($configured !== '') {
        return rtrim($configured, '/');
    }
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $scheme = $https ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $script = $_SERVER['SCRIPT_NAME'] ?? '/index.php';
    $base = rtrim(str_replace('\\', '/', dirname($script)), '/');
    return $scheme . '://' . $host . ($base === '' ? '' : $base);
}

function public_settings(): array
{
    return [
        'company_name'       => setting('company_name'),
        'company_tagline'    => setting('company_tagline'),
        'country_code'       => setting('country_code'),
        'timezone'           => setting('timezone'),
        'allow_registration' => setting('allow_registration') === '1',
        'wa_mode'            => setting('wa_mode'),
        'site_url'           => site_url(),
    ];
}

function log_activity(?int $userId, string $action, ?string $entity = null, ?int $entityId = null, array $meta = []): void
{
    $stmt = db()->prepare('INSERT INTO activity (user_id, action, entity, entity_id, meta, created_at)
        VALUES (?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $userId,
        $action,
        $entity,
        $entityId,
        $meta ? json_encode($meta, JSON_UNESCAPED_UNICODE) : null,
        now(),
    ]);
}

function json_public_task(array $row): array
{
    return [
        'id'              => (int) $row['id'],
        'project_id'      => $row['project_id'] !== null ? (int) $row['project_id'] : null,
        'parent_id'       => isset($row['parent_id']) && $row['parent_id'] !== null ? (int) $row['parent_id'] : null,
        'parent_title'    => $row['parent_title'] ?? null,
        'title'           => $row['title'],
        'description'     => $row['description'],
        'note'            => $row['note'] ?? '',
        'client_name'     => $row['client_name'] ?? '',
        'site_location'   => $row['site_location'] ?? '',
        'assignee_id'     => $row['assignee_id'] !== null ? (int) $row['assignee_id'] : null,
        'created_by'      => $row['created_by'] !== null ? (int) $row['created_by'] : null,
        'priority'        => $row['priority'],
        'status'          => $row['status'],
        'due_date'        => $row['due_date'],
        'recurrence'      => $row['recurrence'],
        'series_id'       => $row['series_id'],
        'completed_at'    => $row['completed_at'],
        'completed_by'    => $row['completed_by'] !== null ? (int) $row['completed_by'] : null,
        'completed_by_name' => $row['completed_by_name'] ?? null,
        'completed_by_color' => $row['completed_by_color'] ?? null,
        'completion_note' => $row['completion_note'],
        'created_at'      => $row['created_at'],
        'updated_at'      => $row['updated_at'],
        'project_name'    => $row['project_name'] ?? null,
        'project_color'   => $row['project_color'] ?? null,
        'assignee_name'   => $row['assignee_name'] ?? null,
        'assignee_color'  => $row['assignee_color'] ?? null,
        'assignee_phone'  => $row['assignee_phone'] ?? null,
        'creator_name'    => $row['creator_name'] ?? null,
        'creator_color'   => $row['creator_color'] ?? null,
        'comments_count'  => isset($row['comments_count']) ? (int) $row['comments_count'] : 0,
        'subtasks_count'  => isset($row['subtasks_count']) ? (int) $row['subtasks_count'] : 0,
        'subtasks_done'   => isset($row['subtasks_done']) ? (int) $row['subtasks_done'] : 0,
    ];
}

/* -------------------------------------------------------------------------- */
/*                                 التهيئة                                     */
/* -------------------------------------------------------------------------- */

date_default_timezone_set(valid_timezone(setting('timezone')));
start_session();

require __DIR__ . '/remember.php';
remember_autologin();

require __DIR__ . '/recurrence.php';
require __DIR__ . '/stats.php';
require __DIR__ . '/whatsapp.php';
