<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{ $title }}</title>
</head>
<body style="margin:0;padding:24px;background:#f5f6f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
        <div style="background:#00b53f;padding:20px 24px;color:#ffffff;">
            <h1 style="margin:0;font-size:20px;line-height:1.3;">{{ $appName }}</h1>
        </div>
        <div style="padding:24px;">
            <h2 style="margin:0 0 12px;font-size:18px;line-height:1.4;color:#111827;">{{ $title }}</h2>
            <p style="margin:0;font-size:15px;line-height:1.6;color:#374151;white-space:pre-line;">{{ $notificationMessage }}</p>
            @if(!empty($actionUrl))
                <p style="margin:24px 0 0;">
                    <a href="{{ $actionUrl }}" style="display:inline-block;background:#00b53f;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;">View on {{ $appName }}</a>
                </p>
            @endif
        </div>
    </div>
</body>
</html>
