@echo off
echo 浏览器镜像服务器管理工具
echo.
echo 1. 启动服务器
echo 2. 停止所有Node进程
echo 3. 查看端口占用情况
echo 4. 强制杀死3001端口进程
echo 5. 退出
echo.

set /p choice=请选择操作 (1-5): 

if "%choice%"=="1" (
    echo 启动服务器...
    node index.js
) else if "%choice%"=="2" (
    echo 停止所有Node进程...
    taskkill /f /im node.exe
    echo 完成
    pause
) else if "%choice%"=="3" (
    echo 查看端口占用情况...
    netstat -ano | findstr :3001
    pause
) else if "%choice%"=="4" (
    echo 强制杀死3001端口进程...
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3001') do taskkill /f /pid %%a
    echo 完成
    pause
) else if "%choice%"=="5" (
    exit
) else (
    echo 无效选择
    pause
)

goto :eof