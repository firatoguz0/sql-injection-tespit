@echo off
cd /d "%~dp0"
if not exist .venv\kuruldu (
  python -m venv .venv || goto hata
  .venv\Scripts\python -m pip install -r requirements.txt || goto hata
  echo tamam> .venv\kuruldu
)
echo Sunucu hazirlaniyor, tarayici birazdan acilacak...
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 120;$i++){try{(New-Object Net.Sockets.TcpClient('127.0.0.1',8000)).Close();break}catch{Start-Sleep -Milliseconds 500}};Start-Process 'http://127.0.0.1:8000'"
.venv\Scripts\python -m uvicorn app:app
:hata
pause
