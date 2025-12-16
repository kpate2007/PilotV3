#!/bin/bash
# Start the InsightFace microservice

cd "$(dirname "$0")"
source venv/bin/activate
uvicorn app:app --port 8001 --host 0.0.0.0

