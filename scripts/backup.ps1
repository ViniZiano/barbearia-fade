$ErrorActionPreference = 'Stop'
if (-not $env:BACKUP_DIR) { throw 'Configure BACKUP_DIR com um destino privado para os backups.' }
if (-not $env:PGDATABASE -or -not $env:PGHOST -or -not $env:PGUSER) { throw 'Configure PGDATABASE, PGHOST, PGUSER e PGPASSFILE pelo ambiente.' }
if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) { throw 'Instale o cliente PostgreSQL compatível com o servidor.' }
$backupRoot = [IO.Path]::GetFullPath($env:BACKUP_DIR)
$backupName = 'phbarber-' + (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$backupTarget = Join-Path $backupRoot $backupName
New-Item -ItemType Directory -Path $backupTarget -ErrorAction Stop | Out-Null
$dumpPath = Join-Path $backupTarget 'database.dump'
& pg_dump --format=custom --no-owner --no-acl --file $dumpPath
if ($LASTEXITCODE -ne 0) { throw 'pg_dump falhou. O backup não está completo.' }
& pg_restore --list $dumpPath | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'pg_restore não conseguiu listar o arquivo. O backup não está completo.' }
$uploadSource = if ($env:UPLOAD_DIR) { [IO.Path]::GetFullPath($env:UPLOAD_DIR) } else { Join-Path $PSScriptRoot '../.data/uploads' }
if (Test-Path -LiteralPath $uploadSource -PathType Container) {
  Copy-Item -LiteralPath $uploadSource -Destination (Join-Path $backupTarget 'uploads') -Recurse
}
$manifest = [ordered]@{ createdAt = (Get-Date).ToUniversalTime().ToString('o'); database = $env:PGDATABASE; dumpSha256 = (Get-FileHash -LiteralPath $dumpPath -Algorithm SHA256).Hash; dumpBytes = (Get-Item -LiteralPath $dumpPath).Length; uploadsIncluded = (Test-Path -LiteralPath (Join-Path $backupTarget 'uploads')); restoreTested = $false }
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $backupTarget 'manifest.json') -Encoding UTF8
Write-Output "Backup criado em $backupTarget. Copie para armazenamento externo e teste a restauração em uma base isolada."
