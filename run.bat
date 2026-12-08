@echo off
rem Launch Stellar Ops fullscreen (kiosk). Exit with Alt+F4.
rem Optional: edit QUERY below, e.g. set QUERY=?lat=48.21^&lon=16.37^&name=VIENNA
rem
rem Starts the local helper (Python 3 with pythonw; "pip install psutil" optional) and opens the
rem display through it at http://127.0.0.1:47827/. The helper exits by itself ~3 minutes after the
rem display closes. Without Python, or with NO_HELPER=1, the display opens as a local file.
set QUERY=
set PORT=47827
set URL=file:///%~dp0index.html
set URL=%URL:\=/%
set PROFILE=%LOCALAPPDATA%\stellar-ops-browser
set HELPER=%~dp0helper\stellar_helper.py
rem --check exit codes: 0 = this user's helper answers (verified with its per-user key),
rem 3 = something else answers on the port (an older helper or another program), 1 = nothing answers.
rem "start /wait" makes cmd wait for pythonw (a windowless program) and pass on its exit code.
if defined NO_HELPER goto browser
where pythonw >nul 2>nul || goto browser
start "" /wait pythonw "%HELPER%" --check --port %PORT%
if errorlevel 1 if not errorlevel 2 (
  start "" /b pythonw "%HELPER%" --port %PORT% --idle-exit 180
  start "" /wait pythonw "%HELPER%" --check --wait 10 --port %PORT%
)
if not errorlevel 1 set URL=http://127.0.0.1:%PORT%/
if errorlevel 3 echo Port %PORT% is in use by another program or an older Stellar Ops helper. Stop it and run this again.
:browser
set URL=%URL%%QUERY%
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --kiosk --user-data-dir="%PROFILE%" --no-first-run "%URL%" & goto :eof
)
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --kiosk "%URL%" --edge-kiosk-type=fullscreen --user-data-dir="%PROFILE%" --no-first-run & goto :eof
)
start "" "%URL%"
