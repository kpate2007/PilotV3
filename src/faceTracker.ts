import { ContextAtom, Person } from "./stm";

export interface FaceTrack {
  faceId: string; // Stable identifier (hash of appearance features or bbox)
  firstSeen: number; // timestamp (ms)
  totalVisibleTime: number; // milliseconds
  lastSeen: number; // timestamp (ms)
  lastBbox: [number, number, number, number]; // [x, y, width, height]
  appearanceHash: string; // Hash of appearance features for stability
}

const FIVE_MINUTES_MS = 5 * 60 * 1000; // 5 minutes in milliseconds
const TRACKING_THRESHOLD_MS = 2000; // If face not seen for 2 seconds, pause tracking

// In-memory face tracking (per session)
const faceTracks: Map<string, FaceTrack> = new Map();

/**
 * Generate a stable face ID from appearance features.
 * Uses a combination of appearance characteristics to create a stable identifier.
 */
function generateFaceId(person: Person, bbox: [number, number, number, number]): string {
  const appearance = person.appearance || {};
  const features = [
    appearance.hair_color || "unknown",
    appearance.hair_style || "unknown",
    appearance.clothing_color || "unknown",
    appearance.approximate_age || "unknown",
  ].join("|");

  // Include bbox center position (normalized) for additional stability
  const centerX = (bbox[0] + bbox[2] / 2).toFixed(0);
  const centerY = (bbox[1] + bbox[3] / 2).toFixed(0);

  // Simple hash function
  const hash = `${features}_${centerX}_${centerY}`;
  return hash;
}

/**
 * Update face visibility tracking from a new context atom.
 */
export function updateFaceVisibility(atom: ContextAtom): void {
  const now = Date.now();

  // Process each detected person
  for (const person of atom.people) {
    if (!person.bbox || person.bbox.length !== 4) continue;

    const bbox = person.bbox as [number, number, number, number];
    const faceId = generateFaceId(person, bbox);
    const appearanceHash = JSON.stringify(person.appearance || {});

    let track = faceTracks.get(faceId);

    if (!track) {
      // New face detected
      track = {
        faceId,
        firstSeen: now,
        totalVisibleTime: 0,
        lastSeen: now,
        lastBbox: bbox,
        appearanceHash,
      };
      faceTracks.set(faceId, track);
    } else {
      // Update existing track
      const timeSinceLastSeen = now - track.lastSeen;

      if (timeSinceLastSeen <= TRACKING_THRESHOLD_MS) {
        // Face is still visible (or reappeared quickly)
        track.totalVisibleTime += timeSinceLastSeen;
        track.lastSeen = now;
        track.lastBbox = bbox;
        // Update appearance hash if it changed significantly
        if (appearanceHash !== track.appearanceHash) {
          track.appearanceHash = appearanceHash;
        }
      } else {
        // Face disappeared for a while, don't add to total time
        // But update lastSeen to current time for next appearance
        track.lastSeen = now;
      }
    }
  }

  // Clean up tracks that haven't been seen in a while (10 minutes)
  const CLEANUP_THRESHOLD_MS = 10 * 60 * 1000;
  for (const [faceId, track] of faceTracks.entries()) {
    if (now - track.lastSeen > CLEANUP_THRESHOLD_MS) {
      faceTracks.delete(faceId);
    }
  }
}

/**
 * Get faces that have reached the 5-minute threshold and are ready for enrollment.
 */
export function getFacesReadyForEnrollment(): FaceTrack[] {
  const ready: FaceTrack[] = [];
  const now = Date.now();

  for (const track of faceTracks.values()) {
    // Calculate current total time (including time since last seen if within threshold)
    let currentTotalTime = track.totalVisibleTime;
    const timeSinceLastSeen = now - track.lastSeen;
    if (timeSinceLastSeen <= TRACKING_THRESHOLD_MS) {
      currentTotalTime += timeSinceLastSeen;
    }

    if (currentTotalTime >= FIVE_MINUTES_MS) {
      ready.push(track);
    }
  }

  return ready;
}

/**
 * Get a specific face track by faceId.
 */
export function getFaceTrack(faceId: string): FaceTrack | undefined {
  return faceTracks.get(faceId);
}

/**
 * Remove a face track (e.g., after enrollment).
 */
export function removeFaceTrack(faceId: string): boolean {
  return faceTracks.delete(faceId);
}

/**
 * Reset all face tracks (called on app start or session reset).
 */
export function resetSession(): void {
  faceTracks.clear();
}

/**
 * Get all active face tracks (for debugging).
 */
export function getAllTracks(): FaceTrack[] {
  return Array.from(faceTracks.values());
}

