@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
cd /d "%APP_DIR%"

if not exist "%APP_DIR%launch.pyw" (
    echo Не найден файл запуска: "%APP_DIR%launch.pyw"
    pause
    exit /b 1
)

where pythonw >nul 2>nul
if %errorlevel%==0 (
    start "" pythonw "%APP_DIR%launch.pyw"
    exit /b 0
)

where pyw >nul 2>nul
if %errorlevel%==0 (
    start "" pyw -3 "%APP_DIR%launch.pyw"
    exit /b 0
)

where python >nul 2>nul
if %errorlevel%==0 (
    start "" python "%APP_DIR%launch.pyw"
    exit /b 0
)

echo Python не найден. Установи Python 3 и попробуй снова.
pause
exit /b 1
