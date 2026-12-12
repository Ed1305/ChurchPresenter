@echo off
rem Starts ChurchPresenter in development mode. Output goes to dev-log.txt
cd /d "%~dp0"
call npm run dev > dev-log.txt 2>&1
