<?php
/**
 * مفاتيح API الدائمة (Bearer tokens) لخادم MCP والتكاملات الخارجية.
 */
declare(strict_types=1);

function bearer_token(): ?string
{
    $header = (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? '');
    if ($header === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $key => $value) {
            if (strtolower((string) $key) === 'authorization') {
                $header = (string) $value;
                break;
            }
        }
    }
    if ($header === '' && isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $header = (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    }
    if (!preg_match('/^Bearer\s+(.+)$/i', trim($header), $matches)) {
        return null;
    }
    $token = trim($matches[1]);
    return $token !== '' ? $token : null;
}

/**
 * المستخدم صاحب المفتاح، أو null إن كان المفتاح غير صالح/ملغى/منتهيًا.
 */
function api_token_user(?string $token = null): ?array
{
    $token ??= bearer_token();
    if ($token === null || !str_starts_with($token, 'ftk_')) {
        return null;
    }
    $stmt = db()->prepare('SELECT u.*, t.id AS api_token_id
        FROM api_tokens t
        JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ? AND t.revoked_at IS NULL AND u.is_active = 1
          AND (t.expires_at IS NULL OR t.expires_at = \'\' OR t.expires_at > ?)
        LIMIT 1');
    $stmt->execute([hash('sha256', $token), now()]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    $tokenId = (int) $row['api_token_id'];
    unset($row['api_token_id']);
    $update = db()->prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?');
    $update->execute([now(), $tokenId]);
    return $row;
}

/**
 * يفعّل المصادقة بالمفتاح إن وُجد، ويضع المستخدم في سياق الطلب الحالي.
 */
function authenticate_bearer(): ?array
{
    $user = api_token_user();
    if ($user !== null) {
        $GLOBALS['FT_API_USER'] = $user;
    }
    return $user;
}

function is_bearer_request(): bool
{
    return !empty($GLOBALS['FT_API_USER']);
}

function create_api_token(int $userId, string $name, ?int $expiresDays): array
{
    $plain = 'ftk_' . bin2hex(random_bytes(24));
    $expiresAt = $expiresDays !== null && $expiresDays > 0
        ? date('Y-m-d H:i:s', time() + $expiresDays * 86400)
        : null;
    $stmt = db()->prepare('INSERT INTO api_tokens
        (user_id, name, token_hash, token_prefix, scopes, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $userId,
        $name,
        hash('sha256', $plain),
        substr($plain, 0, 12),
        'full',
        $expiresAt,
        now(),
    ]);
    return [
        'id'         => (int) db()->lastInsertId(),
        'token'      => $plain,
        'prefix'     => substr($plain, 0, 12),
        'name'       => $name,
        'expires_at' => $expiresAt,
    ];
}

function action_tokens_list(): array
{
    $user = require_user();
    $stmt = db()->prepare('SELECT id, name, token_prefix, scopes, last_used_at, expires_at, revoked_at, created_at
        FROM api_tokens WHERE user_id = ? ORDER BY id DESC');
    $stmt->execute([(int) $user['id']]);
    $tokens = [];
    foreach ($stmt->fetchAll() as $row) {
        $tokens[] = [
            'id'           => (int) $row['id'],
            'name'         => $row['name'],
            'prefix'       => $row['token_prefix'],
            'scopes'       => $row['scopes'],
            'last_used_at' => $row['last_used_at'],
            'expires_at'   => $row['expires_at'],
            'revoked'      => $row['revoked_at'] !== null,
            'created_at'   => $row['created_at'],
        ];
    }
    return [
        'tokens'  => $tokens,
        'mcp_url' => site_url() . '/mcp.php',
        'api_url' => site_url() . '/api.php',
    ];
}

function action_tokens_create(): array
{
    $user = require_user();
    $body = request_body();
    $name = input_str($body['name'] ?? '', 80);
    if ($name === '') {
        $name = 'مفتاح API';
    }
    $days = input_int($body['expires_in_days'] ?? null);
    if ($days !== null) {
        $days = max(1, min(3650, $days));
    }
    $created = create_api_token((int) $user['id'], $name, $days);
    log_activity((int) $user['id'], 'token.created', 'api_token', $created['id'], ['name' => $name]);
    return $created;
}

function action_tokens_revoke(): array
{
    $user = require_user();
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المفتاح غير محدد.');
    }
    $stmt = db()->prepare('SELECT id, name, user_id FROM api_tokens WHERE id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        fail('المفتاح غير موجود.', 404);
    }
    if (!is_admin() && (int) $row['user_id'] !== (int) $user['id']) {
        fail('لا يمكنك إلغاء مفتاح ليس لك.', 403);
    }
    $stmt = db()->prepare('UPDATE api_tokens SET revoked_at = ? WHERE id = ?');
    $stmt->execute([now(), $id]);
    log_activity((int) $user['id'], 'token.revoked', 'api_token', $id, ['name' => $row['name']]);
    return ['ok' => true];
}
