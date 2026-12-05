@echo off
rem ── writer supervisor ────────────────────────────────────────────────────────
rem The writer imports one product at a time and, on Windows, its process can
rem exit between jobs (a single abandoned row is re-queued on the next start, so
rem restarting is safe and idempotent). Nothing on the host schedules it, which
rem is why the queue sat at ~500 PENDING rows while the catalogue stopped at 206.
rem
rem The exit code is echoed so a crash is distinguishable from a clean finish.
rem
rem   scripts\writer-loop.cmd            drain the queue until the daily cap
rem   BOT_KILL_SWITCH=1                  stop after the current job
rem
:loop
echo [%date% %time%] writer start
npx tsx bots/writer.ts
echo [%date% %time%] writer exited with code %errorlevel%
timeout /t 5 /nobreak >nul
goto loop
