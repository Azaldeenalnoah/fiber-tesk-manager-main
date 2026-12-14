<?php
/**
 * المهام: الإنشاء، التعديل، تغيير الحالة، التعليقات، والتكرار.
 */
declare(strict_types=1);

function task_statuses(): array
{
    return ['pending', 'in_progress', 'done'];
}

function task_priorities(): array
{
    return ['low', 'medium', 'high', 'urgent'];
}

function task_select_sql(): string
{
    return "SELECT t.*, p.name AS project_name, p.color AS project_color,
            u.name AS assignee_name, u.avatar_color AS assignee_color, u.phone AS assignee_phone,
            cu.name AS completed_by_name, cu.avatar_color AS completed_by_color,
            cr.name AS creator_name, cr.avatar_color AS creator_color,
            pt.title AS parent_title,
            (SELECT COUNT(*) FROM comments c WHERE c.task_id = t.id) AS comments_count,
            (SELECT COUNT(*) FROM tasks sc WHERE sc.parent_id = t.id) AS subtasks_count,
            (SELECT COUNT(*) FROM tasks sc WHERE sc.parent_id = t.id AND sc.status = 'done') AS subtasks_done
        FROM tasks t
        LEFT JOIN projects p ON p.id = t.project_id
        LEFT JOIN users u ON u.id = t.assignee_id
        LEFT JOIN users cu ON cu.id = t.completed_by
        LEFT JOIN users cr ON cr.id = t.created_by
        LEFT JOIN tasks pt ON pt.id = t.parent_id";
}

function fetch_task(int $id): ?array
{
    $stmt = db()->prepare(task_select_sql() . ' WHERE t.id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function comment_select_sql(): string
{
    return 'SELECT c.*, u.name AS user_name, u.avatar_color AS user_color, u.role AS user_role,
            tu.name AS target_name, tu.avatar_color AS target_color,
            ru.name AS resolved_by_name
        FROM comments c
        LEFT JOIN users u ON u.id = c.user_id
        LEFT JOIN users tu ON tu.id = c.target_user_id
        LEFT JOIN users ru ON ru.id = c.resolved_by';
}

function json_public_comment(array $row): array
{
    return [
        'id'               => (int) $row['id'],
        'task_id'          => (int) $row['task_id'],
        'user_id'          => (int) $row['user_id'],
        'user_name'        => $row['user_name'] ?? 'عضو محذوف',
        'user_color'       => $row['user_color'] ?? '#94a3b8',
        'kind'             => $row['kind'] ?? 'comment',
        'target_user_id'   => isset($row['target_user_id']) && $row['target_user_id'] !== null ? (int) $row['target_user_id'] : null,
        'target_name'      => $row['target_name'] ?? null,
        'target_color'     => $row['target_color'] ?? null,
        'status'           => $row['status'] ?? '',
        'resolved_at'      => $row['resolved_at'] ?? null,
        'resolved_by'      => isset($row['resolved_by']) && $row['resolved_by'] !== null ? (int) $row['resolved_by'] : null,
        'resolved_by_name' => $row['resolved_by_name'] ?? null,
        'body'             => $row['body'],
        'created_at'       => $row['created_at'],
    ];
}

function assert_task_visible(array $user, array $task): void
{
    if (is_admin($user)) {
        return;
    }
    if (can('tasks.manage', $user)) {
        $projectId = $task['project_id'] !== null ? (int) $task['project_id'] : null;
        if ($projectId === null || project_is_visible_to($user, $projectId)) {
            return;
        }
    }
    if ((int) ($task['assignee_id'] ?? 0) !== (int) $user['id']) {
        fail('ليس لديك صلاحية لعرض هذه المهمة.', 403);
    }
}

/** هل يمكن للمستخدم التصرف على المهمة (تغيير الحالة، الملاحظة، البت في الاقتراح)؟ */
function can_act_on_task(array $user, array $task): bool
{
    if (is_admin($user)) {
        return true;
    }
    if ((int) ($task['assignee_id'] ?? 0) === (int) $user['id']) {
        return true;
    }
    if (can('tasks.manage', $user)) {
        $projectId = $task['project_id'] !== null ? (int) $task['project_id'] : null;
        return $projectId === null || project_is_visible_to($user, $projectId);
    }
    return false;
}

function ensure_project_member(?int $projectId, ?int $userId): void
{
    if ($projectId === null || $userId === null) {
        return;
    }
    $stmt = db()->prepare('INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)');
    $stmt->execute([$projectId, $userId]);
}

function validate_task_relations(mixed $projectId, mixed $assigneeId): array
{
    $projectId = input_int($projectId);
    $assigneeId = input_int($assigneeId);

    if ($projectId !== null) {
        $stmt = db()->prepare('SELECT id FROM projects WHERE id = ?');
        $stmt->execute([$projectId]);
        if (!$stmt->fetchColumn()) {
            fail('المشروع المحدد غير موجود.');
        }
    }
    if ($assigneeId !== null) {
        $stmt = db()->prepare('SELECT id FROM users WHERE id = ? AND is_active = 1');
        $stmt->execute([$assigneeId]);
        if (!$stmt->fetchColumn()) {
            fail('العضو المحدد غير موجود أو موقوف.');
        }
    }
    return [$projectId, $assigneeId];
}

/**
 * التحقق من المهمة الأم: وجودها، عدم إنشاء حلقة، وتوريث المشروع.
 *
 * @return array{0: ?int, 1: ?int} [parent_id, project_id]
 */
function resolve_parent_task(mixed $parentId, ?int $projectId, ?int $selfId = null): array
{
    $parentId = input_int($parentId);
    if ($parentId === null || $parentId <= 0) {
        return [null, $projectId];
    }
    if ($selfId !== null && $parentId === $selfId) {
        fail('لا يمكن أن تكون المهمة تابعة لنفسها.');
    }
    $stmt = db()->prepare('SELECT id, parent_id, project_id FROM tasks WHERE id = ?');
    $stmt->execute([$parentId]);
    $parent = $stmt->fetch();
    if (!$parent) {
        fail('المهمة الأم غير موجودة.');
    }

    // منع الحلقات: الصعود في سلسلة الآباء والتأكد من عدم الوصول للمهمة نفسها.
    $cursor = $parent;
    $guard = 0;
    while ($cursor && $guard < 200) {
        if ($selfId !== null && (int) $cursor['id'] === $selfId) {
            fail('لا يمكن نقل المهمة تحت إحدى مهامها الفرعية.');
        }
        if ($cursor['parent_id'] === null) {
            break;
        }
        $stmt->execute([(int) $cursor['parent_id']]);
        $cursor = $stmt->fetch() ?: null;
        $guard++;
    }

    $parentProject = $parent['project_id'] !== null ? (int) $parent['project_id'] : null;
    if ($projectId === null) {
        $projectId = $parentProject;
    } elseif ($parentProject !== null && $projectId !== $parentProject) {
        fail('المهمة الفرعية يجب أن تكون في نفس مشروع المهمة الأم.');
    }
    return [(int) $parentId, $projectId];
}

function action_tasks_list(): array
{
    $user = require_user();
    $body = request_body();

    $where = [];
    $params = [];

    if (!is_admin($user)) {
        if (can('tasks.manage', $user)) {
            $where[] = '(t.assignee_id = ? OR t.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?))';
            $params[] = (int) $user['id'];
            $params[] = (int) $user['id'];
        } else {
            $where[] = 't.assignee_id = ?';
            $params[] = (int) $user['id'];
        }
    } else {
        $assigneeFilter = $body['assignee_id'] ?? null;
        if ($assigneeFilter === 'unassigned') {
            $where[] = 't.assignee_id IS NULL';
        } elseif ($assigneeFilter !== null && $assigneeFilter !== '' && (int) $assigneeFilter > 0) {
            $where[] = 't.assignee_id = ?';
            $params[] = (int) $assigneeFilter;
        }
    }

    $projectId = input_int($body['project_id'] ?? null);
    if ($projectId !== null && $projectId > 0) {
        $where[] = 't.project_id = ?';
        $params[] = $projectId;
    }

    $parentFilter = $body['parent_id'] ?? null;
    if ($parentFilter === 'root') {
        $where[] = 't.parent_id IS NULL';
    } elseif ($parentFilter !== null && (int) $parentFilter > 0) {
        $where[] = 't.parent_id = ?';
        $params[] = (int) $parentFilter;
    }

    $status = (string) ($body['status'] ?? '');
    if (in_array($status, task_statuses(), true)) {
        $where[] = 't.status = ?';
        $params[] = $status;
    } elseif (array_key_exists('include_done', $body) && !filter_var($body['include_done'], FILTER_VALIDATE_BOOLEAN)) {
        $where[] = "t.status != 'done'";
    }

    // الأولوية: قيمة واحدة أو قائمة مفصولة بفواصل.
    $priorityRaw = $body['priority'] ?? '';
    $priorityList = is_array($priorityRaw) ? $priorityRaw : explode(',', (string) $priorityRaw);
    $priorityList = array_values(array_filter(array_map('trim', $priorityList), static fn ($p) => in_array($p, task_priorities(), true)));
    if ($priorityList) {
        $where[] = 't.priority IN (' . implode(',', array_fill(0, count($priorityList), '?')) . ')';
        foreach ($priorityList as $p) {
            $params[] = $p;
        }
    }

    if (!empty($body['has_note'])) {
        $where[] = "t.note != ''";
    }
    if (!empty($body['has_subtasks'])) {
        $where[] = 'EXISTS (SELECT 1 FROM tasks sc WHERE sc.parent_id = t.id)';
    }
    if (($body['inquiry'] ?? '') === 'open') {
        $where[] = "EXISTS (SELECT 1 FROM comments c2 WHERE c2.task_id = t.id
            AND c2.kind IN ('inquiry','suggestion') AND (c2.status = '' OR c2.status = 'pending'))";
    }

    $search = trim((string) ($body['search'] ?? ''));
    if ($search !== '') {
        $where[] = '(t.title LIKE ? OR t.description LIKE ? OR t.client_name LIKE ? OR t.site_location LIKE ?)';
        $params[] = '%' . $search . '%';
        $params[] = '%' . $search . '%';
        $params[] = '%' . $search . '%';
        $params[] = '%' . $search . '%';
    }

    $due = (string) ($body['due'] ?? '');
    if ($due === 'today') {
        $where[] = 't.due_date = ?';
        $params[] = today();
    } elseif ($due === 'week') {
        $where[] = "t.due_date BETWEEN ? AND ? AND t.status != 'done'";
        $params[] = today();
        $params[] = date('Y-m-d', strtotime('+6 days'));
    } elseif ($due === 'overdue') {
        $where[] = "t.due_date < ? AND t.due_date IS NOT NULL AND t.status != 'done'";
        $params[] = today();
    } elseif ($due === 'upcoming') {
        $where[] = "t.due_date >= ? AND t.status != 'done'";
        $params[] = today();
    }

    $whereSql = $where ? ' WHERE ' . implode(' AND ', $where) : '';
    $orderBy = match ((string) ($body['sort'] ?? 'smart')) {
        'due'      => ' ORDER BY (t.due_date IS NULL), t.due_date ASC, t.id DESC',
        'priority' => " ORDER BY (t.status = 'done'), CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.id DESC",
        'created'  => ' ORDER BY t.created_at DESC, t.id DESC',
        'updated'  => ' ORDER BY t.updated_at DESC, t.id DESC',
        'title'    => ' ORDER BY t.title ASC, t.id ASC',
        'status'   => " ORDER BY (t.status = 'done'), CASE t.status WHEN 'in_progress' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, t.id DESC",
        default    => " ORDER BY (t.status = 'done'), (t.due_date IS NULL), t.due_date ASC,
            CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
            t.id DESC",
    };
    $sql = task_select_sql() . $whereSql . $orderBy . ' LIMIT 400';
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $tasks = array_map('json_public_task', $stmt->fetchAll());

    return ['tasks' => $tasks];
}

function action_tasks_get(): array
{
    $user = require_user();
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المهمة غير محددة.');
    }
    $task = fetch_task($id);
    if (!$task) {
        fail('المهمة غير موجودة.', 404);
    }
    assert_task_visible($user, $task);

    $stmt = db()->prepare(comment_select_sql() . ' WHERE c.task_id = ? ORDER BY c.created_at ASC, c.id ASC');
    $stmt->execute([$id]);
    $comments = array_map('json_public_comment', $stmt->fetchAll());

    // المهام الفرعية المباشرة.
    $stmt = db()->prepare(task_select_sql() . " WHERE t.parent_id = ?
        ORDER BY (t.status = 'done'), t.id ASC");
    $stmt->execute([$id]);
    $subtasks = array_map('json_public_task', $stmt->fetchAll());

    // سجل التغييرات على المهمة (من أنشأها، أسندها، أكملها...).
    $stmt = db()->prepare("SELECT a.*, u.name AS user_name, u.avatar_color AS user_color
        FROM activity a LEFT JOIN users u ON u.id = a.user_id
        WHERE a.entity = 'task' AND a.entity_id = ?
        ORDER BY a.created_at DESC, a.id DESC LIMIT 60");
    $stmt->execute([$id]);
    $activity = [];
    foreach ($stmt->fetchAll() as $row) {
        $activity[] = [
            'id'         => (int) $row['id'],
            'user_id'    => $row['user_id'] !== null ? (int) $row['user_id'] : null,
            'user_name'  => $row['user_name'] ?? 'النظام',
            'user_color' => $row['user_color'] ?? '#94a3b8',
            'action'     => $row['action'],
            'meta'       => $row['meta'] ? json_decode((string) $row['meta'], true) : null,
            'created_at' => $row['created_at'],
        ];
    }

    return [
        'task'     => json_public_task($task),
        'comments' => $comments,
        'subtasks' => $subtasks,
        'activity' => $activity,
    ];
}

function action_tasks_create(): array
{
    $admin = require_cap('tasks.manage');
    $body = request_body();

    $title = input_str($body['title'] ?? '', 190);
    if (function_exists('mb_strlen') ? mb_strlen($title) < 2 : strlen($title) < 2) {
        fail('يرجى إدخال عنوان المهمة.');
    }
    $description = input_str($body['description'] ?? '', 5000);
    $note = input_str($body['note'] ?? '', 5000);
    $clientName = input_str($body['client_name'] ?? '', 140);
    $siteLocation = input_str($body['site_location'] ?? '', 190);
    [$projectId, $assigneeId] = validate_task_relations($body['project_id'] ?? null, $body['assignee_id'] ?? null);
    [$parentId, $projectId] = resolve_parent_task($body['parent_id'] ?? null, $projectId);
    if ($projectId !== null && !is_admin($admin) && !project_is_visible_to($admin, $projectId)) {
        fail('هذا المشروع غير متاح لك.', 403);
    }
    $priority = valid_choice($body['priority'] ?? 'medium', task_priorities(), 'medium');
    $recurrence = valid_choice($body['recurrence'] ?? 'none', task_recurrences(), 'none');
    $dueDate = valid_date($body['due_date'] ?? null);
    $seriesId = $recurrence !== 'none' ? new_series_id() : null;

    $stmt = db()->prepare('INSERT INTO tasks
        (project_id, parent_id, title, description, note, client_name, site_location, assignee_id, created_by,
         priority, status, due_date, recurrence, series_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $projectId, $parentId, $title, $description, $note, $clientName, $siteLocation, $assigneeId, (int) $admin['id'],
        $priority, 'pending', $dueDate, $recurrence, $seriesId, now(), now(),
    ]);
    $id = (int) db()->lastInsertId();

    ensure_project_member($projectId, $assigneeId);
    log_activity((int) $admin['id'], 'task.created', 'task', $id, [
        'title'       => $title,
        'assignee_id' => $assigneeId,
        'project_id'  => $projectId,
        'parent_id'   => $parentId,
    ]);

    return ['task' => json_public_task(fetch_task($id))];
}

function action_tasks_update(): array
{
    $admin = require_cap('tasks.manage');
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المهمة غير محددة.');
    }
    $task = fetch_task($id);
    if (!$task) {
        fail('المهمة غير موجودة.', 404);
    }

    $title = input_str($body['title'] ?? $task['title'], 190);
    if (function_exists('mb_strlen') ? mb_strlen($title) < 2 : strlen($title) < 2) {
        fail('يرجى إدخال عنوان المهمة.');
    }
    $description = input_str($body['description'] ?? $task['description'], 5000);
    $note = array_key_exists('note', $body) ? input_str($body['note'], 5000) : (string) ($task['note'] ?? '');
    $clientName = array_key_exists('client_name', $body)
        ? input_str($body['client_name'], 140)
        : (string) ($task['client_name'] ?? '');
    $siteLocation = array_key_exists('site_location', $body)
        ? input_str($body['site_location'], 190)
        : (string) ($task['site_location'] ?? '');
    [$projectId, $assigneeId] = validate_task_relations(
        array_key_exists('project_id', $body) ? $body['project_id'] : $task['project_id'],
        array_key_exists('assignee_id', $body) ? $body['assignee_id'] : $task['assignee_id']
    );
    [$parentId, $projectId] = resolve_parent_task(
        array_key_exists('parent_id', $body) ? $body['parent_id'] : $task['parent_id'],
        $projectId,
        $id
    );
    if ($projectId !== null && !is_admin($admin) && !project_is_visible_to($admin, $projectId)) {
        fail('هذا المشروع غير متاح لك.', 403);
    }
    $priority = valid_choice($body['priority'] ?? $task['priority'], task_priorities(), $task['priority']);
    $recurrence = valid_choice($body['recurrence'] ?? $task['recurrence'], task_recurrences(), $task['recurrence']);
    $dueDate = array_key_exists('due_date', $body)
        ? valid_date($body['due_date'])
        : $task['due_date'];

    $seriesId = $task['series_id'];
    if ($recurrence === 'none') {
        $seriesId = null;
    } elseif (!$seriesId) {
        $seriesId = new_series_id();
    }

    $stmt = db()->prepare('UPDATE tasks SET project_id = ?, parent_id = ?, title = ?, description = ?, note = ?,
        client_name = ?, site_location = ?, assignee_id = ?, priority = ?, due_date = ?, recurrence = ?, series_id = ?,
        updated_at = ? WHERE id = ?');
    $stmt->execute([
        $projectId, $parentId, $title, $description, $note, $clientName, $siteLocation, $assigneeId, $priority,
        $dueDate, $recurrence, $seriesId, now(), $id,
    ]);

    if ((int) ($task['assignee_id'] ?? 0) !== (int) ($assigneeId ?? 0)) {
        log_activity((int) $admin['id'], 'task.assigned', 'task', $id, [
            'title'       => $title,
            'assignee_id' => $assigneeId,
        ]);
    }
    ensure_project_member($projectId, $assigneeId);

    $newStatus = (string) ($body['status'] ?? '');
    if (in_array($newStatus, task_statuses(), true) && $newStatus !== $task['status']) {
        apply_task_status($id, $newStatus, $admin, null);
    }

    return ['task' => json_public_task(fetch_task($id))];
}

function action_tasks_delete(): array
{
    $admin = require_cap('tasks.manage');
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المهمة غير محددة.');
    }
    $task = fetch_task($id);
    if (!$task) {
        fail('المهمة غير موجودة.', 404);
    }
    // فصل المهام الفرعية قبل الحذف حتى تبقى ولا تُحذف مع المهمة الأم.
    $stmt = db()->prepare('UPDATE tasks SET parent_id = NULL, updated_at = ? WHERE parent_id = ?');
    $stmt->execute([now(), $id]);
    $stmt = db()->prepare('DELETE FROM tasks WHERE id = ?');
    $stmt->execute([$id]);
    log_activity((int) $admin['id'], 'task.deleted', 'task', $id, ['title' => $task['title']]);
    return ['ok' => true];
}

function apply_task_status(int $taskId, string $status, array $actor, ?string $note = null): array
{
    if (!in_array($status, task_statuses(), true)) {
        fail('حالة المهمة غير صحيحة.');
    }
    $task = fetch_task($taskId);
    if (!$task) {
        fail('المهمة غير موجودة.', 404);
    }
    if (!can_act_on_task($actor, $task)) {
        fail('يمكنك تحديث المهام المسندة إليك فقط.', 403);
    }

    $previous = $task['status'];
    $note = $note !== null ? input_str($note, 1000) : null;

    if ($status === 'done') {
        if ($previous !== 'done') {
            $stmt = db()->prepare('UPDATE tasks SET status = ?, completed_at = ?, completed_by = ?, completion_note = ?, updated_at = ? WHERE id = ?');
            $stmt->execute([$status, now(), (int) $actor['id'], $note, now(), $taskId]);
            log_activity((int) $actor['id'], 'task.completed', 'task', $taskId, ['title' => $task['title']]);
            spawn_next_occurrence(fetch_task($taskId));
        } elseif ($note !== null && $note !== $task['completion_note']) {
            $stmt = db()->prepare('UPDATE tasks SET completion_note = ?, updated_at = ? WHERE id = ?');
            $stmt->execute([$note, now(), $taskId]);
        }
    } else {
        $stmt = db()->prepare('UPDATE tasks SET status = ?, completed_at = NULL, completed_by = NULL, completion_note = NULL, updated_at = ? WHERE id = ?');
        $stmt->execute([$status, now(), $taskId]);
        if ($previous !== $status) {
            log_activity((int) $actor['id'], 'task.status', 'task', $taskId, [
                'title' => $task['title'],
                'from'  => $previous,
                'to'    => $status,
            ]);
        }
    }

    return ['task' => json_public_task(fetch_task($taskId))];
}

function action_tasks_status(): array
{
    $user = require_user();
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المهمة غير محددة.');
    }
    $status = (string) ($body['status'] ?? '');
    $note = array_key_exists('note', $body) ? (string) $body['note'] : null;
    return apply_task_status($id, $status, $user, $note);
}

function action_tasks_comment(): array
{
    $user = require_user();
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المهمة غير محددة.');
    }
    $task = fetch_task($id);
    if (!$task) {
        fail('المهمة غير موجودة.', 404);
    }
    assert_task_visible($user, $task);

    $kind = valid_choice($body['kind'] ?? 'comment', ['comment', 'inquiry', 'suggestion'], 'comment');
    $text = input_str($body['body'] ?? '', 2000);
    if (function_exists('mb_strlen') ? mb_strlen($text) < 1 : strlen($text) < 1) {
        fail($kind === 'inquiry' ? 'يرجى كتابة الاستفسار.' : ($kind === 'suggestion' ? 'يرجى كتابة الاقتراح.' : 'يرجى كتابة تعليق.'));
    }

    $targetId = null;
    if ($kind === 'inquiry') {
        $targetId = input_int($body['target_user_id'] ?? null);
        if (!$targetId) {
            fail('حدّد من تريد توجيه الاستفسار إليه.');
        }
        $stmt = db()->prepare('SELECT id, role FROM users WHERE id = ? AND is_active = 1');
        $stmt->execute([$targetId]);
        $target = $stmt->fetch();
        if (!$target) {
            fail('المستخدم المحدد غير موجود أو موقوف.');
        }
        $related = (int) ($task['assignee_id'] ?? 0) === $targetId
            || (int) ($task['created_by'] ?? 0) === $targetId
            || in_array($target['role'] ?? '', ['admin', 'owner'], true);
        if (!$related) {
            fail('يمكن توجيه الاستفسار إلى المسؤول عن المهمة أو طالبها أو مدير النظام.');
        }
    }

    $status = $kind === 'suggestion' ? 'pending' : '';
    $stmt = db()->prepare('INSERT INTO comments (task_id, user_id, kind, target_user_id, status, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([$id, (int) $user['id'], $kind, $targetId, $status, $text, now()]);
    $commentId = (int) db()->lastInsertId();

    $activityAction = match ($kind) {
        'inquiry'    => 'task.inquiry',
        'suggestion' => 'task.suggestion',
        default      => 'comment.added',
    };
    log_activity((int) $user['id'], $activityAction, 'task', $id, [
        'title'    => $task['title'],
        'target_id'=> $targetId,
    ]);

    $stmt = db()->prepare(comment_select_sql() . ' WHERE c.id = ?');
    $stmt->execute([$commentId]);
    $row = $stmt->fetch();

    return ['comment' => json_public_comment($row)];
}

/**
 * قبول أو رفض اقتراح: المتاح للمدير أو المسؤول عن المهمة أو طالبها.
 */
function action_tasks_resolve_suggestion(): array
{
    $user = require_user();
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('الاقتراح غير محدد.');
    }
    $status = (string) ($body['status'] ?? '');
    if (!in_array($status, ['accepted', 'rejected'], true)) {
        fail('القرار غير صحيح. استخدم accepted أو rejected.');
    }

    $stmt = db()->prepare(comment_select_sql() . ' WHERE c.id = ?');
    $stmt->execute([$id]);
    $comment = $stmt->fetch();
    if (!$comment) {
        fail('الاقتراح غير موجود.', 404);
    }
    if (($comment['kind'] ?? '') !== 'suggestion') {
        fail('هذا العنصر ليس اقتراحًا.');
    }
    if ($comment['status'] !== 'pending') {
        fail('تم البت في هذا الاقتراح مسبقًا.');
    }

    $task = fetch_task((int) $comment['task_id']);
    if (!$task) {
        fail('المهمة غير موجودة.', 404);
    }
    $allowed = can_act_on_task($user, $task)
        || (int) ($task['created_by'] ?? 0) === (int) $user['id'];
    if (!$allowed) {
        fail('قبول أو رفض الاقتراح متاح للمسؤول عن المهمة أو طالبها أو المدير.', 403);
    }

    $stmt = db()->prepare('UPDATE comments SET status = ?, resolved_at = ?, resolved_by = ? WHERE id = ?');
    $stmt->execute([$status, now(), (int) $user['id'], $id]);

    log_activity((int) $user['id'], 'suggestion.' . $status, 'task', (int) $task['id'], [
        'title'      => $task['title'],
        'comment_id' => $id,
    ]);

    $stmt = db()->prepare(comment_select_sql() . ' WHERE c.id = ?');
    $stmt->execute([$id]);
    return ['comment' => json_public_comment($stmt->fetch())];
}

/**
 * حفظ ملاحظة يدوية على المهمة (المدير أو المسند إليه).
 */
function action_tasks_note(): array
{
    $user = require_user();
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المهمة غير محددة.');
    }
    $task = fetch_task($id);
    if (!$task) {
        fail('المهمة غير موجودة.', 404);
    }
    if (!can_act_on_task($user, $task)) {
        fail('يمكنك تعديل ملاحظات المهام المسندة إليك فقط.', 403);
    }
    if (!array_key_exists('note', $body)) {
        fail('لم يتم إرسال الملاحظة.');
    }
    $note = input_str($body['note'], 5000);
    $stmt = db()->prepare('UPDATE tasks SET note = ?, updated_at = ? WHERE id = ?');
    $stmt->execute([$note, now(), $id]);
    log_activity((int) $user['id'], 'task.note', 'task', $id, [
        'title' => $task['title'],
        'chars' => function_exists('mb_strlen') ? mb_strlen($note) : strlen($note),
    ]);
    return ['task' => json_public_task(fetch_task($id))];
}

/**
 * شجرة مهام المشروع (كل المستويات) بصيغة مسطّحة يحمل كل صف فيها parent_id.
 * المدير يرى كل مهام المشروع، والعضو يرى مهامه ومهامها الفرعية.
 */
function action_tasks_tree(): array
{
    $user = require_user();
    $body = request_body();
    $projectId = input_int($body['project_id'] ?? null);
    if (!$projectId) {
        fail('المشروع غير محدد.');
    }
    $stmt = db()->prepare('SELECT id, name, color FROM projects WHERE id = ?');
    $stmt->execute([$projectId]);
    $project = $stmt->fetch();
    if (!$project) {
        fail('المشروع غير موجود.', 404);
    }
    assert_project_visible($user, $projectId);
    $order = " ORDER BY (t.status = 'done'), (t.due_date IS NULL), t.due_date ASC,
        CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
        t.id ASC";

    if (is_admin($user) || can('tasks.manage', $user)) {
        $sql = task_select_sql() . ' WHERE t.project_id = ?' . $order;
        $params = [$projectId];
    } else {
        $uid = (int) $user['id'];
        $sql = 'WITH RECURSIVE vis(id) AS (
                SELECT id FROM tasks WHERE project_id = ? AND assignee_id = ?
                UNION
                SELECT child.id FROM tasks child JOIN vis ON child.parent_id = vis.id
            ) ' . task_select_sql() . ' WHERE t.project_id = ? AND t.id IN (SELECT id FROM vis)' . $order;
        $params = [$projectId, $uid, $projectId];
    }
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $tasks = array_map('json_public_task', $stmt->fetchAll());

    return [
        'project' => [
            'id'    => (int) $project['id'],
            'name'  => $project['name'],
            'color' => $project['color'],
        ],
        'tasks' => $tasks,
    ];
}

/**
 * سجل المهام السابقة (المكتملة) ومن نفّذها.
 */
function action_tasks_history(): array
{
    $user = require_user();
    $body = request_body();

    $where = ["t.status = 'done'"];
    $params = [];

    $projectId = input_int($body['project_id'] ?? null);
    if ($projectId !== null && $projectId > 0) {
        $where[] = 't.project_id = ?';
        $params[] = $projectId;
    }

    if (!is_admin($user)) {
        if (can('tasks.manage', $user)) {
            $where[] = '(t.assignee_id = ? OR t.completed_by = ? OR t.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?))';
            $params[] = (int) $user['id'];
            $params[] = (int) $user['id'];
            $params[] = (int) $user['id'];
        } else {
            $where[] = '(t.assignee_id = ? OR t.completed_by = ?)';
            $params[] = (int) $user['id'];
            $params[] = (int) $user['id'];
        }
    } else {
        $assigneeFilter = $body['assignee_id'] ?? null;
        if ($assigneeFilter !== null && $assigneeFilter !== '' && (int) $assigneeFilter > 0) {
            $where[] = '(t.assignee_id = ? OR t.completed_by = ?)';
            $params[] = (int) $assigneeFilter;
            $params[] = (int) $assigneeFilter;
        }
    }

    $search = trim((string) ($body['search'] ?? ''));
    if ($search !== '') {
        $where[] = '(t.title LIKE ? OR t.description LIKE ? OR t.completion_note LIKE ? OR t.note LIKE ?)';
        for ($i = 0; $i < 4; $i++) {
            $params[] = '%' . $search . '%';
        }
    }

    $limit = input_int($body['limit'] ?? null) ?? 300;
    $limit = max(1, min(500, $limit));

    $sql = task_select_sql() . ' WHERE ' . implode(' AND ', $where) . '
        ORDER BY t.completed_at DESC, t.id DESC LIMIT ' . $limit;
    $stmt = db()->prepare($sql);
    $stmt->execute($params);

    return ['tasks' => array_map('json_public_task', $stmt->fetchAll())];
}
