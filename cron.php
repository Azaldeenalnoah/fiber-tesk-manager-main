<?php
/**
 * تذكيرات تلقائية بالمهام (بريد + واتساب).
 * يُستدعى عبر cron: php /path/to/cron.php?token=XXXX
 * أو HTTP: https://site/cron.php?token=XXXX
 */
require __DIR__ . '/app/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');

$token = (string) ($_GET['token'] ?? ($_SERVER['HTTP_X_CRON_TOKEN'] ?? ''));
$stored = setting('cron_token', '');
if ($stored === '' || !hash_equals($stored, $token)) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'forbidden'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (setting('auto_remind_enabled', '0') !== '1') {
    echo json_encode(['ok' => true, 'sent' => 0, 'reason' => 'disabled'], JSON_UNESCAPED_UNICODE);
    exit;
}

$days = max(0, min(14, (int) setting('auto_remind_days', '1')));
$includeOverdue = setting('auto_remind_overdue', '1') === '1';
$doEmail = setting('auto_remind_email', '1') === '1';
$doWa = setting('auto_remind_whatsapp', '0') === '1';
$threshold = date('Y-m-d', strtotime('+' . $days . ' days'));

$where = "t.status != 'done' AND t.assignee_id IS NOT NULL AND t.due_date IS NOT NULL AND t.due_date <= ?";
$params = [$threshold];
if (!$includeOverdue) {
    $where .= " AND t.due_date >= ?";
    $params[] = today();
}
$where .= " AND (t.last_reminded_at IS NULL OR t.last_reminded_at < datetime('now','-1 day'))";

$stmt = db()->prepare("SELECT t.*, p.name AS project_name, p.color AS project_color,
        u.name AS assignee_name, u.avatar_color AS assignee_color, u.phone AS assignee_phone, u.email AS assignee_email
    FROM tasks t
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN users u ON u.id = t.assignee_id
    WHERE $where
    ORDER BY t.assignee_id, (t.due_date IS NULL), t.due_date ASC");
$stmt->execute($params);
$tasks = $stmt->fetchAll();

// تجميع حسب المسؤول.
$grouped = [];
foreach ($tasks as $task) {
    $aid = (int) $task['assignee_id'];
    $grouped[$aid]['user'] = [
        'id'           => $aid,
        'name'         => $task['assignee_name'],
        'email'        => $task['assignee_email'] ?? '',
        'phone'        => $task['assignee_phone'] ?? '',
        'avatar_color' => $task['assignee_color'] ?? '#94a3b8',
    ];
    $grouped[$aid]['tasks'][] = $task;
}

$sent = 0;
$errors = [];
foreach ($grouped as $aid => $g) {
    $user = $g['user'];
    $userTasks = $g['tasks'];
    $taskIds = array_column($userTasks, 'id');
    $channels = [];

    if ($doEmail && !empty($user['email'])) {
        $subject = 'تذكير: مهام قيد الانتظار — ' . setting('company_name', 'فايبر تك');
        $body = "مرحباً " . $user['name'] . "\n\n";
        $body .= "لديك " . count($userTasks) . " مهمة قيد الانتظار:\n\n";
        foreach ($userTasks as $i => $t) {
            $body .= ($i + 1) . ". " . $t['title'] . "\n";
            if (!empty($t['project_name'])) $body .= "   المشروع: " . $t['project_name'] . "\n";
            if (!empty($t['due_date'])) $body .= "   الموعد: " . $t['due_date'] . "\n";
            $body .= "   الأولوية: " . ($t['priority'] ?? 'medium') . "\n\n";
        }
        $body .= "رابط النظام: " . site_url() . "\n";
        $headers = "From: " . setting('company_name', 'فايبر تك') . " <noreply@" . ($_SERVER['HTTP_HOST'] ?? 'localhost') . ">\r\n";
        $headers .= "MIME-Version: 1.0\r\n";
        $headers .= "Content-Type: text/plain; charset=UTF-8\r\n";
        $ok = @mail($user['email'], $subject, $body, $headers);
        if ($ok) {
            $channels[] = 'email';
        } else {
            $errors[] = 'email:' . $aid;
        }
    }

    if ($doWa && !empty($user['phone']) && wa_cloud_configured()) {
        try {
            $msg = wa_build_message($user, $userTasks, false);
            wa_send_cloud($user['phone'], $msg);
            $channels[] = 'whatsapp';
        } catch (Throwable $e) {
            $errors[] = 'whatsapp:' . $aid . ':' . $e->getMessage();
        }
    }

    if ($channels) {
        $sent += count($userTasks);
        $placeholders = implode(',', array_fill(0, count($taskIds), '?'));
        $upd = db()->prepare("UPDATE tasks SET last_reminded_at = ? WHERE id IN ($placeholders)");
        $upd->execute(array_merge([now()], $taskIds));
        log_activity(null, 'reminder.sent', 'task', $taskIds[0] ?? null, [
            'channels' => $channels,
            'count'    => count($userTasks),
            'assignee' => $aid,
        ]);
    }
}

echo json_encode([
    'ok'      => true,
    'sent'    => $sent,
    'users'   => count($grouped),
    'errors'  => $errors,
], JSON_UNESCAPED_UNICODE);
