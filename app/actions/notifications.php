<?php
/**
 * مركز الإشعارات: تنبيهات ذكية مشتقة من حالة المهام دون الحاجة لجدول إضافي.
 */
declare(strict_types=1);

function notif_item(
    string $id,
    string $type,
    string $tone,
    string $icon,
    string $title,
    string $text,
    string $route = 'tasks',
    ?int $taskId = null
): array {
    return [
        'id'      => $id,
        'type'    => $type,
        'tone'    => $tone,
        'icon'    => $icon,
        'title'   => $title,
        'text'    => $text,
        'route'   => $route,
        'task_id' => $taskId,
    ];
}

function notif_task_hint(array $row): string
{
    $bits = [];
    if (!empty($row['client_name'])) {
        $bits[] = $row['client_name'];
    }
    if (!empty($row['site_location'])) {
        $bits[] = $row['site_location'];
    }
    if (!empty($row['assignee_name'])) {
        $bits[] = $row['assignee_name'];
    }
    return implode(' · ', array_slice($bits, 0, 3));
}

function action_notifications(): array
{
    $user = require_user();
    $isAdmin = is_admin($user);
    $items = [];
    $ownSql = $isAdmin ? '' : ' AND t.assignee_id = ?';
    $ownParams = $isAdmin ? [] : [(int) $user['id']];

    // مهام متأخرة
    $stmt = db()->prepare("SELECT t.id, t.title, t.due_date, t.client_name, t.site_location, u.name AS assignee_name
        FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
        WHERE t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date < ?" . $ownSql . "
        ORDER BY t.due_date ASC, t.id ASC LIMIT 5");
    $stmt->execute(array_merge([today()], $ownParams));
    foreach ($stmt->fetchAll() as $row) {
        $days = max(1, (int) floor((strtotime(today()) - strtotime((string) $row['due_date'])) / 86400));
        $hint = notif_task_hint($row);
        $items[] = notif_item(
            'overdue-' . (int) $row['id'],
            'overdue',
            'danger',
            'alert',
            'متأخرة ' . $days . ' ' . ($days === 1 ? 'يوم' : 'أيام'),
            trim((string) $row['title'] . ($hint !== '' ? ' — ' . $hint : '')),
            'tasks?due=overdue',
            (int) $row['id']
        );
    }

    // مستحقة اليوم
    $stmt = db()->prepare("SELECT t.id, t.title, t.due_date, t.client_name, t.site_location, u.name AS assignee_name
        FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
        WHERE t.status != 'done' AND t.due_date = ?" . $ownSql . "
        ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.id DESC
        LIMIT 4");
    $stmt->execute(array_merge([today()], $ownParams));
    foreach ($stmt->fetchAll() as $row) {
        $hint = notif_task_hint($row);
        $items[] = notif_item(
            'today-' . (int) $row['id'],
            'today',
            'warn',
            'clock',
            'مستحقة اليوم',
            trim((string) $row['title'] . ($hint !== '' ? ' — ' . $hint : '')),
            'tasks?due=today',
            (int) $row['id']
        );
    }

    // مهام غير مسندة — للمدير فقط
    if ($isAdmin) {
        $count = (int) db()->query("SELECT COUNT(*) FROM tasks WHERE assignee_id IS NULL AND status != 'done'")->fetchColumn();
        if ($count > 0) {
            $items[] = notif_item(
                'unassigned',
                'unassigned',
                'info',
                'user-plus',
                $count . ' ' . ($count === 1 ? 'مهمة بلا مسؤول' : 'مهام بلا مسؤول'),
                'أسند هذه المهام لأعضاء الفريق حتى لا تتأخر.',
                'tasks?assignee=unassigned'
            );
        }
    }

    // آخر التعليقات على المهام
    $since = date('Y-m-d H:i:s', time() - 2 * 86400);
    $stmt = db()->prepare("SELECT c.id, c.task_id, c.body, c.created_at, u.name AS user_name, t.title
        FROM comments c
        JOIN tasks t ON t.id = c.task_id
        LEFT JOIN users u ON u.id = c.user_id
        WHERE c.created_at >= ? AND c.kind = 'comment'" . ($isAdmin ? '' : ' AND t.assignee_id = ?') . "
        ORDER BY c.id DESC LIMIT 4");
    $stmt->execute(array_merge([$since], $ownParams));
    foreach ($stmt->fetchAll() as $row) {
        $body = trim((string) $row['body']);
        if (function_exists('mb_substr')) {
            $body = mb_substr($body, 0, 110);
        } else {
            $body = substr($body, 0, 110);
        }
        $items[] = notif_item(
            'comment-' . (int) $row['id'],
            'comment',
            'brand',
            'message',
            'تعليق جديد — ' . ($row['user_name'] ?? 'عضو'),
            trim((string) $row['title'] . ': ' . $body),
            'tasks',
            (int) $row['task_id']
        );
    }

    // استفسارات واقتراحات تحتاج انتباهك
    $uid = (int) $user['id'];
    $stmt = db()->prepare("SELECT c.id, c.task_id, c.kind, c.status, c.body, c.created_at,
            u.name AS user_name, t.title
        FROM comments c
        JOIN tasks t ON t.id = c.task_id
        LEFT JOIN users u ON u.id = c.user_id
        WHERE c.kind IN ('inquiry', 'suggestion') AND c.created_at >= ?
          AND (
            c.target_user_id = ?
            OR (c.kind = 'suggestion' AND c.status = 'pending' AND (? = 1 OR t.assignee_id = ? OR t.created_by = ?))
          )
        ORDER BY c.id DESC LIMIT 4");
    $stmt->execute([$since, $uid, $isAdmin ? 1 : 0, $uid, $uid]);
    foreach ($stmt->fetchAll() as $row) {
        $isSuggestion = $row['kind'] === 'suggestion';
        $body = trim((string) $row['body']);
        $body = function_exists('mb_substr') ? mb_substr($body, 0, 110) : substr($body, 0, 110);
        $who = $row['user_name'] ?? 'عضو';
        $title = $isSuggestion
            ? ($row['status'] === 'pending' ? 'اقتراح ينتظر القرار' : 'اقتراح')
            : 'استفسار من ' . $who;
        $items[] = notif_item(
            'msg-' . (int) $row['id'],
            $isSuggestion ? 'suggestion' : 'inquiry',
            'brand',
            $isSuggestion ? 'sparkles' : 'message',
            $title,
            trim((string) $row['title'] . ': ' . $body),
            'tasks',
            (int) $row['task_id']
        );
    }

    return [
        'items'       => $items,
        'count'       => count($items),
        'overdue'     => count(array_filter($items, static fn ($item) => $item['type'] === 'overdue')),
        'today'       => count(array_filter($items, static fn ($item) => $item['type'] === 'today')),
        'server_time' => now(),
    ];
}
