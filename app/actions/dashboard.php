<?php
/**
 * لوحة التحكم: إحصائيات، مهام اليوم، أداء الفريق، وآخر النشاطات.
 */
declare(strict_types=1);

function dashboard_tasks_query(string $extraWhere, array $params, ?int $assigneeId, int $limit = 8): array
{
    $sql = task_select_sql() . ' WHERE ' . $extraWhere;
    if ($assigneeId !== null) {
        $sql .= ' AND t.assignee_id = ?';
        $params[] = $assigneeId;
    }
    $sql .= ' ORDER BY (t.due_date IS NULL), t.due_date ASC, t.id DESC LIMIT ' . max(1, min(50, $limit));
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return array_map('json_public_task', $stmt->fetchAll());
}

function dashboard_activity(?int $onlyUserId = null, int $limit = 12): array
{
    $sql = 'SELECT a.*, u.name AS user_name, u.avatar_color AS user_color
        FROM activity a LEFT JOIN users u ON u.id = a.user_id';
    $params = [];
    if ($onlyUserId !== null) {
        $sql .= ' WHERE a.user_id = ?';
        $params[] = $onlyUserId;
    }
    $sql .= ' ORDER BY a.id DESC LIMIT ' . max(1, min(50, $limit));
    $stmt = db()->prepare($sql);
    $stmt->execute($params);

    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[] = [
            'id'           => (int) $row['id'],
            'user_id'      => $row['user_id'] !== null ? (int) $row['user_id'] : null,
            'user_name'    => $row['user_name'] ?? 'النظام',
            'user_color'   => $row['user_color'] ?? '#94a3b8',
            'action'       => $row['action'],
            'entity'       => $row['entity'],
            'entity_id'    => $row['entity_id'] !== null ? (int) $row['entity_id'] : null,
            'meta'         => $row['meta'] ? json_decode($row['meta'], true) : null,
            'created_at'   => $row['created_at'],
        ];
    }
    return $out;
}

function action_dashboard(): array
{
    $user = require_user();
    $isAdmin = is_admin($user);
    $scope = $isAdmin ? null : (int) $user['id'];

    $stats = task_counts($scope);
    $week = weekly_completions($scope);

    $todayTasks = dashboard_tasks_query("t.due_date = ? AND t.status != 'done'", [today()], $scope, 8);
    $overdue = dashboard_tasks_query("t.due_date IS NOT NULL AND t.due_date < ? AND t.status != 'done'", [today()], $scope, 8);
    $upcoming = dashboard_tasks_query("t.due_date > ? AND t.due_date <= ? AND t.status != 'done'", [today(), date('Y-m-d', strtotime('+7 days'))], $scope, 8);

    $projects = projects_with_meta();
    if (!$isAdmin) {
        $mine = [];
        foreach ($projects as $project) {
            $isMember = false;
            foreach ($project['members'] as $member) {
                if ((int) $member['id'] === (int) $user['id']) {
                    $isMember = true;
                    break;
                }
            }
            if ($isMember || (int) $project['stats']['total'] > 0) {
                $project['my_stats'] = task_counts((int) $user['id'], (int) $project['id']);
                $mine[] = $project;
            }
        }
        $projects = $mine;
    }

    $data = [
        'role'      => $user['role'],
        'stats'     => $stats,
        'week'      => $week,
        'today'     => $todayTasks,
        'overdue'   => $overdue,
        'upcoming'  => $upcoming,
        'projects'  => $projects,
        'activity'  => dashboard_activity($isAdmin ? null : (int) $user['id'], $isAdmin ? 14 : 8),
    ];

    if ($isAdmin) {
        $data['team'] = team_performance();
        $data['unassigned'] = (int) db()->query('SELECT COUNT(*) FROM tasks WHERE assignee_id IS NULL AND status != \'done\'')->fetchColumn();
    }

    return $data;
}
