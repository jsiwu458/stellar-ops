@echo off
rem Runs the automated tests (Node 18+, Python 3.8+). See test.sh for details.
setlocal enabledelayedexpansion
cd /d "%~dp0"
set FAILED=
set FILES=
for %%f in (tests\js\*.test.js) do set FILES=!FILES! %%f
echo == JavaScript: astronomy engine, ISS passes, shared helpers
node --test !FILES! || set FAILED=1
echo.
echo == Python: local helper
python -m unittest discover -s tests\python || set FAILED=1
echo.
if defined FAILED (echo TESTS FAILED & exit /b 1) else (echo ALL TESTS PASSED)
