@echo off
title Packaging Min Tasker to Portable EXE
echo Building production assets and packaging into standalone portable Min Tasker.exe...
npm.cmd run package
echo.
echo Packaging complete! Check the "release" folder for "Min Tasker.exe".
pause
