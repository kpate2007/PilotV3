from fastapi import FastAPI
from pydantic import BaseModel
import base64
import numpy as np
import cv2
import insightface
import os

app = FastAPI()

# GPU vs CPU: 0 for GPU, -1 for CPU
CTX_ID = int(os.getenv("INSIGHTFACE_CTX_ID", "-1"))

face_app = insightface.app.FaceAnalysis(name="buffalo_l")
face_app.prepare(ctx_id=CTX_ID, det_size=(640, 640))


class EmbedRequest(BaseModel):
    imageBase64: str


class EmbedResponse(BaseModel):
    embedding: list[float] | None


@app.get("/health")
def health():
    return {"status": "ok", "model": "buffalo_l", "ctx_id": CTX_ID}


@app.post("/embed", response_model=EmbedResponse)
def embed(req: EmbedRequest):
    data = req.imageBase64.split(",")[-1]
    try:
        img_bytes = base64.b64decode(data)
    except Exception:
        return {"embedding": None}

    img_array = np.frombuffer(img_bytes, np.uint8)
    img = cv2.imdecode(img_array, cv2.IMREAD_COLOR)
    if img is None:
        return {"embedding": None}

    faces = face_app.get(img)
    if not faces:
        return {"embedding": None}

    emb = faces[0].normed_embedding
    if emb is None:
        return {"embedding": None}

    return {"embedding": emb.tolist()}

