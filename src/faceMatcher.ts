import { findBestMatch } from "./contacts";
import { createCanvas, loadImage } from "canvas";

const INSIGHTFACE_URL =
  process.env.INSIGHTFACE_URL || "http://localhost:8001";

// Timeout for InsightFace service calls (in milliseconds)
const INSIGHTFACE_TIMEOUT = 5000; // 5 seconds

let modelsLoaded = false;
let modelsLoadFailed = false;

/**
 * Check if face recognition models are available.
 */
export function areModelsLoaded(): boolean {
  return modelsLoaded && !modelsLoadFailed;
}

/**
 * Wrap fetch with timeout.
 */
function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  return Promise.race([
    fetch(url, options),
    new Promise<Response>((_, reject) => {
      setTimeout(() => reject(new Error(`Request timeout after ${timeoutMs}ms`)), timeoutMs);
    }),
  ]);
}

/**
 * Ping InsightFace service /health to confirm it's available.
 */
export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) return;
  if (modelsLoadFailed) throw new Error("Face recognition models not available");

  try {
    const res = await fetchWithTimeout(
      `${INSIGHTFACE_URL}/health`,
      {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      },
      INSIGHTFACE_TIMEOUT
    );

    if (!res.ok) {
      throw new Error(`Health check failed with status ${res.status}`);
    }

    const body = (await res.json()) as { status?: string };
    if (body.status !== "ok") {
      throw new Error("InsightFace service not healthy");
    }

    modelsLoaded = true;
    // eslint-disable-next-line no-console
    console.log("InsightFace models available via microservice");
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("Failed to reach InsightFace service:", err);
    modelsLoadFailed = true;
    throw new Error("Face recognition models not available");
  }
}

/**
 * Crop image to bounding box region using canvas.
 * Returns cropped image as base64 data URL.
 */
async function cropImageToBbox(
  imageBase64: string,
  bbox: [number, number, number, number]
): Promise<string> {
  const base64Data = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
  const imageBuffer = Buffer.from(base64Data, "base64");
  const img = await loadImage(imageBuffer);

  const [x, y, width, height] = bbox;

  // Ensure bbox is within image bounds
  const cropX = Math.max(0, Math.min(x, img.width - 1));
  const cropY = Math.max(0, Math.min(y, img.height - 1));
  const cropWidth = Math.min(width, img.width - cropX);
  const cropHeight = Math.min(height, img.height - cropY);

  // Create canvas for cropped region
  const canvas = createCanvas(cropWidth, cropHeight);
  const ctx = canvas.getContext("2d");

  // Draw cropped region
  ctx.drawImage(
    img,
    cropX, cropY, cropWidth, cropHeight, // source region
    0, 0, cropWidth, cropHeight // destination
  );

  // Convert canvas to base64 data URL
  return canvas.toDataURL("image/jpeg");
}

/**
 * Call InsightFace /embed to get an embedding for the given base64 image.
 */
async function callInsightFace(
  imageBase64: string
): Promise<Float32Array | null> {
  try {
    const res = await fetchWithTimeout(
      `${INSIGHTFACE_URL}/embed`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64 }),
      },
      INSIGHTFACE_TIMEOUT
    );

    if (!res.ok) {
      // eslint-disable-next-line no-console
      console.error("InsightFace /embed error:", res.status, res.statusText);
      return null;
    }
    
    const body = (await res.json()) as { embedding: number[] | null };
    if (!body.embedding || body.embedding.length === 0) {
      return null;
    }
    
    return new Float32Array(body.embedding);
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    // eslint-disable-next-line no-console
    console.error("Failed to call InsightFace /embed:", errorMsg);
    
    // Check if it's a timeout
    if (errorMsg.includes("timeout")) {
      // eslint-disable-next-line no-console
      console.error("InsightFace service request timed out");
    }
    
        return null;
      }
    }
    
/**
 * Extract face embedding from a base64 image using InsightFace microservice.
 * @param imageBase64 - Base64-encoded image (with or without data URL prefix)
 * @param bbox - Optional bounding box [x, y, width, height] to crop face region
 */
export async function extractFaceEmbedding(
  imageBase64: string,
  bbox?: [number, number, number, number]
): Promise<Float32Array | null> {
  if (modelsLoadFailed) return null;

  if (!modelsLoaded) {
    try {
      await loadFaceModels();
    } catch {
      return null;
    }
  }

  // If bbox is provided, crop the image first
  let processedImageBase64 = imageBase64;
    if (bbox) {
      const [x, y, width, height] = bbox;
      
    // Validate bbox
      if (!width || !height || width <= 0 || height <= 0 || x < 0 || y < 0) {
        // eslint-disable-next-line no-console
      console.debug("Invalid bbox dimensions, skipping crop");
      // Continue with full image
    } else {
      try {
        processedImageBase64 = await cropImageToBbox(imageBase64, bbox);
        // eslint-disable-next-line no-console
        console.log(`Cropped image to bbox [${x}, ${y}, ${width}, ${height}]`);
      } catch (cropError) {
        // eslint-disable-next-line no-console
        console.warn("Failed to crop image to bbox, using full image:", cropError);
        // Continue with full image
      }
    }
  }

  // Ensure we send a data URL (Python side strips prefix)
  const base64Data = processedImageBase64.includes(",")
    ? processedImageBase64
    : `data:image/jpeg;base64,${processedImageBase64}`;

  const embedding = await callInsightFace(base64Data);
  return embedding ?? null;
}

/**
 * Match a face embedding against enrolled contacts.
 */
export async function matchFace(
  embedding: Float32Array,
  threshold: number = 0.6
): Promise<{ contactId: string; name: string; similarity: number } | null> {
  const match = findBestMatch(embedding, threshold);
  if (!match) return null;

  return {
    contactId: match.contact.id,
    name: match.contact.name,
    similarity: match.similarity,
  };
}

/**
 * Extract face embedding and match against contacts in one call.
 */
export async function extractAndMatch(
  imageBase64: string,
  bbox?: [number, number, number, number],
  threshold: number = 0.6
): Promise<{ contactId: string; name: string; similarity: number } | null> {
  const embedding = await extractFaceEmbedding(imageBase64, bbox);
  if (!embedding) return null;
  return matchFace(embedding, threshold);
}
