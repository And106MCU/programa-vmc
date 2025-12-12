# Script para crear versión portable del Programa VMC
# Ejecutar desde la carpeta del proyecto

$ErrorActionPreference = "Stop"

Write-Host "=== Creando versión portable del Programa VMC ===" -ForegroundColor Cyan

# Rutas
$projectDir = $PSScriptRoot
$portableDir = "$env:USERPROFILE\Desktop\Programa-VMC-Portable"

# Limpiar carpeta destino si existe
if (Test-Path $portableDir) {
    Write-Host "Limpiando carpeta portable existente..." -ForegroundColor Yellow
    Remove-Item -Recurse -Force $portableDir
}

Write-Host "Creando estructura de carpetas..." -ForegroundColor Green
New-Item -ItemType Directory -Path $portableDir | Out-Null
New-Item -ItemType Directory -Path "$portableDir\data" | Out-Null

# Compilar TypeScript
Write-Host "Compilando TypeScript..." -ForegroundColor Green
Push-Location $projectDir
npm run build
Pop-Location

# Copiar archivos necesarios
Write-Host "Copiando archivos..." -ForegroundColor Green

# dist (servidor compilado)
Copy-Item -Recurse "$projectDir\dist" "$portableDir\dist"

# src/frontend (archivos HTML, CSS)
Copy-Item -Recurse "$projectDir\src\frontend" "$portableDir\src\frontend"

# src/png (imágenes para el PDF)
Copy-Item -Recurse "$projectDir\src\png" "$portableDir\src\png"

# src/PDF (formulario S-89)
Copy-Item -Recurse "$projectDir\src\PDF" "$portableDir\src\PDF"

# src/scraper (Python scraper)
Copy-Item -Recurse "$projectDir\src\scraper" "$portableDir\src\scraper"

# data (archivos JSON)
Copy-Item "$projectDir\data\participants.json" "$portableDir\data\" -ErrorAction SilentlyContinue
Copy-Item "$projectDir\data\savedMonths.json" "$portableDir\data\" -ErrorAction SilentlyContinue
Copy-Item "$projectDir\data\savedSchedules.json" "$portableDir\data\" -ErrorAction SilentlyContinue
Copy-Item "$projectDir\data\weekConfigs.json" "$portableDir\data\" -ErrorAction SilentlyContinue

# package.json y package-lock.json
Copy-Item "$projectDir\package.json" "$portableDir\"
Copy-Item "$projectDir\package-lock.json" "$portableDir\"

# requirements.txt para Python
Copy-Item "$projectDir\requirements.txt" "$portableDir\"

# Crear script de instalación
$installScript = @'
@echo off
echo === Instalando dependencias del Programa VMC ===
echo.

REM Verificar Node.js
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Node.js no esta instalado.
    echo Descarga e instala Node.js desde: https://nodejs.org/
    pause
    exit /b 1
)

REM Verificar Python
where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Python no esta instalado.
    echo Descarga e instala Python desde: https://python.org/
    pause
    exit /b 1
)

echo Instalando dependencias de Node.js...
call npm install --production

echo.
echo Instalando dependencias de Python...
pip install -r requirements.txt

echo.
echo === Instalacion completada ===
echo Ejecuta "iniciar.bat" para iniciar el programa.
pause
'@

$installScript | Out-File -FilePath "$portableDir\instalar.bat" -Encoding ASCII

# Crear script de inicio
$startScript = @'
@echo off
echo Iniciando Programa VMC...
echo.
echo El programa se abrira en tu navegador automaticamente.
echo Presiona Ctrl+C para detener el servidor.
echo.

REM Abrir navegador despues de 2 segundos (dar tiempo al servidor)
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"

node dist/server.js
pause
'@

$startScript | Out-File -FilePath "$portableDir\iniciar.bat" -Encoding ASCII

# Crear README
$readme = @'
# Programa VMC - Version Portable

## Requisitos
- Node.js (https://nodejs.org/)
- Python 3.x (https://python.org/)

## Instalacion
1. Ejecuta `instalar.bat` para instalar las dependencias (solo la primera vez)

## Uso
1. Ejecuta `iniciar.bat` para iniciar el servidor
2. Abre tu navegador en http://localhost:3000
3. Para detener el servidor, cierra la ventana o presiona Ctrl+C

## Archivos de datos
Los datos se guardan en la carpeta `data/`:
- participants.json - Lista de participantes
- savedMonths.json - Programas guardados
'@

$readme | Out-File -FilePath "$portableDir\README.txt" -Encoding UTF8

Write-Host ""
Write-Host "=== Portable creado exitosamente ===" -ForegroundColor Green
Write-Host "Ubicacion: $portableDir" -ForegroundColor Cyan
Write-Host ""
Write-Host "Instrucciones:" -ForegroundColor Yellow
Write-Host "1. Copia la carpeta 'Programa-VMC-Portable' a la otra PC"
Write-Host "2. Ejecuta 'instalar.bat' (solo la primera vez)"
Write-Host "3. Ejecuta 'iniciar.bat' para iniciar el programa"
Write-Host ""

# Abrir carpeta en explorador
Start-Process explorer.exe -ArgumentList $portableDir
