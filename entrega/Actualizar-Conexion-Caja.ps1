param([Parameter(Mandatory=$true)][string]$NuevaCentral,[Parameter(Mandatory=$true)][string]$Caja,[string]$Proyecto=(Get-Location).Path)
$ErrorActionPreference='Stop'
Push-Location -LiteralPath $Proyecto
try {
  node scripts/change-network.js caja --device $Caja --url $NuevaCentral
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo actualizar la conexión; revisa el mensaje anterior.' }
} finally {
  Pop-Location
}
