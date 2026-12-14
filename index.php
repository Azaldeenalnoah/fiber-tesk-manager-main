<?php
/**
 * الصفحة الرئيسية — تُشغّل تطبيق الواجهة.
 */
declare(strict_types=1);

require __DIR__ . '/app/bootstrap.php';

$nonce = base64_encode(random_bytes(16));
$user = current_user();
$userCount = (int) db()->query('SELECT COUNT(*) FROM users')->fetchColumn();

$boot = [
    'user'      => $user ? clean_user($user) : null,
    'csrf'      => csrf_token(),
    'settings'  => public_settings(),
    'firstRun'  => $userCount === 0,
    'version'   => APP_VERSION,
];

$base = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/index.php')), '/');

header('Content-Security-Policy: default-src \'self\'; img-src \'self\' data: blob:; media-src \'self\'; '
    . 'style-src \'self\' \'unsafe-inline\' https://fonts.googleapis.com; '
    . 'font-src \'self\' https://fonts.gstatic.com data:; '
    . 'script-src \'self\' \'nonce-' . $nonce . '\'; '
    . 'connect-src \'self\'; manifest-src \'self\'; base-uri \'none\'; form-action \'self\'; frame-ancestors \'self\'');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('X-Frame-Options: SAMEORIGIN');
header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
header('Cache-Control: no-store, max-age=0');
?>
<!DOCTYPE html>
<html lang="ar" dir="rtl" data-theme="dark">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>فايبر تك — إدارة المهام</title>
    <meta name="description" content="منصة فايبر تك لإدارة مشاريع ومهام الفريق ومتابعة الإنجاز.">
    <meta name="theme-color" content="#05020c">
    <link rel="icon" type="image/svg+xml" href="<?= htmlspecialchars($base) ?>/assets/img/favicon.svg">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="<?= htmlspecialchars($base) ?>/assets/css/base.css?v=<?= APP_VERSION ?>">
    <link rel="stylesheet" href="<?= htmlspecialchars($base) ?>/assets/css/pages.css?v=<?= APP_VERSION ?>">
    <link rel="stylesheet" href="<?= htmlspecialchars($base) ?>/assets/css/responsive.css?v=<?= APP_VERSION ?>">
    <link rel="stylesheet" href="<?= htmlspecialchars($base) ?>/assets/css/premium.css?v=<?= APP_VERSION ?>">
</head>
<body>
    <div class="cosmic-sky" aria-hidden="true">
        <span class="cs-nebula"></span>
        <span class="cs-stars"></span>
        <span class="cs-orbit"></span>
        <span class="cs-orb o1"></span>
        <span class="cs-orb o2"></span>
        <span class="cs-orb o3"></span>
        <span class="cs-shooting s1"><i></i></span>
        <span class="cs-shooting s2"><i></i></span>
        <span class="cs-shooting s3"><i></i></span>
    </div>
    <div id="app">
        <div class="boot-splash">
            <div class="boot-logo">
                <div class="brand-plate boot-logo-plate">
                    <img class="brand-logo boot-logo-img"
                        src="<?= htmlspecialchars($base) ?>/assets/img/logo-full.png?v=<?= APP_VERSION ?>"
                        alt="فايبر تك" width="1012" height="415" decoding="async" fetchpriority="high">
                </div>
            </div>
            <div class="boot-spinner" aria-label="جارٍ التحميل"></div>
        </div>
    </div>
    <noscript>
        <div class="noscript">يحتاج هذا النظام إلى تشغيل JavaScript في المتصفح. يرجى تفعيله ثم إعادة تحميل الصفحة.</div>
    </noscript>
    <script nonce="<?= $nonce ?>">window.__BOOT__ = <?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;</script>
    <script type="module" src="<?= htmlspecialchars($base) ?>/assets/js/app.js?v=<?= APP_VERSION ?>"></script>
</body>
</html>
