@echo off
title Save the Claude API key for Orca voice
echo.
echo  ORCA VOICE - SAVE THE CLAUDE API KEY
echo  ------------------------------------
echo  What this does: it asks you for your Claude API key and saves it on this PC.
echo  Nothing shows on the screen while you type or paste it. Press Enter when done.
echo.
echo  Where it goes: one file, %%LOCALAPPDATA%%\OrcaVoice\claude-api-key.dpapi
echo  (this is  %LOCALAPPDATA%\OrcaVoice\claude-api-key.dpapi ).
echo  Windows encrypts it so that only YOUR Windows user on THIS PC can read it.
echo  It is not in the Orca folder, not in any backup of that folder, and not in any log.
echo  It is never put on a command line, in a setting or in a chat message.
echo.
echo  AFTER PASTING: copy something else (any word) so the key does not stay in the clipboard.
echo.
echo  Saving the key does NOT turn the API way on. Orca keeps using your subscription
echo  until you choose the API way yourself.
echo.
echo  To delete the key again: double-click  remove-claude-api-key.cmd  (in this same folder).
echo  To stop the key working at Claude too, delete it in your Anthropic console.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0claude-api-key.ps1" -Action Set
echo.
pause
