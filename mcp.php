<?php
/**
 * نقطة دخول خادم MCP (Model Context Protocol) — JSON-RPC 2.0 عبر HTTP.
 * المصادقة: Authorization: Bearer <API token من الإعدادات>.
 */
declare(strict_types=1);

require __DIR__ . '/app/api.php';
require __DIR__ . '/app/mcp.php';

try {
    mcp_serve();
} catch (ApiException $e) {
    http_response_code($e->status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'jsonrpc' => '2.0',
        'id'      => null,
        'error'   => ['code' => -32000, 'message' => $e->getMessage()],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    error_log('[FT-MCP] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'jsonrpc' => '2.0',
        'id'      => null,
        'error'   => ['code' => -32603, 'message' => 'Internal error'],
    ], JSON_UNESCAPED_UNICODE);
}
