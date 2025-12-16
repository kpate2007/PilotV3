# InsightFace Setup Guide

## Overview
The Pathlight MVP now uses InsightFace for face recognition via a Python microservice. This provides better accuracy and reliability than the previous JavaScript-based solutions.

## Starting the System

### 1. Start the InsightFace Service (Required First)

In one terminal, run:
```bash
./start-insightface.sh
```

Or manually:
```bash
source venv/bin/activate
uvicorn app:app --port 8001
```

You should see:
```
INFO:     Started server process
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://0.0.0.0:8001
```

### 2. Start the Node.js Backend

In another terminal, run:
```bash
npm run dev
```

The backend will automatically connect to the InsightFace service on startup. You should see:
```
InsightFace models available via microservice
✓ Face recognition models loaded successfully
Pathlight MVP backend listening on http://localhost:4000
```

## How It Works

1. **Face Enrollment**: When you add a contact via `/api/contacts`, the system:
   - Crops the image to the bounding box (if provided)
   - Sends it to InsightFace service at `http://localhost:8001/embed`
   - Receives a face embedding (512-dimensional vector)
   - Stores it with the contact

2. **Face Recognition**: During frame analysis (`/api/frame`):
   - Detected people are matched against enrolled contacts
   - Uses cosine similarity with a 0.6 threshold
   - Updates `id_hint` to `enrolled:Name` when a match is found

3. **Bbox Cropping**: If a bounding box is provided, images are cropped in Node.js using the `canvas` library before sending to InsightFace for better accuracy.

## Configuration

- **INSIGHTFACE_URL**: Set this environment variable if the service runs on a different host/port (default: `http://localhost:8001`)
- **INSIGHTFACE_CTX_ID**: Set in Python service to use GPU (0) or CPU (-1, default)

## Troubleshooting

- **"Face recognition models not available"**: Make sure the InsightFace service is running on port 8001
- **Timeout errors**: The service has a 5-second timeout. If processing takes longer, check the InsightFace service logs
- **No face detected**: Ensure images contain clear, visible faces. The InsightFace model requires faces to be reasonably visible

