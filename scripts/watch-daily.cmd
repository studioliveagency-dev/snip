@echo off
cd /d C:\Users\chris\CascadeProjects\riche
echo === %date% %time% === >> scripts\watch-log.txt
REM Ajoutez ici les URLs de vos posts Reddit (une par ligne dans posts.txt)
if exist scripts\posts.txt (
  for /f "usebackq delims=" %%u in (scripts\posts.txt) do (
    node scripts\watch-reddit.mjs "%%u" >> scripts\watch-log.txt 2>&1
  )
) else (
  echo Pas de posts.txt - ajoutez les URLs de vos posts >> scripts\watch-log.txt
)
