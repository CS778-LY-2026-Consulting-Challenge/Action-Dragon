#!/usr/bin/env bash

set -e

# Go to backend root (not scripts/)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$SCRIPT_DIR"

echo "Setting up backend..."

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed"
  exit 1
fi

# Create .env from the example if it does not exist
if [ ! -f ".env" ]; then
  if [ -f ".env.example" ]; then
    echo "Creating backend/.env"
    cp .env.example .env
  else
    echo ".env.example not found in $(pwd)"
  fi
else
  echo ".env already exists"
fi

echo "Installing dependencies..."

if [ -f "package-lock.json" ]; then
  npm ci || npm install
else
  npm install
fi

echo ""
echo "Backend setup completed"
