#!/bin/bash

# Script to download face-api.js model files
# Uses git clone method (most reliable)

# Directory where models will be stored
MODELS_DIR="node_modules/face-api.js/weights"

# Create directory if it doesn't exist
mkdir -p "$MODELS_DIR"

echo "Downloading face-api.js models..."
echo ""

# Clone the models repository temporarily
TEMP_DIR="temp-face-api-models"
if [ -d "$TEMP_DIR" ]; then
  rm -rf "$TEMP_DIR"
fi

git clone https://github.com/justadudewhohacks/face-api.js-models.git "$TEMP_DIR" 2>/dev/null

if [ $? -eq 0 ]; then
  # Copy model files from subdirectories
  cp "$TEMP_DIR/tiny_face_detector"/* "$MODELS_DIR/" 2>/dev/null
  cp "$TEMP_DIR/face_landmark_68"/* "$MODELS_DIR/" 2>/dev/null
  cp "$TEMP_DIR/face_recognition"/* "$MODELS_DIR/" 2>/dev/null
  
  # Clean up
  rm -rf "$TEMP_DIR"
  
  echo "✓ Models downloaded successfully!"
  echo ""
  echo "Files in $MODELS_DIR:"
  ls -lh "$MODELS_DIR" | grep -E "(manifest|shard)"
else
  echo "✗ Failed to clone repository. Make sure git is installed."
  echo ""
  echo "You can manually download from:"
  echo "https://github.com/justadudewhohacks/face-api.js-models"
  exit 1
fi
