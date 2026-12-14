<?php
/**
 * منطق المهام المتكررة (يومي، أسبوعي، شهري، ...).
 */
declare(strict_types=1);

function task_recurrences(): array
{
    return ['none', 'daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'];
}

function recurrence_label(string $recurrence): string
{
    return [
        'none'      => 'بدون تكرار',
        'daily'     => 'يوميًا',
        'weekly'    => 'أسبوعيًا',
        'biweekly'  => 'كل أسبوعين',
        'monthly'   => 'شهريًا',
        'quarterly' => 'كل 3 أشهر',
        'yearly'    => 'سنويًا',
    ][$recurrence] ?? 'بدون تكرار';
}

/** إضافة أشهر مع الحفاظ على يوم الشهر (31 يناير ← 28 فبراير). */
function add_months_clamped(DateTimeImmutable $base, int $months): DateTimeImmutable
{
    $day = (int) $base->format('j');
    $first = $base->modify('first day of this month')->modify("+{$months} months");
    $daysInMonth = (int) $first->format('t');
    return $first->setDate((int) $first->format('Y'), (int) $first->format('n'), min($day, $daysInMonth));
}

function next_occurrence(DateTimeImmutable $base, string $recurrence): ?DateTimeImmutable
{
    switch ($recurrence) {
        case 'daily':     return $base->modify('+1 day');
        case 'weekly':    return $base->modify('+7 days');
        case 'biweekly':  return $base->modify('+14 days');
        case 'monthly':   return add_months_clamped($base, 1);
        case 'quarterly': return add_months_clamped($base, 3);
        case 'yearly':    return add_months_clamped($base, 12);
        default:          return null;
    }
}

/**
 * تاريخ النسخة التالية من المهمة، مع تجاوز التواريخ الماضية
 * حتى لا تتكدس مهام متأخرة عند اكتمال مهمة متكررة بعد فترة.
 */
function next_due_date(?string $dueDate, string $recurrence): ?string
{
    if ($recurrence === 'none' || !in_array($recurrence, task_recurrences(), true)) {
        return null;
    }
    $base = $dueDate
        ? new DateTimeImmutable($dueDate . ' 00:00:00')
        : new DateTimeImmutable('today');

    $limit = today();
    $next = next_occurrence($base, $recurrence);
    $guard = 0;
    while ($next !== null && $next->format('Y-m-d') <= $limit && $guard < 3000) {
        $next = next_occurrence($next, $recurrence);
        $guard++;
    }
    return $next?->format('Y-m-d');
}

/**
 * إنشاء النسخة التالية من مهمة متكررة بعد اكتمالها.
 * لا ينشئ نسخة إذا كانت هناك نسخة مفتوحة لنفس السلسلة.
 */
function spawn_next_occurrence(array $task): ?int
{
    $recurrence = (string) $task['recurrence'];
    if ($recurrence === 'none' || !in_array($recurrence, task_recurrences(), true)) {
        return null;
    }
    $seriesId = $task['series_id'] ?: new_series_id();
    if (!$task['series_id']) {
        $up = db()->prepare('UPDATE tasks SET series_id = ? WHERE id = ?');
        $up->execute([$seriesId, (int) $task['id']]);
    }

    $check = db()->prepare("SELECT id FROM tasks WHERE series_id = ? AND status != 'done' AND id != ? LIMIT 1");
    $check->execute([$seriesId, (int) $task['id']]);
    if ($check->fetchColumn()) {
        return null;
    }

    $due = next_due_date($task['due_date'] ?: null, $recurrence);
    if ($due === null) {
        return null;
    }

    $stmt = db()->prepare('INSERT INTO tasks
        (project_id, parent_id, title, description, note, assignee_id, created_by, priority, status, due_date,
         recurrence, series_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $task['project_id'] !== null ? (int) $task['project_id'] : null,
        $task['parent_id'] !== null ? (int) $task['parent_id'] : null,
        $task['title'],
        $task['description'],
        (string) ($task['note'] ?? ''),
        $task['assignee_id'] !== null ? (int) $task['assignee_id'] : null,
        $task['created_by'] !== null ? (int) $task['created_by'] : null,
        $task['priority'],
        'pending',
        $due,
        $recurrence,
        $seriesId,
        now(),
        now(),
    ]);

    return (int) db()->lastInsertId();
}
