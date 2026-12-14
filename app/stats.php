<?php
/**
 * إحصائيات المهام والإنجاز.
 */
declare(strict_types=1);

function task_counts(?int $assigneeId = null, ?int $projectId = null): array
{
    $where = [];
    $params = [];
    if ($assigneeId !== null) {
        $where[] = 'assignee_id = ?';
        $params[] = $assigneeId;
    }
    if ($projectId !== null) {
        $where[] = 'project_id = ?';
        $params[] = $projectId;
    }
    $whereSql = $where ? ' WHERE ' . implode(' AND ', $where) : '';

    $monthStart = date('Y-m-01') . ' 00:00:00';
    $sql = "SELECT
        COUNT(*) AS total,
        COALESCE(SUM(status = 'done'), 0) AS done,
        COALESCE(SUM(status = 'pending'), 0) AS pending,
        COALESCE(SUM(status = 'in_progress'), 0) AS in_progress,
        COALESCE(SUM(status != 'done' AND due_date IS NOT NULL AND due_date < ?), 0) AS overdue,
        COALESCE(SUM(status = 'done' AND completed_at IS NOT NULL AND completed_at >= ?), 0) AS done_month
        FROM tasks" . $whereSql;

    $stmt = db()->prepare($sql);
    $stmt->execute(array_merge([today(), $monthStart], $params));
    $row = $stmt->fetch() ?: [];
    $counts = [];
    foreach (['total', 'done', 'pending', 'in_progress', 'overdue', 'done_month'] as $key) {
        $counts[$key] = (int) ($row[$key] ?? 0);
    }
    $counts['percent'] = $counts['total'] > 0
        ? (int) round($counts['done'] / $counts['total'] * 100)
        : 0;
    $counts['month_percent'] = $counts['total'] > 0
        ? (int) round($counts['done_month'] / $counts['total'] * 100)
        : 0;
    return $counts;
}

function team_performance(): array
{
    $monthStart = date('Y-m-01') . ' 00:00:00';
    $sql = "SELECT u.id, u.name, u.avatar_color, u.role, u.job_title, u.phone,
        COALESCE(COUNT(t.id), 0) AS total,
        COALESCE(SUM(t.status = 'done'), 0) AS done,
        COALESCE(SUM(t.status = 'pending'), 0) AS pending,
        COALESCE(SUM(t.status = 'in_progress'), 0) AS in_progress,
        COALESCE(SUM(t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date < ?), 0) AS overdue,
        COALESCE(SUM(t.status = 'done' AND t.completed_at IS NOT NULL AND t.completed_at >= ?), 0) AS done_month
        FROM users u
        LEFT JOIN tasks t ON t.assignee_id = u.id
        WHERE u.is_active = 1
        GROUP BY u.id
        ORDER BY done DESC, total DESC, u.name ASC";
    $stmt = db()->prepare($sql);
    $stmt->execute([today(), $monthStart]);
    $rows = $stmt->fetchAll();
    $out = [];
    foreach ($rows as $row) {
        $total = (int) $row['total'];
        $done = (int) $row['done'];
        $out[] = [
            'id'           => (int) $row['id'],
            'name'         => $row['name'],
            'avatar_color' => $row['avatar_color'],
            'role'         => $row['role'],
            'job_title'    => $row['job_title'],
            'phone'        => $row['phone'],
            'total'        => $total,
            'done'         => $done,
            'pending'      => (int) $row['pending'],
            'in_progress'  => (int) $row['in_progress'],
            'overdue'      => (int) $row['overdue'],
            'done_month'   => (int) $row['done_month'],
            'percent'      => $total > 0 ? (int) round($done / $total * 100) : 0,
        ];
    }
    return $out;
}

function weekly_completions(?int $assigneeId = null, int $days = 7): array
{
    $days = max(1, min(31, $days));
    $start = date('Y-m-d', strtotime('-' . ($days - 1) . ' days'));
    $sql = "SELECT substr(completed_at, 1, 10) AS day, COUNT(*) AS count
        FROM tasks
        WHERE status = 'done' AND completed_at IS NOT NULL AND substr(completed_at, 1, 10) >= ?";
    $params = [$start];
    if ($assigneeId !== null) {
        $sql .= ' AND assignee_id = ?';
        $params[] = $assigneeId;
    }
    $sql .= ' GROUP BY day';
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $map[$row['day']] = (int) $row['count'];
    }

    $weekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    $out = [];
    for ($i = $days - 1; $i >= 0; $i--) {
        $ts = strtotime("-{$i} days");
        $date = date('Y-m-d', $ts);
        $out[] = [
            'date'  => $date,
            'label' => $weekdays[(int) date('w', $ts)],
            'count' => $map[$date] ?? 0,
        ];
    }
    return $out;
}

function project_stats_map(): array
{
    $stmt = db()->query("SELECT project_id,
        COUNT(*) AS total,
        COALESCE(SUM(status = 'done'), 0) AS done,
        COALESCE(SUM(status != 'done' AND due_date IS NOT NULL AND due_date < date('now')), 0) AS overdue
        FROM tasks WHERE project_id IS NOT NULL GROUP BY project_id");
    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $total = (int) $row['total'];
        $done = (int) $row['done'];
        $map[(int) $row['project_id']] = [
            'total'   => $total,
            'done'    => $done,
            'overdue' => (int) $row['overdue'],
            'percent' => $total > 0 ? (int) round($done / $total * 100) : 0,
        ];
    }
    return $map;
}

function project_member_progress(int $projectId): array
{
    $stmt = db()->prepare('SELECT u.id, u.name, u.avatar_color, u.job_title, u.role
        FROM project_members pm JOIN users u ON u.id = pm.user_id
        WHERE pm.project_id = ?');
    $stmt->execute([$projectId]);
    $members = [];
    foreach ($stmt->fetchAll() as $row) {
        $members[(int) $row['id']] = [
            'id'           => (int) $row['id'],
            'name'         => $row['name'],
            'avatar_color' => $row['avatar_color'],
            'job_title'    => $row['job_title'],
            'role'         => $row['role'],
            'total'        => 0,
            'done'         => 0,
            'overdue'      => 0,
        ];
    }

    $stmt = db()->prepare("SELECT assignee_id,
            COUNT(*) AS total,
            COALESCE(SUM(status = 'done'), 0) AS done,
            COALESCE(SUM(status != 'done' AND due_date IS NOT NULL AND due_date < date('now')), 0) AS overdue
        FROM tasks
        WHERE project_id = ?
        GROUP BY assignee_id");
    $stmt->execute([$projectId]);
    $unassigned = ['total' => 0, 'done' => 0, 'overdue' => 0];
    foreach ($stmt->fetchAll() as $row) {
        $aid = $row['assignee_id'] !== null ? (int) $row['assignee_id'] : null;
        $total = (int) $row['total'];
        $done = (int) $row['done'];
        $overdue = (int) $row['overdue'];
        if ($aid === null) {
            $unassigned = ['total' => $total, 'done' => $done, 'overdue' => $overdue];
            continue;
        }
        if (!isset($members[$aid])) {
            $uStmt = db()->prepare('SELECT id, name, avatar_color, job_title, role FROM users WHERE id = ?');
            $uStmt->execute([$aid]);
            $uRow = $uStmt->fetch();
            if (!$uRow) {
                continue;
            }
            $members[$aid] = [
                'id'           => (int) $uRow['id'],
                'name'         => $uRow['name'],
                'avatar_color' => $uRow['avatar_color'],
                'job_title'    => $uRow['job_title'],
                'role'         => $uRow['role'],
                'total'        => 0,
                'done'         => 0,
                'overdue'      => 0,
            ];
        }
        $members[$aid]['total'] = $total;
        $members[$aid]['done'] = $done;
        $members[$aid]['overdue'] = $overdue;
    }

    $out = [];
    foreach ($members as $member) {
        $total = $member['total'];
        $done = $member['done'];
        $member['percent'] = $total > 0 ? (int) round($done / $total * 100) : 0;
        $out[] = $member;
    }
    usort($out, static function (array $a, array $b): int {
        if ($a['percent'] !== $b['percent']) {
            return $b['percent'] <=> $a['percent'];
        }
        return strcmp((string) $a['name'], (string) $b['name']);
    });

    if ($unassigned['total'] > 0) {
        $total = $unassigned['total'];
        $done = $unassigned['done'];
        $out[] = [
            'id'           => null,
            'name'         => 'غير مسند',
            'avatar_color' => '#94a3b8',
            'job_title'    => 'مهام بدون مسؤول',
            'role'         => 'unassigned',
            'total'        => $total,
            'done'         => $done,
            'overdue'      => $unassigned['overdue'],
            'percent'      => $total > 0 ? (int) round($done / $total * 100) : 0,
        ];
    }
    return $out;
}
