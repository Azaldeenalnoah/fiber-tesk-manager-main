<?php
/**
 * تكامل واتساب: روابط جاهزة (wa.me) + إرسال مباشر عبر WhatsApp Cloud API.
 */
declare(strict_types=1);

function wa_link(string $phone, string $text): string
{
    return 'https://wa.me/' . rawurlencode($phone) . '?text=' . rawurlencode($text);
}

function wa_cloud_configured(): bool
{
    return setting('wa_phone_id') !== '' && setting('wa_token') !== '';
}

function wa_priority_word(string $priority): string
{
    return ['low' => 'منخفضة', 'medium' => 'متوسطة', 'high' => 'عالية', 'urgent' => 'عاجلة'][$priority] ?? 'متوسطة';
}

function wa_build_message(array $user, array $tasks, bool $singleTask = false): string
{
    $company = setting('company_name', 'فايبر تك');
    $firstName = trim(explode(' ', trim((string) $user['name']))[0] ?? '') ?: $user['name'];
    $count = count($tasks);

    $lines = [];
    $lines[] = '*' . $company . '*';
    if ($singleTask && $count === 1) {
        $lines[] = 'مهمة موكلة إليك';
    } else {
        $lines[] = 'لديك ' . $count . ' ' . ($count === 1 ? 'مهمة' : 'مهام') . ' قيد الانتظار';
    }
    $lines[] = '';
    $lines[] = 'مرحبًا ' . $firstName . ' 👋';
    $lines[] = '';

    $listed = array_slice($tasks, 0, 12);
    $i = 1;
    foreach ($listed as $task) {
        $meta = [];
        if (!empty($task['project_name'])) {
            $meta[] = $task['project_name'];
        }
        if (!empty($task['client_name'])) {
            $meta[] = 'العميل: ' . $task['client_name'];
        }
        if (!empty($task['site_location'])) {
            $meta[] = 'الموقع: ' . $task['site_location'];
        }
        if (!empty($task['due_date'])) {
            $meta[] = 'الموعد: ' . ar_date((string) $task['due_date'], true);
        }
        $meta[] = 'الأولوية: ' . wa_priority_word((string) $task['priority']);
        $lines[] = $i . '. *' . trim((string) $task['title']) . '*';
        if ($meta) {
            $lines[] = '   ' . implode(' · ', $meta);
        }
        if ($singleTask && !empty($task['description'])) {
            $desc = trim((string) $task['description']);
            if (function_exists('mb_substr')) {
                $desc = mb_substr($desc, 0, 400);
            }
            $lines[] = '   ' . str_replace("\n", "\n   ", $desc);
        }
        $lines[] = '';
        $i++;
    }
    if ($count > count($listed)) {
        $lines[] = 'و ' . ($count - count($listed)) . ' مهام أخرى في النظام.';
        $lines[] = '';
    }

    $lines[] = '🔗 لمتابعة مهامك: ' . site_url();
    $lines[] = '';
    $lines[] = '_رسالة تلقائية من نظام ' . $company . '_';
    return implode("\n", $lines);
}

/**
 * تجهيز رسائل واتساب لأعضاء الفريق.
 *
 * @param int[]|null $userIds أعضاء محددون (كل مهامهم المفتوحة)
 * @param int[]|null $taskIds مهام محددة
 * @return array<int, array<string, mixed>>
 */
function wa_prepare_targets(?array $userIds = null, ?array $taskIds = null): array
{
    $tasks = [];
    $taskSelect = "SELECT t.*, p.name AS project_name, p.color AS project_color,
            u.name AS assignee_name, u.avatar_color AS assignee_color, u.phone AS assignee_phone
        FROM tasks t
        LEFT JOIN projects p ON p.id = t.project_id
        LEFT JOIN users u ON u.id = t.assignee_id";

    if ($taskIds !== null && $taskIds) {
        $taskIds = array_values(array_unique(array_map('intval', $taskIds)));
        $placeholders = implode(',', array_fill(0, count($taskIds), '?'));
        $stmt = db()->prepare($taskSelect . " WHERE t.id IN ($placeholders)
            ORDER BY (t.due_date IS NULL), t.due_date ASC, t.id ASC");
        $stmt->execute($taskIds);
        $tasks = $stmt->fetchAll();
    } elseif ($userIds !== null && $userIds) {
        $userIds = array_values(array_unique(array_map('intval', $userIds)));
        $placeholders = implode(',', array_fill(0, count($userIds), '?'));
        $stmt = db()->prepare($taskSelect . " WHERE t.assignee_id IN ($placeholders) AND t.status != 'done'
            ORDER BY (t.due_date IS NULL), t.due_date ASC, t.id ASC");
        $stmt->execute($userIds);
        $tasks = $stmt->fetchAll();
    } else {
        $stmt = db()->query($taskSelect . " WHERE t.assignee_id IS NOT NULL AND t.status != 'done'
            ORDER BY (t.due_date IS NULL), t.due_date ASC, t.id ASC");
        $tasks = $stmt->fetchAll();
    }

    $grouped = [];
    foreach ($tasks as $task) {
        if ($task['assignee_id'] === null) {
            continue;
        }
        $grouped[(int) $task['assignee_id']][] = $task;
    }

    $targets = [];
    foreach ($grouped as $assigneeId => $userTasks) {
        $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
        $stmt->execute([$assigneeId]);
        $user = $stmt->fetch();
        if (!$user) {
            continue;
        }
        $phone = normalize_phone((string) $user['phone']);
        $text = wa_build_message($user, $userTasks, count($userTasks) === 1);
        $targets[] = [
            'user'       => clean_user($user),
            'phone'      => $phone,
            'has_phone'  => $phone !== '',
            'task_count' => count($userTasks),
            'tasks'      => array_map(static fn ($t) => [
                'id'    => (int) $t['id'],
                'title' => $t['title'],
                'due_date' => $t['due_date'],
            ], $userTasks),
            'message'    => $text,
            'url'        => $phone !== '' ? wa_link($phone, $text) : '',
        ];
    }

    usort($targets, static fn ($a, $b) => strcmp($a['user']['name'], $b['user']['name']));
    return $targets;
}

/**
 * إرسال رسالة نصية عبر WhatsApp Cloud API.
 * @return array<string, mixed>
 */
function wa_send_cloud(string $phone, string $text): array
{
    if (!wa_cloud_configured()) {
        fail('خدمة إرسال واتساب عبر الخادم غير مهيأة. أضف Phone Number ID و Access Token من الإعدادات.');
    }
    $phone = preg_replace('/\D+/', '', $phone) ?? '';
    if ($phone === '') {
        fail('رقم الهاتف غير صالح.');
    }

    $version = setting('wa_api_version', 'v21.0') ?: 'v21.0';
    $url = 'https://graph.facebook.com/' . rawurlencode($version) . '/' . rawurlencode(setting('wa_phone_id')) . '/messages';

    $templateName = trim(setting('wa_template'));
    if ($templateName !== '') {
        $body = [
            'messaging_product' => 'whatsapp',
            'to'                => $phone,
            'type'              => 'template',
            'template'          => [
                'name'     => $templateName,
                'language' => ['code' => setting('wa_template_lang', 'ar') ?: 'ar'],
                'components' => [[
                    'type'       => 'body',
                    'parameters' => [['type' => 'text', 'text' => function_exists('mb_substr') ? mb_substr($text, 0, 1000) : substr($text, 0, 1000)]],
                ]],
            ],
        ];
    } else {
        $body = [
            'messaging_product' => 'whatsapp',
            'recipient_type'    => 'individual',
            'to'                => $phone,
            'type'              => 'text',
            'text'              => ['preview_url' => true, 'body' => $text],
        ];
    }

    $payload = json_encode($body, JSON_UNESCAPED_UNICODE);
    $headers = [
        'Authorization: Bearer ' . setting('wa_token'),
        'Content-Type: application/json',
    ];

    $responseBody = '';
    $status = 0;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $payload,
            CURLOPT_HTTPHEADER     => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 25,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $responseBody = (string) curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if (curl_errno($ch)) {
            $err = curl_error($ch);
            curl_close($ch);
            fail('تعذر الاتصال بخادم واتساب: ' . $err, 502);
        }
        curl_close($ch);
    } else {
        $context = stream_context_create([
            'http' => [
                'method'        => 'POST',
                'header'        => implode("\r\n", $headers),
                'content'       => $payload,
                'timeout'       => 25,
                'ignore_errors' => true,
            ],
        ]);
        $responseBody = (string) @file_get_contents($url, false, $context);
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $status = (int) $m[1];
        }
    }

    $decoded = json_decode($responseBody, true);
    if ($status < 200 || $status >= 300) {
        $message = $decoded['error']['message'] ?? 'فشل إرسال الرسالة عبر واتساب.';
        $message .= $decoded['error']['code'] ?? null ? ' (رمز ' . $decoded['error']['code'] . ')' : '';
        fail('واتساب: ' . $message, 502);
    }

    return [
        'ok'          => true,
        'message_id'  => $decoded['messages'][0]['id'] ?? null,
        'status'      => $status,
        'to'          => $phone,
    ];
}
