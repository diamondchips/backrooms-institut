# Minimaler statischer Webserver ohne Abhaengigkeiten.
# Start: powershell -ExecutionPolicy Bypass -File serve.ps1 [-Port 8080]
param([int]$Port = 8080)

$root = $PSScriptRoot  # Fallback-Server bis Node/Vite installiert ist
$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'
  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'
  '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.webp' = 'image/webp'
  '.mp3' = 'audio/mpeg'; '.ogg' = 'audio/ogg'; '.wav' = 'audio/wav'
  '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Spiel laeuft auf http://localhost:$Port/  (Strg+C zum Beenden)"

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if ($path -eq '' -or $path.EndsWith('/')) { $path += 'index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $root $path))
      if ($ctx.Request.HttpMethod -eq 'PUT' -and $path -eq 'save.json') {   # Spielstaende von src/disk.js
        $body = (New-Object IO.StreamReader($ctx.Request.InputStream, [Text.Encoding]::UTF8)).ReadToEnd()
        [IO.File]::WriteAllText($file + '.tmp', $body, (New-Object Text.UTF8Encoding($false)))
        Move-Item -Force ($file + '.tmp') $file   # erst ganz schreiben, dann ersetzen: kein halber Spielstand
        $status = 204; $res.StatusCode = 204
      } elseif ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf)) {
        $bytes = [IO.File]::ReadAllBytes($file)
        $ext = [IO.Path]::GetExtension($file).ToLower()
        $res.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        $res.Headers.Add('Cache-Control', 'no-store')
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
        $status = 200
      } else {
        $res.StatusCode = 404; $status = 404
      }
      Write-Host "$status $($ctx.Request.Url.AbsolutePath)"
    } catch {
      $res.StatusCode = 500
      Write-Host "500 $($_.Exception.Message)"
    } finally {
      $res.Close()
    }
  }
} finally {
  $listener.Stop()
}
