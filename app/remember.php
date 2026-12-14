<?php
/**
 * تسجيل الدخول طويل الأمد (تذكرني): كوكي آمن مربوط بجدول remember_tokens.
 * مدة البقاء: شهران.
 */
declare(strict_types=1);

const REMEMBER_DAYS = 60;
const REMEMBER_COOKIE = 'FT_REMEMBER';

function remember_secure(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || (($_SERVER['SERVER_PORT'] ?? '') === '443');
}

function set_remember_cookie(string $value, int $expires): void
{
    if (headers_sent()) {
        return;
    }
    setcookie(REMEMBER_COOKIE, $value, [
        'expires'  => $expires,
        'path'     => '/',
        'secure'   => remember_secure(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    $_COOKIE[REMEMBER_COOKIE] = $value;
}

function clear_remember_cookie(): void
{
    if (isset($_COOKIE[REMEMBER_COOKIE])) {
        set_remember_cookie('', time() - 3600);
        unset($_COOKIE[REMEMBER_COOKIE]);
    }
}

/** @return array{0: string, 1: string}|null [selector, validator] */
function remember_cookie_parts(): ?array
{
    $raw = $_COOKIE[REMEMBER_COOKIE] ?? null;
    if (!is_string($raw) || $raw === '') {
        return null;
    }
    $parts = explode(':', $raw, 2);
    if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
        return null;
    }
    return [$parts[0], $parts[1]];
}

function issue_remember_token(int $userId): void
{
    $selector = bin2hex(random_bytes(12));
    $validator = bin2hex(random_bytes(32));
    $expiresAt = date('Y-m-d H:i:s', time() + REMEMBER_DAYS * 86400);
    $stmt = db()->prepare('INSERT INTO remember_tokens
        (user_id, selector, validator_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)');
    $stmt->execute([$userId, $selector, hash('sha256', $validator), $expiresAt, now()]);
    // تنظيف الرموز المنتهية.
    db()->prepare('DELETE FROM remember_tokens WHERE expires_at <= ?')->execute([now()]);
    set_remember_cookie($selector . ':' . $validator, time() + REMEMBER_DAYS * 86400);
}

/**
 * استعادة الجلسة من كوكي «تذكرني» عند غياب جلسة صالحة.
 * لا يعمل مع طلبات API/MCP التي تستخدم Bearer token.
 */
function remember_autologin(): void
{
    if (!empty($_SESSION['uid'])) {
        return;
    }
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        return;
    }
    $parts = remember_cookie_parts();
    if ($parts === null) {
        return;
    }
    [$selector, $validator] = $parts;

    $stmt = db()->prepare('SELECT r.id, r.user_id, r.validator_hash, r.expires_at, u.is_active
        FROM remember_tokens r JOIN users u ON u.id = r.user_id
        WHERE r.selector = ? LIMIT 1');
    $stmt->execute([$selector]);
    $row = $stmt->fetch();

    if (!$row
        || $row['expires_at'] <= now()
        || !hash_equals((string) $row['validator_hash'], hash('sha256', $validator))
        || (int) $row['is_active'] !== 1) {
        if ($row) {
            db()->prepare('DELETE FROM remember_tokens WHERE id = ?')->execute([(int) $row['id']]);
        }
        clear_remember_cookie();
        return;
    }

    session_regenerate_id(true);
    $_SESSION['uid'] = (int) $row['user_id'];
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(20));
    }
    db()->prepare('UPDATE remember_tokens SET last_used_at = ? WHERE id = ?')->execute([now(), (int) $row['id']]);
}

/** إلغاء رمز الجهاز الحالي (عند تسجيل الخروج). */
function revoke_current_remember_token(): void
{
    $parts = remember_cookie_parts();
    if ($parts !== null) {
        db()->prepare('DELETE FROM remember_tokens WHERE selector = ?')->execute([$parts[0]]);
    }
    clear_remember_cookie();
}

/** إلغاء كل رموز المستخدم (عند تغيير كلمة المرور أو إيقاف الحساب). */
function revoke_user_remember_tokens(int $userId): void
{
    db()->prepare('DELETE FROM remember_tokens WHERE user_id = ?')->execute([$userId]);
}
