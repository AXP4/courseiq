@echo off
echo ========================================
echo         CourseIQ Setup
echo ========================================
echo.

echo Checking for Node.js...
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo Node.js not found. Installing via winget...
    echo.
    winget install OpenJS.NodeJS
    echo.
    echo ========================================
    echo  Node.js has been installed!
    echo  Please close this window and
    echo  re-run setup.bat to continue.
    echo ========================================
    pause
    exit /b 0
)

echo Node.js found:
node --version
echo.

echo Installing dependencies...
call npm install
if %errorlevel% neq 0 (
    echo Failed to install dependencies. Please check your internet connection.
    pause
    exit /b 1
)

echo.
echo Starting CourseIQ...
echo The app will open in your browser automatically.
echo Press Ctrl+C to stop the server.
echo.

start "" "http://localhost:5173"
call npm run dev
