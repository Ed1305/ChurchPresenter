@echo off
rem Installs dependencies and builds ChurchPresenter. Output goes to setup-log.txt
cd /d "%~dp0"
echo START %date% %time% > setup-log.txt
node -v >> setup-log.txt 2>&1
call npm install --no-audit --no-fund >> setup-log.txt 2>&1
echo INSTALL_EXIT %errorlevel% >> setup-log.txt
node node_modules\electron\install.js >> setup-log.txt 2>&1
echo ELECTRON_EXIT %errorlevel% >> setup-log.txt
call npx electron-builder install-app-deps >> setup-log.txt 2>&1
echo NATIVE_EXIT %errorlevel% >> setup-log.txt
call npm test >> setup-log.txt 2>&1
echo TEST_EXIT %errorlevel% >> setup-log.txt
call npm run build >> setup-log.txt 2>&1
echo BUILD_EXIT %errorlevel% >> setup-log.txt
echo DONE %date% %time% >> setup-log.txt
