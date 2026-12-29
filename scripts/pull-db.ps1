# Copies the server's database and exercise photos to this machine for
# development. One way only: nothing on the server is changed, apart from a
# temporary snapshot file that is removed afterwards.
# Run from anywhere:  .\scripts\pull-db.ps1
param(
    [string]$PiHost = 'eden@rpi-5',
    [string]$PiRepo = 'apps/GymBuddy',
    [string]$PiNode = 'node'
)
$ErrorActionPreference = 'Stop'

$data = Join-Path $PSScriptRoot '..\backend\data'
New-Item -ItemType Directory -Force (Join-Path $data 'backups') | Out-Null
$data = (Resolve-Path $data).Path
$db = Join-Path $data 'gymbuddy.db'
$incoming = Join-Path $data 'gymbuddy.incoming.db'

function Assert-Success($what) {
    if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)" }
}

# The database must not be swapped under a running backend.
$running = Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue } |
    Where-Object { $_.ProcessName -eq 'node' }
if ($running) { throw 'The local backend is running. Stop it first, then run this again.' }

Write-Host "==> Taking a snapshot on $PiHost"
# Sent over stdin so no quoting has to survive PowerShell and ssh.
@'
const fs = require('node:fs')
const { DatabaseSync } = require('node:sqlite')
fs.rmSync('data/snapshot.db', { force: true })
new DatabaseSync('data/gymbuddy.db', { readOnly: true }).exec("VACUUM INTO 'data/snapshot.db'")
'@ | ssh $PiHost "cd $PiRepo/backend && $PiNode -"
Assert-Success 'Snapshot'

try {
    Write-Host '==> Downloading database and photos'
    scp "${PiHost}:$PiRepo/backend/data/snapshot.db" $incoming
    Assert-Success 'Database download'
    scp -r -q "${PiHost}:$PiRepo/backend/data/exercise-photos" $data
    Assert-Success 'Photo download'
} finally {
    ssh $PiHost "rm -f $PiRepo/backend/data/snapshot.db"
}

# Check the download and remove push subscriptions before it goes into place,
# so the local backend can never send reminders to the real phone.
@'
const { DatabaseSync } = require('node:sqlite')
const db = new DatabaseSync(process.argv[2])
const check = db.prepare('PRAGMA integrity_check').get().integrity_check
if (check !== 'ok') throw new Error('Integrity check failed: ' + check)
const { changes } = db.prepare('DELETE FROM push_subscriptions').run()
console.log('==> Removed ' + changes + ' push subscription(s) from the copy')
'@ | node - $incoming
Assert-Success 'Preparing the copy'

if (Test-Path $db) {
    $backup = Join-Path $data ("backups\pre-pull-{0}.db" -f (Get-Date -Format 'yyyy-MM-ddTHH-mm-ss'))
    Copy-Item $db $backup
    Write-Host "==> Previous local database saved to $backup"
}
Move-Item -Force $incoming $db
Write-Host '==> Done. The local database now matches the server.'
