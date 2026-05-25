#!/bin/bash
echo "========================================"
echo "         CourseIQ Setup"
echo "========================================"
echo ""

echo "Checking for Node.js..."
if ! command -v node &> /dev/null; then
    echo "Node.js not found."

    if ! command -v brew &> /dev/null; then
        echo "Homebrew not found either."
        echo "Please install Homebrew first: https://brew.sh"
        echo "Then re-run this script."
        exit 1
    fi

    echo "Installing Node.js via Homebrew..."
    brew install node

    echo ""
    echo "========================================"
    echo " Node.js has been installed!"
    echo " Please re-run this script to continue."
    echo "========================================"
    exit 0
fi

echo "Node.js found: $(node --version)"
echo ""

echo "Installing dependencies..."
npm install
if [ $? -ne 0 ]; then
    echo "Failed to install dependencies. Please check your internet connection."
    exit 1
fi

echo ""
echo "Starting CourseIQ..."
echo "The app will open in your browser automatically."
echo "Press Ctrl+C to stop the server."
echo ""

# Open browser after a short delay for the server to start
(sleep 3 && open "http://localhost:5173" 2>/dev/null || xdg-open "http://localhost:5173" 2>/dev/null) &

npm run dev
