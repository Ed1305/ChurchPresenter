@echo off
rem Builds the Windows installer into the dist folder and updates the installed app. Output goes to dist-log.txt
cd /d "%~dp0"
call npm run dist > dist-log.txt 2>&1
echo DIST_EXIT %errorlevel% >> dist-log.txt
explorer dist
