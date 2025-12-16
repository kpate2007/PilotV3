# Downloading Face Recognition Models

The face enrollment feature requires face-api.js model files. Here are two ways to get them:

## Option 1: Clone the Models Repository (Recommended)

```bash
cd /Users/kushalpatel/pathlight
git clone https://github.com/justadudewhohacks/face-api.js-models.git temp-models
cp -r temp-models/* node_modules/face-api.js/weights/
rm -rf temp-models
```

## Option 2: Manual Download

1. Go to: https://github.com/justadudewhohacks/face-api.js-models
2. Click "Code" → "Download ZIP"
3. Extract the ZIP file
4. Copy all files from the extracted folder to: `node_modules/face-api.js/weights/`

Required files:
- `tiny_face_detector_model-weights_manifest.json`
- `tiny_face_detector_model-shard1`
- `face_landmark_68_model-weights_manifest.json`
- `face_landmark_68_model-shard1`
- `face_recognition_model-weights_manifest.json`
- `face_recognition_model-shard1`
- `face_recognition_model-shard2`

## Option 3: Skip for Now

The app will run without these models, but face enrollment features will be disabled. You'll see a warning in the console when the server starts.

