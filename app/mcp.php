<?php
/**
 * خادم MCP (Model Context Protocol) فوق HTTP — JSON-RPC 2.0.
 * يمرّر أدوات النموذج إلى نفس منطق الـ API الداخلي، بمصادقة مفتاح Bearer.
 */
declare(strict_types=1);

function mcp_rpc_result(mixed $id, mixed $result): array
{
    return ['jsonrpc' => '2.0', 'id' => $id, 'result' => $result];
}

function mcp_rpc_error(mixed $id, int $code, string $message): array
{
    return ['jsonrpc' => '2.0', 'id' => $id, 'error' => ['code' => $code, 'message' => $message]];
}

function mcp_schema(array $props = [], array $required = []): array
{
    return [
        'type'       => 'object',
        'properties' => $props ?: new stdClass(),
        'required'   => $required,
        'additionalProperties' => false,
    ];
}

function mcp_prop(string $type, string $desc, array $extra = []): array
{
    return array_merge(['type' => $type, 'description' => $desc], $extra);
}

function mcp_int(string $desc): array
{
    return mcp_prop('integer', $desc);
}

function mcp_enum(string $desc, array $values): array
{
    return mcp_prop('string', $desc, ['enum' => $values]);
}

function mcp_text(string $desc): array
{
    return mcp_prop('string', $desc);
}

function mcp_bool(string $desc): array
{
    return mcp_prop('boolean', $desc);
}

function mcp_tool(string $name, string $action, string $description, array $props = [], array $required = []): array
{
    return [
        'name'        => $name,
        'description' => $description,
        'inputSchema' => mcp_schema($props, $required),
        'action'      => $action,
    ];
}

function mcp_permissions_schema(): array
{
    $caps = array_keys(CAPABILITIES);
    return [
        'type'        => 'object',
        'description' => 'صلاحيات دقيقة فوق صلاحيات الدور: grant لمنح، revoke لسحب',
        'properties'  => [
            'grant'  => ['type' => 'array', 'items' => ['type' => 'string', 'enum' => $caps], 'description' => 'صلاحيات إضافية'],
            'revoke' => ['type' => 'array', 'items' => ['type' => 'string', 'enum' => $caps], 'description' => 'صلاحيات مسحوبة'],
        ],
        'additionalProperties' => false,
    ];
}

function mcp_tools(): array
{
    return [
        mcp_tool('projects_list', 'projects.list',
            'اعرض المشاريع التي يراها المستخدم الحالي مع إحصائياتها وأعضائها.'),
        mcp_tool('project_get', 'projects.get',
            'تفاصيل مشروع واحد مع أعضائه وتقدمهم وكل مهامه الظاهرة.',
            ['id' => mcp_int('معرّف المشروع')], ['id']),
        mcp_tool('project_access', 'projects.access',
            'اضبط من يرى المشروع (مدير النظام فقط): قائمة كاملة بمعرّفات المستخدمين المسموح لهم.',
            [
                'id'         => mcp_int('معرّف المشروع'),
                'member_ids' => mcp_prop('array', 'معرّفات المستخدمين الذين يرون المشروع', ['items' => ['type' => 'integer']]),
            ], ['id', 'member_ids']),

        mcp_tool('tasks_list', 'tasks.list',
            'اعرض المهام مع فلاتر متقدمة: المشروع، الحالة، المسؤول، الأولوية، الموعد، البحث، المهام الرئيسية أو الفرعية.',
            [
                'project_id'   => mcp_int('معرّف المشروع'),
                'status'       => mcp_enum('حالة المهمة', ['pending', 'in_progress', 'done']),
                'assignee_id'  => mcp_int('معرّف المسؤول عن المهمة'),
                'priority'     => mcp_enum('الأولوية', ['low', 'medium', 'high', 'urgent']),
                'due'          => mcp_enum('فلتر الموعد', ['today', 'week', 'overdue', 'upcoming']),
                'search'       => mcp_text('بحث في العنوان والوصف والملاحظات والعميل والموقع'),
                'parent_id'    => mcp_text('رقم المهمة الأم، أو root لعرض المهام الرئيسية فقط'),
                'has_note'     => mcp_bool('عرض المهام التي لها ملاحظة فقط'),
                'has_subtasks' => mcp_bool('عرض المهام التي لها مهام فرعية فقط'),
                'include_done' => mcp_bool('تضمين المهام المكتملة (افتراضي نعم)'),
                'sort'         => mcp_enum('الترتيب', ['smart', 'due', 'priority', 'created', 'updated', 'title', 'status']),
                'inquiry'      => mcp_enum('المهام التي عليها استفسار أو اقتراح مفتوح', ['open']),
            ]),
        mcp_tool('tasks_tree', 'tasks.tree',
            'شجرة مهام مشروع: كل المهام بمستوياتها مسطحة، وكل صف فيه parent_id.',
            ['project_id' => mcp_int('معرّف المشروع')], ['project_id']),
        mcp_tool('tasks_history', 'tasks.history',
            'سجل المهام المكتملة: من نفّذها، متى، وملاحظات الإنجاز.',
            [
                'project_id'  => mcp_int('معرّف المشروع'),
                'assignee_id' => mcp_int('معرّف العضو'),
                'search'      => mcp_text('بحث في العنوان والملاحظات'),
                'limit'       => mcp_int('عدد النتائج (1-500)'),
            ]),
        mcp_tool('task_get', 'tasks.get',
            'تفاصيل مهمة واحدة: البيانات الكاملة، المهام الفرعية، المحادثات، وسجل التغييرات.',
            ['id' => mcp_int('معرّف المهمة')], ['id']),
        mcp_tool('task_create', 'tasks.create',
            'أنشئ مهمة جديدة، أو مهمة فرعية عند تمرير parent_id (يرث المشروع من المهمة الأم).',
            [
                'title'         => mcp_text('عنوان المهمة (إلزامي)'),
                'description'   => mcp_text('وصف تفصيلي'),
                'note'          => mcp_text('ملاحظة يدوية داخلية'),
                'client_name'   => mcp_text('العميل أو الجهة'),
                'site_location' => mcp_text('موقع العمل'),
                'project_id'    => mcp_int('معرّف المشروع'),
                'parent_id'     => mcp_int('معرّف المهمة الأم'),
                'assignee_id'   => mcp_int('معرّف العضو المسند إليه'),
                'priority'      => mcp_enum('الأولوية', ['low', 'medium', 'high', 'urgent']),
                'due_date'      => mcp_text('تاريخ الاستحقاق YYYY-MM-DD'),
                'recurrence'    => mcp_enum('التكرار', ['none', 'daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']),
            ], ['title']),
        mcp_tool('task_update', 'tasks.update',
            'عدّل مهمة موجودة أو أعد إسنادها أو انقلها تحت مهمة أم أخرى.',
            [
                'id'            => mcp_int('معرّف المهمة'),
                'title'         => mcp_text('عنوان المهمة'),
                'description'   => mcp_text('وصف تفصيلي'),
                'note'          => mcp_text('ملاحظة يدوية داخلية'),
                'client_name'   => mcp_text('العميل أو الجهة'),
                'site_location' => mcp_text('موقع العمل'),
                'project_id'    => mcp_int('معرّف المشروع'),
                'parent_id'     => mcp_int('معرّف المهمة الأم (null لفصلها)'),
                'assignee_id'   => mcp_int('معرّف العضو المسند إليه'),
                'priority'      => mcp_enum('الأولوية', ['low', 'medium', 'high', 'urgent']),
                'due_date'      => mcp_text('تاريخ الاستحقاق YYYY-MM-DD'),
                'recurrence'    => mcp_enum('التكرار', ['none', 'daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']),
                'status'        => mcp_enum('الحالة', ['pending', 'in_progress', 'done']),
            ], ['id']),
        mcp_tool('task_status', 'tasks.status',
            'غيّر حالة مهمة (قيد الانتظار / جاري التنفيذ / مكتملة) مع ملاحظة إنجاز اختيارية.',
            [
                'id'     => mcp_int('معرّف المهمة'),
                'status' => mcp_enum('الحالة الجديدة', ['pending', 'in_progress', 'done']),
                'note'   => mcp_text('ملاحظة الإنجاز'),
            ], ['id', 'status']),
        mcp_tool('task_note', 'tasks.note',
            'احفظ أو عدّل الملاحظة اليدوية على المهمة.',
            ['id' => mcp_int('معرّف المهمة'), 'note' => mcp_text('نص الملاحظة (فارغ للمسح)')], ['id', 'note']),
        mcp_tool('task_comment', 'tasks.comment',
            'أضف تعليقًا أو استفسارًا موجّهًا لعضو أو اقتراحًا على المهمة.',
            [
                'id'             => mcp_int('معرّف المهمة'),
                'body'           => mcp_text('نص الرسالة'),
                'kind'           => mcp_enum('النوع', ['comment', 'inquiry', 'suggestion']),
                'target_user_id' => mcp_int('لمن يوجّه الاستفسار (المسؤول أو طالب المهمة)'),
            ], ['id', 'body']),
        mcp_tool('suggestion_resolve', 'tasks.resolve_suggestion',
            'اقبل أو ارفض اقتراحًا (id هو معرّف التعليق من task_get).',
            [
                'id'     => mcp_int('معرّف الاقتراح (التعليق)'),
                'status' => mcp_enum('القرار', ['accepted', 'rejected']),
            ], ['id', 'status']),
        mcp_tool('task_delete', 'tasks.delete',
            'احذف مهمة نهائيًا (تنجح مهامها الفرعية وتُفصل عنها).',
            ['id' => mcp_int('معرّف المهمة')], ['id']),
        mcp_tool('users_list', 'users.list',
            'اعرض أعضاء الفريق (لاختيار المسؤول أو وجهة الاستفسار).'),
        mcp_tool('user_create', 'users.create',
            'أنشئ عضوًا جديدًا. منح الأدوار الإدارية والصلاحيات الدقيقة متاح للمسؤول فقط.',
            [
                'name'        => mcp_text('الاسم الكامل'),
                'email'       => mcp_text('البريد الإلكتروني'),
                'password'    => mcp_text('كلمة المرور (6 أحرف على الأقل)'),
                'phone'       => mcp_text('رقم واتساب'),
                'role'        => mcp_enum('الدور', ['employee', 'admin', 'owner']),
                'job_title'   => mcp_text('المسمى الوظيفي'),
                'permissions' => mcp_permissions_schema(),
            ], ['name', 'email', 'password']),
        mcp_tool('user_update', 'users.update',
            'عدّل عضوًا: الاسم، البريد، الدور، الصلاحيات الدقيقة، التفعيل، أو كلمة المرور.',
            [
                'id'          => mcp_int('معرّف العضو'),
                'name'        => mcp_text('الاسم الكامل'),
                'email'       => mcp_text('البريد الإلكتروني'),
                'phone'       => mcp_text('رقم واتساب'),
                'role'        => mcp_enum('الدور', ['employee', 'admin', 'owner']),
                'job_title'   => mcp_text('المسمى الوظيفي'),
                'is_active'   => mcp_bool('تفعيل الحساب أو إيقافه'),
                'password'    => mcp_text('كلمة مرور جديدة'),
                'permissions' => mcp_permissions_schema(),
            ], ['id']),
        mcp_tool('user_delete', 'users.delete',
            'احذف عضوًا نهائيًا (تبقى مهامه دون مسؤول).',
            ['id' => mcp_int('معرّف العضو')], ['id']),
        mcp_tool('dashboard', 'dashboard',
            'ملخص لوحة التحكم: أعداد المهام، المتأخرة، اليوم، وإنجاز الفريق.'),
        mcp_tool('notifications', 'notifications',
            'مركز الإشعارات: المتأخرة، المستحقة اليوم، غير المسندة، والاستفسارات والاقتراحات.'),
    ];
}

function mcp_tool_map(): array
{
    $map = [];
    foreach (mcp_tools() as $tool) {
        $map[$tool['name']] = $tool;
    }
    return $map;
}

function mcp_handle_request(array $request, int &$generation): ?array
{
    $id = $request['id'] ?? null;
    $method = (string) ($request['method'] ?? '');
    $params = is_array($request['params'] ?? null) ? $request['params'] : [];

    switch ($method) {
        case 'initialize':
            header('Mcp-Session-Id: ' . bin2hex(random_bytes(16)));
            $requested = (string) ($params['protocolVersion'] ?? '');
            return mcp_rpc_result($id, [
                'protocolVersion' => $requested !== '' ? $requested : '2025-06-18',
                'capabilities'    => ['tools' => new stdClass()],
                'serverInfo'      => [
                    'name'    => 'fiber-tesk-manager',
                    'title'   => 'Fiber Task Manager',
                    'version' => APP_VERSION,
                ],
                'instructions'    => 'إدارة مشاريع ومهام فايبر تك: مشاريع، مهام متداخلة، ملاحظات، إسناد، استفسارات واقتراحات.',
            ]);

        case 'notifications/initialized':
        case 'notifications/cancelled':
            return null;

        case 'ping':
            return mcp_rpc_result($id, new stdClass());

        case 'tools/list':
            return mcp_rpc_result($id, ['tools' => array_map(static function (array $tool): array {
                unset($tool['action']);
                return $tool;
            }, mcp_tools())]);

        case 'tools/call':
            $name = (string) ($params['name'] ?? '');
            $args = is_array($params['arguments'] ?? null) ? $params['arguments'] : [];
            $tool = mcp_tool_map()[$name] ?? null;
            if ($tool === null) {
                return mcp_rpc_error($id, -32602, 'Unknown tool: ' . $name);
            }
            $GLOBALS['FT_REQUEST_BODY'] = $args;
            $GLOBALS['FT_REQUEST_GEN'] = ++$generation;
            try {
                $data = api_dispatch($tool['action']);
                $text = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
                return mcp_rpc_result($id, [
                    'content'           => [['type' => 'text', 'text' => $text === false ? '{}' : $text]],
                    'structuredContent' => $data,
                    'isError'           => false,
                ]);
            } catch (ApiException $e) {
                return mcp_rpc_result($id, [
                    'content' => [['type' => 'text', 'text' => $e->getMessage()]],
                    'isError' => true,
                ]);
            } catch (Throwable $e) {
                error_log('[FT-MCP] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
                return mcp_rpc_result($id, [
                    'content' => [['type' => 'text', 'text' => 'حدث خطأ غير متوقع في الخادم.']],
                    'isError' => true,
                ]);
            }

        case 'resources/list':
            return mcp_rpc_result($id, ['resources' => []]);

        case 'prompts/list':
            return mcp_rpc_result($id, ['prompts' => []]);

        default:
            return mcp_rpc_error($id, -32601, 'Method not found: ' . $method);
    }
}

/**
 * يشغّل الطلب ويعيد كتابة الرد المناسب على الخرج.
 */
function mcp_serve(): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, max-age=0');
    header('X-Content-Type-Options: nosniff');

    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        header('Allow: POST');
        http_response_code(405);
        echo json_encode(mcp_rpc_error(null, -32000, 'Use POST for MCP Streamable HTTP.'), JSON_UNESCAPED_UNICODE);
        return;
    }

    if (authenticate_bearer() === null) {
        http_response_code(401);
        echo json_encode(mcp_rpc_error(null, -32001, 'Unauthorized: send Authorization: Bearer <API token>.'), JSON_UNESCAPED_UNICODE);
        return;
    }

    $raw = (string) file_get_contents('php://input');
    $decoded = json_decode($raw, true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        http_response_code(400);
        echo json_encode(mcp_rpc_error(null, -32700, 'Parse error'), JSON_UNESCAPED_UNICODE);
        return;
    }

    $isBatch = is_array($decoded) && array_is_list($decoded);
    $requests = $isBatch ? $decoded : [$decoded];
    if ($isBatch && $requests === []) {
        http_response_code(400);
        echo json_encode(mcp_rpc_error(null, -32600, 'Invalid Request'), JSON_UNESCAPED_UNICODE);
        return;
    }

    $responses = [];
    $generation = 0;
    foreach ($requests as $request) {
        if (!is_array($request)) {
            $responses[] = mcp_rpc_error(null, -32600, 'Invalid Request');
            continue;
        }
        $response = mcp_handle_request($request, $generation);
        if ($response !== null) {
            $responses[] = $response;
        }
    }

    if ($responses === []) {
        http_response_code(202);
        return;
    }

    $payload = $isBatch ? $responses : $responses[0];
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
