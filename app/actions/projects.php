<?php
/**
 * المشاريع.
 */
declare(strict_types=1);

function project_statuses(): array
{
    return ['active', 'paused', 'completed'];
}

function projects_members_map(): array
{
    $stmt = db()->query('SELECT pm.project_id, u.id, u.name, u.avatar_color, u.role, u.job_title, u.phone
        FROM project_members pm JOIN users u ON u.id = pm.user_id
        ORDER BY u.name ASC');
    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $map[(int) $row['project_id']][] = [
            'id'           => (int) $row['id'],
            'name'         => $row['name'],
            'avatar_color' => $row['avatar_color'],
            'role'         => $row['role'],
            'job_title'    => $row['job_title'],
            'phone'        => $row['phone'],
        ];
    }
    return $map;
}

function projects_with_meta(): array
{
    $projects = db()->query('SELECT * FROM projects
        ORDER BY CASE status WHEN \'active\' THEN 0 WHEN \'paused\' THEN 1 ELSE 2 END, created_at DESC')->fetchAll();
    $members = projects_members_map();
    $stats = project_stats_map();

    $out = [];
    foreach ($projects as $project) {
        $id = (int) $project['id'];
        $stat = $stats[$id] ?? ['total' => 0, 'done' => 0, 'overdue' => 0, 'percent' => 0];
        $out[] = [
            'id'          => $id,
            'name'        => $project['name'],
            'description' => $project['description'],
            'color'       => $project['color'],
            'status'      => $project['status'],
            'start_date'  => $project['start_date'],
            'end_date'    => $project['end_date'],
            'created_by'  => $project['created_by'] !== null ? (int) $project['created_by'] : null,
            'created_at'  => $project['created_at'],
            'members'     => $members[$id] ?? [],
            'stats'       => $stat,
            'member_progress' => project_member_progress($id),
        ];
    }
    return $out;
}

/**
 * هل يرى المستخدم المشروع؟
 * المدير يرى الكل، والعضو يرى المشاريع التي أضافه المدير إليها فقط.
 */
function project_is_visible_to(array $user, int $projectId): bool
{
    if (is_admin($user)) {
        return true;
    }
    $stmt = db()->prepare('SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$projectId, (int) $user['id']]);
    return (bool) $stmt->fetchColumn();
}

function assert_project_visible(array $user, int $projectId): void
{
    if (!project_is_visible_to($user, $projectId)) {
        fail('هذا المشروع غير متاح لك.', 403);
    }
}

function action_projects_list(): array
{
    $user = require_user();
    $projects = projects_with_meta();

    if (!is_admin()) {
        $projects = array_values(array_filter(
            $projects,
            static fn (array $p): bool => project_is_visible_to($user, (int) $p['id'])
        ));
        $uid = (int) $user['id'];
        $projects = array_map(static function (array $p) use ($uid): array {
            $p['my_stats'] = task_counts($uid, (int) $p['id']);
            return $p;
        }, $projects);
    }
    return ['projects' => $projects];
}

function action_projects_get(): array
{
    $user = require_user();
    $body = request_body();
    $id = input_int($body['id'] ?? ($_GET['id'] ?? null));
    if (!$id) {
        fail('المشروع غير محدد.');
    }
    $stmt = db()->prepare('SELECT * FROM projects WHERE id = ?');
    $stmt->execute([$id]);
    $project = $stmt->fetch();
    if (!$project) {
        fail('المشروع غير موجود.', 404);
    }
    assert_project_visible($user, $id);

    $members = projects_members_map()[$id] ?? [];
    $stats = project_stats_map()[$id] ?? ['total' => 0, 'done' => 0, 'overdue' => 0, 'percent' => 0];
    $memberProgress = project_member_progress($id);

    $sql = task_select_sql() . ' WHERE t.project_id = ?';
    $params = [$id];
    if (!is_admin()) {
        $sql .= ' AND t.assignee_id = ?';
        $params[] = (int) $user['id'];
    }
    $sql .= ' ORDER BY (t.status = \'done\'), (t.due_date IS NULL), t.due_date ASC, t.id DESC';
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $tasks = array_map('json_public_task', $stmt->fetchAll());

    return [
        'project' => [
            'id'          => (int) $project['id'],
            'name'        => $project['name'],
            'description' => $project['description'],
            'color'       => $project['color'],
            'status'      => $project['status'],
            'start_date'  => $project['start_date'],
            'end_date'    => $project['end_date'],
            'created_at'  => $project['created_at'],
            'members'     => $members,
            'stats'       => $stats,
            'member_progress' => $memberProgress,
        ],
        'tasks' => $tasks,
    ];
}

function project_member_ids(array $body, ?int $exclude = null): array
{
    $ids = $body['member_ids'] ?? [];
    if (!is_array($ids)) {
        return [];
    }
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids), static fn ($v) => $v > 0)));
    if (!$ids) {
        return [];
    }
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare("SELECT id FROM users WHERE id IN ($placeholders)");
    $stmt->execute($ids);
    $valid = array_map(static fn ($r) => (int) $r['id'], $stmt->fetchAll());
    if ($exclude !== null) {
        $valid = array_values(array_filter($valid, static fn ($v) => $v !== $exclude));
    }
    return $valid;
}

function replace_project_members(int $projectId, array $userIds): void
{
    $stmt = db()->prepare('DELETE FROM project_members WHERE project_id = ?');
    $stmt->execute([$projectId]);
    if (!$userIds) {
        return;
    }
    $ins = db()->prepare('INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)');
    foreach ($userIds as $uid) {
        $ins->execute([$projectId, $uid]);
    }
}

/**
 * غير المدير لا يستطيع إخفاء المشروع عن نفسه بعد إنشائه أو تعديله.
 */
function ensure_actor_member(array $actor, array $memberIds): array
{
    if (!is_admin($actor) && !in_array((int) $actor['id'], $memberIds, true)) {
        $memberIds[] = (int) $actor['id'];
    }
    return $memberIds;
}

/**
 * تحليل خطوات المشروع المرسلة مع النموذج.
 * كل خطوة تصبح مهمة مرتبطة بالمشروع، ويمكن إسنادها لعضو مختلف.
 */
function parse_project_steps(array $body): array
{
    $raw = $body['steps'] ?? [];
    if (!is_array($raw) || !$raw) {
        return [];
    }
    if (count($raw) > 60) {
        fail('عدد خطوات المشروع كبير جدًا. الحد الأقصى 60 خطوة.');
    }

    $steps = [];
    foreach ($raw as $row) {
        if (!is_array($row)) {
            continue;
        }
        $title = input_str($row['title'] ?? '', 190);
        $description = input_str($row['description'] ?? '', 2000);
        $assigneeId = input_int($row['assignee_id'] ?? null);
        if ($assigneeId !== null && $assigneeId <= 0) {
            $assigneeId = null;
        }
        $dueDate = valid_date($row['due_date'] ?? null);
        $priority = valid_choice($row['priority'] ?? 'medium', task_priorities(), 'medium');

        if ($title === '' && $assigneeId === null && $dueDate === null) {
            continue;
        }
        if (function_exists('mb_strlen') ? mb_strlen($title) < 2 : strlen($title) < 2) {
            fail('يرجى إدخال عنوان لكل خطوة في المشروع.');
        }
        if ($assigneeId !== null) {
            $stmt = db()->prepare('SELECT id FROM users WHERE id = ? AND is_active = 1');
            $stmt->execute([$assigneeId]);
            if (!$stmt->fetchColumn()) {
                fail('أحد الأعضاء المحددين في خطوات المشروع غير موجود أو موقوف.');
            }
        }

        $steps[] = [
            'title'       => $title,
            'description' => $description,
            'assignee_id' => $assigneeId,
            'due_date'    => $dueDate,
            'priority'    => $priority,
        ];
    }
    return $steps;
}

/**
 * إنشاء مهام الخطوات داخل المشروع وإضافة المسند إليهم كأعضاء.
 */
function insert_project_steps(int $projectId, array $steps, int $actorId): int
{
    if (!$steps) {
        return 0;
    }
    $stmt = db()->prepare('INSERT INTO tasks
        (project_id, title, description, assignee_id, created_by, priority, status, due_date, recurrence, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    foreach ($steps as $step) {
        $stmt->execute([
            $projectId,
            $step['title'],
            $step['description'],
            $step['assignee_id'],
            $actorId,
            $step['priority'],
            'pending',
            $step['due_date'],
            'none',
            now(),
            now(),
        ]);
        ensure_project_member($projectId, $step['assignee_id']);
    }
    return count($steps);
}

function action_projects_create(): array
{
    $admin = require_cap('projects.manage');
    $body = request_body();

    $name = input_str($body['name'] ?? '', 120);
    if (function_exists('mb_strlen') ? mb_strlen($name) < 2 : strlen($name) < 2) {
        fail('يرجى إدخال اسم المشروع.');
    }
    $description = input_str($body['description'] ?? '', 2000);
    $color = normalize_color($body['color'] ?? null);
    $status = valid_choice($body['status'] ?? 'active', project_statuses(), 'active');
    $startDate = valid_date($body['start_date'] ?? null);
    $endDate = valid_date($body['end_date'] ?? null);
    if ($startDate && $endDate && $endDate < $startDate) {
        fail('تاريخ النهاية يجب أن يكون بعد تاريخ البداية.');
    }

    $steps = parse_project_steps($body);

    db()->beginTransaction();
    try {
        $stmt = db()->prepare('INSERT INTO projects (name, description, color, status, start_date, end_date, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $stmt->execute([$name, $description, $color, $status, $startDate, $endDate, (int) $admin['id'], now()]);
        $id = (int) db()->lastInsertId();

        $members = project_member_ids($body);
        $members = ensure_actor_member($admin, $members);
        replace_project_members($id, $members);

        $stepCount = insert_project_steps($id, $steps, (int) $admin['id']);
        db()->commit();
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        throw $e;
    }

    log_activity((int) $admin['id'], 'project.created', 'project', $id, [
        'name'  => $name,
        'steps' => $stepCount,
    ]);
    return ['id' => $id, 'steps' => $stepCount];
}

function action_projects_update(): array
{
    $admin = require_cap('projects.manage');
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المشروع غير محدد.');
    }
    $stmt = db()->prepare('SELECT * FROM projects WHERE id = ?');
    $stmt->execute([$id]);
    $project = $stmt->fetch();
    if (!$project) {
        fail('المشروع غير موجود.', 404);
    }

    $name = input_str($body['name'] ?? $project['name'], 120);
    if (function_exists('mb_strlen') ? mb_strlen($name) < 2 : strlen($name) < 2) {
        fail('يرجى إدخال اسم المشروع.');
    }
    $description = input_str($body['description'] ?? $project['description'], 2000);
    $color = normalize_color($body['color'] ?? $project['color'], $project['color']);
    $status = valid_choice($body['status'] ?? $project['status'], project_statuses(), $project['status']);
    $startDate = valid_date($body['start_date'] ?? $project['start_date']);
    $endDate = valid_date($body['end_date'] ?? $project['end_date']);
    if ($startDate && $endDate && $endDate < $startDate) {
        fail('تاريخ النهاية يجب أن يكون بعد تاريخ البداية.');
    }

    $steps = parse_project_steps($body);

    db()->beginTransaction();
    try {
        $stmt = db()->prepare('UPDATE projects SET name = ?, description = ?, color = ?, status = ?, start_date = ?, end_date = ? WHERE id = ?');
        $stmt->execute([$name, $description, $color, $status, $startDate, $endDate, $id]);

        if (array_key_exists('member_ids', $body)) {
            replace_project_members($id, ensure_actor_member($admin, project_member_ids($body)));
        }

        $stepCount = insert_project_steps($id, $steps, (int) $admin['id']);
        db()->commit();
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        throw $e;
    }

    log_activity((int) $admin['id'], 'project.updated', 'project', $id, [
        'name'  => $name,
        'steps' => $stepCount,
    ]);
    return ['ok' => true, 'steps' => $stepCount];
}

function action_projects_delete(): array
{
    $admin = require_cap('projects.manage');
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المشروع غير محدد.');
    }
    $stmt = db()->prepare('SELECT name FROM projects WHERE id = ?');
    $stmt->execute([$id]);
    $name = $stmt->fetchColumn();
    if ($name === false) {
        fail('المشروع غير موجود.', 404);
    }
    $stmt = db()->prepare('DELETE FROM projects WHERE id = ?');
    $stmt->execute([$id]);
    log_activity((int) $admin['id'], 'project.deleted', 'project', $id, ['name' => $name]);
    return ['ok' => true];
}

/**
 * ضبط من يرى المشروع: قائمة الأعضاء المسموح لهم.
 * المدير يراه دائمًا، وبقية الفريق يراه فقط من كان في القائمة.
 */
function action_projects_access(): array
{
    $admin = require_cap('projects.manage');
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('المشروع غير محدد.');
    }
    $stmt = db()->prepare('SELECT name FROM projects WHERE id = ?');
    $stmt->execute([$id]);
    $name = $stmt->fetchColumn();
    if ($name === false) {
        fail('المشروع غير موجود.', 404);
    }

    $memberIds = ensure_actor_member($admin, project_member_ids($body));
    replace_project_members($id, $memberIds);

    log_activity((int) $admin['id'], 'project.access', 'project', $id, [
        'name'    => $name,
        'members' => count($memberIds),
    ]);
    return ['ok' => true, 'member_ids' => $memberIds];
}
