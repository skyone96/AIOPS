#!/bin/bash
# AIOps .deb Package Build Script (for UOS and Ubuntu)
# This script automates the native build of the Python backend and Electron client on Linux.

set -e

# Get script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
ROOT_DIR="$SCRIPT_DIR"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

# Colors for log output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

echo -e "${GREEN}"
echo "=========================================================="
echo "    AIOps .deb Package Build Script (UOS / Ubuntu)"
echo "=========================================================="
echo -e "${NC}"

# 1. Environment and Tools Check
log_info "1. Checking environment and system tools..."

# Check Python3
if ! command -v python3 &> /dev/null; then
    log_error "python3 is not installed. Please install python3 (>=3.10) first."
    log_error "Example: sudo apt update && sudo apt install -y python3 python3-pip python3-venv"
    exit 1
fi

PYTHON_VERSION=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
log_info "Found python3 (version $PYTHON_VERSION)"

# Check Node.js and npm
if ! command -v node &> /dev/null; then
    log_error "Node.js is not installed. Please install Node.js (>=18) first."
    exit 1
fi
if ! command -v npm &> /dev/null; then
    log_error "npm is not installed."
    exit 1
fi

NODE_VERSION=$(node -v)
log_info "Found Node.js (version $NODE_VERSION)"
log_info "Found npm (version $(npm -v))"

# Check packaging utilities
if ! command -v dpkg &> /dev/null; then
    log_warning "dpkg is not found. Building a .deb package requires dpkg."
fi

# 2. Package Python Backend
log_info "2. Packaging Python Backend..."
cd "$BACKEND_DIR"

# Check if there is an existing virtual environment
VENV_PATH="$BACKEND_DIR/.venv_linux"
if [ ! -d "$VENV_PATH" ]; then
    log_info "Creating Python virtual environment in $VENV_PATH..."
    python3 -m venv "$VENV_PATH"
fi

log_info "Activating virtual environment..."
source "$VENV_PATH/bin/activate"

log_info "Installing Python packaging dependencies..."
pip install --upgrade pip
if [ -f "requirements.txt" ]; then
    pip install -r requirements.txt
else
    log_warning "requirements.txt not found! Trying to install dependencies from root pyproject.toml..."
    pip install poetry
    poetry install --only main
fi
pip install pyinstaller

log_info "Compiling Python backend to executable..."
# Clean old build files
rm -rf build dist

pyinstaller --onedir --name aiops-backend \
  --hidden-import=uvicorn.lifespan.on \
  --hidden-import=uvicorn.lifespan.off \
  --hidden-import=uvicorn.protocols.websockets.auto \
  --hidden-import=uvicorn.protocols.http.auto \
  --hidden-import=langchain_openai \
  --hidden-import=langchain_anthropic \
  --hidden-import=paramiko \
  --hidden-import=aiosmtplib \
  --collect-all langchain_core \
  --collect-all langgraph \
  --collect-all app \
  run.py

# Deactivate venv
deactivate

# Copy backend files to frontend/backend_dist
log_info "Copying compiled backend to Electron resources..."
rm -rf "$FRONTEND_DIR/backend_dist"
mkdir -p "$FRONTEND_DIR/backend_dist"
cp -r "$BACKEND_DIR/dist/aiops-backend/"* "$FRONTEND_DIR/backend_dist/"
chmod +x "$FRONTEND_DIR/backend_dist/aiops-backend"

log_success "Python backend compiled successfully!"

# 3. Build Electron App and Package as .deb
log_info "3. Building Electron App and .deb package..."
cd "$FRONTEND_DIR"

log_info "Installing frontend node dependencies..."
npm install

log_info "Compiling frontend assets and packaging into .deb..."
# Determine host architecture to build matching package
HOST_ARCH=$(uname -m)
if [ "$HOST_ARCH" = "x86_64" ]; then
    TARGET_ARCH="x64"
elif [ "$HOST_ARCH" = "aarch64" ] || [ "$HOST_ARCH" = "arm64" ]; then
    TARGET_ARCH="arm64"
else
    log_warning "Unknown host architecture: $HOST_ARCH. Defaulting to x64 build."
    TARGET_ARCH="x64"
fi

log_info "Target architecture detected: $TARGET_ARCH"
npm run build

# Clear release directory
rm -rf release

log_info "Running electron-builder..."
npx electron-builder --linux deb --$TARGET_ARCH

DEB_FILE=$(find release/ -name "*.deb" | head -n 1)

if [ -n "$DEB_FILE" ]; then
    log_success "Build completed successfully!"
    log_success "The generated Debian package is located at: $(pwd)/$DEB_FILE"
    echo "=========================================================="
    echo "To install the package, run:"
    echo "  sudo dpkg -i $(pwd)/$DEB_FILE"
    echo "  sudo apt-get install -f  # (If there are missing dependencies)"
    echo "=========================================================="
else
    log_error "No .deb file was found in the release directory."
    exit 1
fi
