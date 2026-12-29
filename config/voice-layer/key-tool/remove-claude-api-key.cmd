@echo off
title Delete the Claude API key for Orca voice
echo.
echo  ORCA VOICE - DELETE THE SAVED CLAUDE API KEY
echo  --------------------------------------------
echo  This deletes the file %LOCALAPPDATA%\OrcaVoice\claude-api-key.dpapi from this PC.
echo  Orca voice then cannot use the API way until you save a key again.
echo  The key still works at Claude until you delete it in your Anthropic console.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0claude-api-key.ps1" -Action Remove
echo.
pause
