# tools/install-android-studio.ps1 — ставит Android Studio (через winget, а если его нет — установщиком с сайта) и запускает её.
# Запуск (из папки C:\code\chesswisecat, в обычном PowerShell):
#   powershell -ExecutionPolicy Bypass -File .\tools\install-android-studio.ps1
# Windows спросит права администратора — разрешить. Дальше — мастер первого запуска Studio (см. в конце).
$ErrorActionPreference = 'Stop'
$id = 'Google.AndroidStudio'

function Say($text, $color = 'Cyan') { Write-Host $text -ForegroundColor $color }

# Без winget: установщик прямо с developer.android.com (ссылку на свежую версию берём со страницы загрузки)
function Install-Direct {
  $page = 'https://developer.android.com/studio'
  Say 'winget нет — качаю установщик с developer.android.com...'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  try {
    $html = (Invoke-WebRequest $page -UseBasicParsing).Content
    $url = ([regex]'https://[^"''\s]+android-studio-[^"''\s]+-windows\.exe').Match($html).Value
  } catch { $url = '' }
  if (-not $url) {
    Say 'Не нашёл ссылку на установщик. Открываю страницу загрузки — скачайте «Download Android Studio» и запустите.' 'Yellow'
    Start-Process $page; exit 1
  }
  $file = Join-Path $env:TEMP (Split-Path $url -Leaf)
  Say "Скачиваю $(Split-Path $url -Leaf) (около 1 ГБ, несколько минут)..."
  $ProgressPreference = 'SilentlyContinue'   # без этого Invoke-WebRequest качает очень медленно
  Invoke-WebRequest $url -OutFile $file -UseBasicParsing
  Say 'Запускаю установщик: везде Next, галочку Android Virtual Device оставить, в конце Finish.'
  Start-Process $file -Wait
}

# 2. место на диске: Studio + SDK + эмулятор — около 10–15 ГБ
$free = [math]::Round((Get-PSDrive C).Free / 1GB)
if ($free -lt 15) { Say "На диске C: свободно $free ГБ, а нужно около 15 ГБ. Освободите место и запустите снова." 'Yellow'; exit 1 }

# 3. Android Studio
$studio = @("$env:ProgramFiles\Android\Android Studio\bin\studio64.exe",
            "$env:LOCALAPPDATA\Programs\Android Studio\bin\studio64.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$hasWinget = [bool](Get-Command winget -ErrorAction SilentlyContinue)
if ($studio) {
  Say 'Android Studio уже установлена.' 'Green'
} elseif (-not $hasWinget) {
  Install-Direct
} elseif (winget list --id $id -e --accept-source-agreements 2>$null | Select-String $id) {
  Say 'Android Studio уже установлена.' 'Green'
} else {
  Say 'Ставлю Android Studio (около 1 ГБ, несколько минут)...'
  winget install --id $id -e --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) { Say "winget закончил с ошибкой $LASTEXITCODE. Пришлите этот текст." 'Red'; exit 1 }
  Say 'Готово.' 'Green'
}

# 4. запустить
$exe = @("$env:ProgramFiles\Android\Android Studio\bin\studio64.exe",
         "$env:LOCALAPPDATA\Programs\Android Studio\bin\studio64.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($exe) { Start-Process $exe } else { Say 'Studio установлена, но я не нашёл studio64.exe — запустите её из меню «Пуск».' 'Yellow' }

Say ''
Say 'Дальше в Studio (первый запуск):'
Say '  1. "Do not import settings" -> Next.'
Say '  2. Install Type: Standard -> Next -> принять все лицензии (Accept на каждой) -> Finish.'
Say '  3. Подождать, пока скачаются SDK и эмулятор (несколько ГБ). Когда появится окно Welcome — всё готово.'
