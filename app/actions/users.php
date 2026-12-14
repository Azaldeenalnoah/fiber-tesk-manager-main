<?php
/**
 * إدارة أعضاء الفريق (للمدير).
 */
declare(strict_types=1);

function action_users_list(): array
{
    $viewer = require_user();
    $canManageUsers = can('users.manage', $viewer);
    if (!$canManageUsers && !can('tasks.manage', $viewer)) {
        fail('لا تملك صلاحية عرض الأعضاء.', 403);
    }

    // من يملك إدارة المهام فقط يحصل على بيانات مختصرة لاختيار المسؤول.
    if (!$canManageUsers) {
        $rows = db()->query("SELECT * FROM users WHERE is_active = 1
            ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, name ASC")->fetchAll();
        $minimal = [];
        foreach ($rows as $row) {
            $item = clean_user($row, false);
            $item['stats'] = ['total' => 0, 'done' => 0, 'pending' => 0, 'in_progress' => 0,
                'overdue' => 0, 'done_month' => 0, 'percent' => 0];
            $minimal[] = $item;
        }
        return ['users' => $minimal];
    }

    $monthStart = date('Y-m-01') . ' 00:00:00';
    $sql = "SELECT u.*,
        COALESCE(COUNT(t.id), 0) AS total,
        COALESCE(SUM(t.status = 'done'), 0) AS done,
        COALESCE(SUM(t.status = 'pending'), 0) AS pending,
        COALESCE(SUM(t.status = 'in_progress'), 0) AS in_progress,
        COALESCE(SUM(t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date < ?), 0) AS overdue,
        COALESCE(SUM(t.status = 'done' AND t.completed_at IS NOT NULL AND t.completed_at >= ?), 0) AS done_month
        FROM users u LEFT JOIN tasks t ON t.assignee_id = u.id
        GROUP BY u.id
        ORDER BY CASE u.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.is_active DESC, u.name ASC";
    $stmt = db()->prepare($sql);
    $stmt->execute([today(), $monthStart]);
    $rows = $stmt->fetchAll();

    $out = [];
    foreach ($rows as $row) {
        $total = (int) $row['total'];
        $done = (int) $row['done'];
        $item = clean_user($row);
        $item['stats'] = [
            'total'       => $total,
            'done'        => $done,
            'pending'     => (int) $row['pending'],
            'in_progress' => (int) $row['in_progress'],
            'overdue'     => (int) $row['overdue'],
            'done_month'  => (int) $row['done_month'],
            'percent'     => $total > 0 ? (int) round($done / $total * 100) : 0,
        ];
        $out[] = $item;
    }
    return ['users' => $out];
}

/** الأدوار التي يمكن للمستخدم الحالي منحها أو تعديلها. */
function assert_can_manage_role(array $actor, string $targetRole, string $newRole): void
{
    if (is_owner($actor)) {
        return;
    }
    $elevated = ['owner', 'admin'];
    if (in_array($targetRole, $elevated, true) || in_array($newRole, $elevated, true)) {
        fail('تعديل حسابات الإدارة متاح للمسؤول فقط.', 403);
    }
}

function active_owner_count(): int
{
    return (int) db()->query("SELECT COUNT(*) FROM users WHERE role = 'owner' AND is_active = 1")->fetchColumn();
}

function action_users_create(): array
{
    $admin = require_cap('users.manage');
    $body = request_body();

    $name = input_str($body['name'] ?? '', 100);
    $email = strtolower(input_str($body['email'] ?? '', 190));
    $password = (string) ($body['password'] ?? '');
    $phone = input_str($body['phone'] ?? '', 30);
    $role = valid_choice($body['role'] ?? 'employee', ['owner', 'admin', 'employee'], 'employee');
    $jobTitle = input_str($body['job_title'] ?? '', 100);

    if (in_array($role, ['owner', 'admin'], true) && !is_owner($admin)) {
        fail('إنشاء حساب إداري متاح للمسؤول فقط.', 403);
    }

    $permissionsJson = '';
    if (is_owner($admin) && array_key_exists('permissions', $body)) {
        $clean = sanitize_permission_overrides($body['permissions']);
        $permissionsJson = ($clean['grant'] || $clean['revoke']) ? json_encode($clean, JSON_UNESCAPED_UNICODE) : '';
    }

    if (function_exists('mb_strlen') ? mb_strlen($name) < 2 : strlen($name) < 2) {
        fail('يرجى إدخال اسم العضو.');
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('البريد الإلكتروني غير صحيح.');
    }
    if (strlen($password) < 6) {
        fail('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
    }

    try {
        $stmt = db()->prepare('INSERT INTO users (name, email, phone, password_hash, role, permissions, job_title, avatar_color, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)');
        $stmt->execute([
            $name,
            $email,
            normalize_phone($phone),
            password_hash($password, PASSWORD_DEFAULT),
            $role,
            $permissionsJson,
            $jobTitle,
            AVATAR_COLORS[array_rand(AVATAR_COLORS)],
            now(),
        ]);
    } catch (PDOException $e) {
        if (str_contains($e->getMessage(), 'UNIQUE')) {
            fail('هذا البريد الإلكتروني مسجل بالفعل.', 409);
        }
        throw $e;
    }

    $id = (int) db()->lastInsertId();
    log_activity((int) $admin['id'], 'user.created', 'user', $id, ['name' => $name]);
    $user = get_user_by_id($id);
    return ['user' => clean_user($user)];
}

function action_users_update(): array
{
    $admin = require_cap('users.manage');
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('العضو غير محدد.');
    }
    $target = get_user_by_id($id);
    if (!$target) {
        fail('العضو غير موجود.', 404);
    }

    $name = input_str($body['name'] ?? $target['name'], 100);
    $email = strtolower(input_str($body['email'] ?? $target['email'], 190));
    $phone = input_str($body['phone'] ?? $target['phone'], 30);
    $role = valid_choice($body['role'] ?? $target['role'], ['owner', 'admin', 'employee'], $target['role']);
    $jobTitle = input_str($body['job_title'] ?? $target['job_title'], 100);
    $isActive = array_key_exists('is_active', $body)
        ? ((bool) $body['is_active'] ? 1 : 0)
        : (int) $target['is_active'];

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('البريد الإلكتروني غير صحيح.');
    }

    $isSelf = (int) $target['id'] === (int) $admin['id'];
    if (!$isSelf || $role !== $target['role']) {
        assert_can_manage_role($admin, (string) $target['role'], $role);
    }

    if ($isSelf) {
        if (role_level($role) < role_level((string) $target['role'])) {
            fail('لا يمكنك تقليل صلاحية حسابك الشخصي.', 403);
        }
        if ($isActive !== 1) {
            fail('لا يمكنك إيقاف حسابك الشخصي.', 403);
        }
    }
    if ($target['role'] === 'owner' && ($role !== 'owner' || $isActive !== 1)) {
        if (active_owner_count() <= 1) {
            fail('يجب أن يبقى مسؤول واحد على الأقل في النظام.', 403);
        }
    }

    $permissionsJson = (string) ($target['permissions'] ?? '');
    if (is_owner($admin) && array_key_exists('permissions', $body)) {
        $clean = sanitize_permission_overrides($body['permissions']);
        $permissionsJson = ($clean['grant'] || $clean['revoke']) ? json_encode($clean, JSON_UNESCAPED_UNICODE) : '';
    }
    if ($role === 'owner') {
        $permissionsJson = '';
    }

    try {
        $stmt = db()->prepare('UPDATE users SET name = ?, email = ?, phone = ?, role = ?, permissions = ?, job_title = ?, is_active = ? WHERE id = ?');
        $stmt->execute([$name, $email, normalize_phone($phone), $role, $permissionsJson, $jobTitle, $isActive, $id]);
    } catch (PDOException $e) {
        if (str_contains($e->getMessage(), 'UNIQUE')) {
            fail('هذا البريد الإلكتروني مستخدم من قبل عضو آخر.', 409);
        }
        throw $e;
    }

    $newPassword = (string) ($body['password'] ?? '');
    if ($newPassword !== '') {
        if (strlen($newPassword) < 6) {
            fail('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
        }
        $stmt = db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
        $stmt->execute([password_hash($newPassword, PASSWORD_DEFAULT), $id]);
        revoke_user_remember_tokens((int) $id);
    }

    log_activity((int) $admin['id'], 'user.updated', 'user', $id, ['name' => $name]);
    if ($isActive !== 1) {
        revoke_user_remember_tokens((int) $id);
    }
    return ['user' => clean_user(get_user_by_id($id))];
}

function action_users_delete(): array
{
    $admin = require_cap('users.manage');
    $body = request_body();
    $id = input_int($body['id'] ?? null);
    if (!$id) {
        fail('العضو غير محدد.');
    }
    if ($id === (int) $admin['id']) {
        fail('لا يمكنك حذف حسابك الشخصي.');
    }
    $target = get_user_by_id($id);
    if (!$target) {
        fail('العضو غير موجود.', 404);
    }
    assert_can_manage_role($admin, (string) $target['role'], (string) $target['role']);
    if ($target['role'] === 'owner' && active_owner_count() <= 1) {
        fail('يجب أن يبقى مسؤول واحد على الأقل في النظام.', 403);
    }

    $stmt = db()->prepare('DELETE FROM users WHERE id = ?');
    $stmt->execute([$id]);
    log_activity((int) $admin['id'], 'user.deleted', 'user', $id, ['name' => $target['name']]);
    return ['ok' => true];
}
