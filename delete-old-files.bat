@echo off
rem Deletes the app's old font Andika: the app now uses the site's M PLUS Rounded 1c. Then deletes itself.
cd /d "%~dp0"
if exist "android\app\src\main\res\font\andika_regular.ttf" del "android\app\src\main\res\font\andika_regular.ttf" && echo deleted android\app\src\main\res\font\andika_regular.ttf
if exist "android\app\src\main\res\font\andika_bold.ttf" del "android\app\src\main\res\font\andika_bold.ttf" && echo deleted android\app\src\main\res\font\andika_bold.ttf
if exist "android\app\src\main\assets\licenses\OFL-Andika.txt" del "android\app\src\main\assets\licenses\OFL-Andika.txt" && echo deleted android\app\src\main\assets\licenses\OFL-Andika.txt
echo Done. Commit and push the deletions.
pause
(goto) 2>nul & del "%~f0"
