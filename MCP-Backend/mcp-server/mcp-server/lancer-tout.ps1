# =====================================================================================
#  Installe et (re)lance le BACKEND + le MCP de la branche « station » (liaison station <-> compte)
#
#  A lancer sur le PC qui fait tourner le backend et le MCP, dans PowerShell :
#      cd <depot>\MCP-Backend\mcp-server\mcp-server
#      powershell -ExecutionPolicy Bypass -File .\lancer-tout.ps1
#
#  Ce qu'il fait :
#    1. arrete le backend (port 8001) et le MCP (port 8200) s'ils tournent
#    2. ajoute STATION_CLE_CHIFFREMENT dans le .env du backend (si absente)
#    3. npm install, met a jour la base (migration), regenere Prisma
#    4. cree la station « station-01 » (une seule fois) et garde son secret dans station-01.secret.txt
#    5. relance le backend et le MCP dans 2 nouvelles fenetres
#    6. affiche les 3 lignes a mettre dans station.env sur le Raspberry Pi
#
#  Options : -Station station-02   -OpenWebUIUrl http://localhost:3000   -NouveauSecret (recree le secret)
# =====================================================================================
param(
    [string]$Station = "station-01",
    [string]$OpenWebUIUrl = "http://localhost:3000",
    [switch]$NouveauSecret
)
$ErrorActionPreference = "Continue"   # on verifie nous-memes chaque etape ($LASTEXITCODE)
$Mcp = $PSScriptRoot
$Backend = Join-Path $Mcp "backend-test\backend-tutorat"
$EnvFile = Join-Path $Backend ".env"
$FichierSecret = Join-Path $Backend "$Station.secret.txt"

function Etape($texte) { Write-Host "`n=== $texte ===" -ForegroundColor Cyan }
function Echec($texte) { Write-Host "`nERREUR : $texte" -ForegroundColor Red; Read-Host "Appuie sur Entree pour fermer"; exit 1 }

if (-not (Test-Path $Backend)) { Echec "dossier du backend introuvable : $Backend" }
if (-not (Test-Path $EnvFile)) { Echec "pas de fichier .env dans le backend ($EnvFile). Copie .env.example en .env et remplis les secrets." }
foreach ($outil in "node", "npm", "python") {
    if (-not (Get-Command $outil -ErrorAction SilentlyContinue)) { Echec "$outil n'est pas installe (ou pas dans le PATH)" }
}

Etape "1. Arret du backend (8001) et du MCP (8200) s'ils tournent"
foreach ($port in 8001, 8200) {
    $connexions = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $connexions) {
        Write-Host "  arret du programme sur le port $port (PID $($c.OwningProcess))"
        Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}
Start-Sleep -Seconds 2

Etape "2. Cle de chiffrement des stations dans le .env"
$contenu = Get-Content $EnvFile -Raw
if ($contenu -match "(?m)^\s*STATION_CLE_CHIFFREMENT\s*=\s*[0-9a-fA-F]{64}\s*$") {
    Write-Host "  deja presente : on la garde"
} else {
    $cle = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    if ($contenu -match "(?m)^\s*STATION_CLE_CHIFFREMENT\s*=.*$") {
        $contenu = $contenu -replace "(?m)^\s*STATION_CLE_CHIFFREMENT\s*=.*$", "STATION_CLE_CHIFFREMENT=$cle"
        Set-Content -Path $EnvFile -Value $contenu -NoNewline
    } else {
        Add-Content -Path $EnvFile -Value "`r`n# Liaison des stations Raspberry Pi (cle de chiffrement des cles API)`r`nSTATION_CLE_CHIFFREMENT=$cle"
    }
    Write-Host "  ajoutee"
}

Etape "3. Installation et mise a jour de la base"
Push-Location $Backend
npm install
if ($LASTEXITCODE -ne 0) { Pop-Location; Echec "npm install a echoue" }
npx prisma migrate deploy
if ($LASTEXITCODE -ne 0) { Pop-Location; Echec "la migration a echoue (PostgreSQL est-il lance ? docker compose up -d)" }
npx prisma generate
if ($LASTEXITCODE -ne 0) { Pop-Location; Echec "prisma generate a echoue" }

Etape "4. La station $Station"
if ((Test-Path $FichierSecret) -and -not $NouveauSecret) {
    Write-Host "  deja creee (secret garde dans $Station.secret.txt)"
} else {
    $sortie = npx tsx --env-file=.env scripts/creer-station.ts $Station 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) { Pop-Location; Echec "creation de la station impossible :`n$sortie" }
    $lignes = $sortie | Where-Object { $_ -match "^STATION_(ID|SECRET)=" }
    Set-Content -Path $FichierSecret -Value $lignes
    Write-Host "  creee, secret garde dans $Station.secret.txt (ne pas le mettre sur GitHub)"
}
Pop-Location

Etape "5. Dependances du MCP"
python -m pip install -r (Join-Path $Mcp "requirements.txt") --quiet
if ($LASTEXITCODE -ne 0) { Echec "pip install a echoue" }

Etape "6. Lancement du backend et du MCP (2 nouvelles fenetres)"
Start-Process powershell -WorkingDirectory $Backend -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='BACKEND 8001'; npm run dev"
$env:OPENWEBUI_URL = $OpenWebUIUrl
Start-Process powershell -WorkingDirectory $Mcp -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='MCP 8200'; `$env:OPENWEBUI_URL='$OpenWebUIUrl'; .\lancer-mcp.ps1 -EnvFile '$EnvFile'"

Start-Sleep -Seconds 8
try {
    $sante = Invoke-RestMethod -Uri "http://localhost:8001/health" -TimeoutSec 5
    Write-Host "  backend : $($sante.status)" -ForegroundColor Green
} catch {
    Write-Host "  backend pas encore pret : regarde la fenetre BACKEND 8001" -ForegroundColor Yellow
}

$ip = $null
if (Get-Command tailscale -ErrorAction SilentlyContinue) { $ip = (tailscale ip -4 | Select-Object -First 1) }
if (-not $ip) { $ip = "<adresse Tailscale de ce PC>" }

Etape "A METTRE dans ~/station/station.env sur le Raspberry Pi"
Write-Host "STATION_BACKEND_URL=http://${ip}:8001" -ForegroundColor Green
Get-Content $FichierSecret | ForEach-Object { Write-Host $_ -ForegroundColor Green }

Write-Host "`nA faire UNE fois dans Open WebUI (panneau d'administration) :" -ForegroundColor Yellow
Write-Host "  - Reglages > General : Activer les cles API"
Write-Host "  - Reglages > Outils externes : connexion du MCP en authentification « Session »"
Write-Host "`nPare-feu : le port 8001 doit etre ouvert pour Tailscale (une fois, en administrateur) :"
Write-Host "  New-NetFirewallRule -DisplayName 'Tutorat backend 8001' -Direction Inbound -Protocol TCP -LocalPort 8001 -Action Allow"
Read-Host "`nTermine. Appuie sur Entree pour fermer cette fenetre"
