# Démarre le serveur Ditto et son icône à chaque ouverture de ta session Windows, sans droits administrateur.
#   powershell -ExecutionPolicy Bypass -File demarrage.ps1             installe (ou met à jour) et démarre
#   powershell -ExecutionPolicy Bypass -File demarrage.ps1 -Retirer    arrête et supprime
#
# Pourquoi pas un service (NSSM) : les services tournent dans une session Windows à part, qui a son propre
# presse-papiers. Le serveur y démarrerait, mais rien n'arriverait dans Ditto.
param([switch]$Retirer, [string]$Nom = 'Serveur Ditto iPhone')
$ErrorActionPreference = 'Stop'

if (Get-ScheduledTask -TaskName $Nom -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $Nom
    Unregister-ScheduledTask -TaskName $Nom -Confirm:$false
}
if ($Retirer) { "Retiré : le serveur ne démarre plus tout seul."; return }

$python = & python -c 'import sys; print(sys.executable)'
$pythonw = Join-Path (Split-Path $python) 'pythonw.exe'
if (-not (Test-Path $pythonw)) { throw "pythonw.exe introuvable à côté de $python" }
& $python -m pip install --quiet --disable-pip-version-check -r (Join-Path $PSScriptRoot 'requirements.txt')
if ($LASTEXITCODE) { throw 'Installation des modules Python impossible' }
$moi = [Security.Principal.WindowsIdentity]::GetCurrent().Name

$tache = @{
    TaskName    = $Nom
    Description = 'Presse-papiers entre iPhone et Ditto (server/ditto/demarrage.ps1)'
    Action      = New-ScheduledTaskAction -Execute $pythonw -Argument ('"{0}"' -f (Join-Path $PSScriptRoot 'arriere_plan.pyw')) -WorkingDirectory $PSScriptRoot
    Trigger     = New-ScheduledTaskTrigger -AtLogOn -User $moi
    Principal   = New-ScheduledTaskPrincipal -UserId $moi -LogonType Interactive -RunLevel Limited
    Settings    = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
}
Register-ScheduledTask @tache | Out-Null
Start-ScheduledTask -TaskName $Nom
"Installé : le serveur démarre maintenant, puis à chaque ouverture de session. Son icône est près de l'horloge, peut-être derrière la flèche ^."
