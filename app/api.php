<?php
/**
 * موزّع طلبات الـ API.
 */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';
require __DIR__ . '/actions/auth.php';
require __DIR__ . '/actions/users.php';
require __DIR__ . '/actions/projects.php';
require __DIR__ . '/actions/tasks.php';
require __DIR__ . '/actions/notifications.php';
require __DIR__ . '/actions/dashboard.php';
require __DIR__ . '/actions/settings.php';
require __DIR__ . '/tokens.php';

function api_dispatch(string $action): array
{
    $actions = [
        'me'               => 'action_me',
        'login'            => 'action_login',
        'register'         => 'action_register',
        'logout'           => 'action_logout',

        'profile.update'   => 'action_profile_update',
        'profile.password' => 'action_profile_password',

        'users.list'       => 'action_users_list',
        'users.create'     => 'action_users_create',
        'users.update'     => 'action_users_update',
        'users.delete'     => 'action_users_delete',

        'projects.list'    => 'action_projects_list',
        'projects.get'     => 'action_projects_get',
        'projects.create'  => 'action_projects_create',
        'projects.update'  => 'action_projects_update',
        'projects.access'  => 'action_projects_access',
        'projects.delete'  => 'action_projects_delete',

        'tasks.list'       => 'action_tasks_list',
        'tasks.tree'       => 'action_tasks_tree',
        'tasks.history'    => 'action_tasks_history',
        'tasks.get'        => 'action_tasks_get',
        'tasks.create'     => 'action_tasks_create',
        'tasks.update'     => 'action_tasks_update',
        'tasks.delete'     => 'action_tasks_delete',
        'tasks.status'     => 'action_tasks_status',
        'tasks.note'       => 'action_tasks_note',
        'tasks.comment'    => 'action_tasks_comment',
        'tasks.resolve_suggestion' => 'action_tasks_resolve_suggestion',

        'dashboard'        => 'action_dashboard',
        'notifications'    => 'action_notifications',

        'settings.get'     => 'action_settings_get',
        'settings.save'    => 'action_settings_save',
        'whatsapp.prepare' => 'action_whatsapp_prepare',
        'whatsapp.send'    => 'action_whatsapp_send',
        'whatsapp.test'    => 'action_whatsapp_test',
        'export'           => 'action_export',

        'tokens.list'      => 'action_tokens_list',
        'tokens.create'    => 'action_tokens_create',
        'tokens.revoke'    => 'action_tokens_revoke',
    ];

    if (!isset($actions[$action])) {
        fail('طلب غير معروف.', 404);
    }

    authenticate_bearer();

    $public = ['me', 'login', 'register'];
    if (!in_array($action, $public, true)) {
        if (!current_user()) {
            fail('يجب تسجيل الدخول للمتابعة.', 401);
        }
        if (!is_bearer_request()) {
            csrf_check();
        }
    }

    return $actions[$action]();
}
