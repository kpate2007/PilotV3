import { getFacesReadyForEnrollment, getFaceTrack, removeFaceTrack } from "./faceTracker";
import { addContact, getAllContacts } from "./contacts";
import { extractFaceEmbedding } from "./faceMatcher";
import { broadcastAlert } from "./server";

// Track pending enrollment prompts to avoid duplicate prompts
const pendingPrompts: Set<string> = new Set();

/**
 * Check face tracker for faces ready for enrollment and send prompts.
 * Should be called periodically (e.g., after each frame analysis).
 */
export async function checkForEnrollmentPrompts(imageBase64?: string): Promise<void> {
  const readyFaces = getFacesReadyForEnrollment();

  for (const track of readyFaces) {
    // Skip if we've already sent a prompt for this face
    if (pendingPrompts.has(track.faceId)) {
      continue;
    }

    // Mark as pending
    pendingPrompts.add(track.faceId);

    // Send WebSocket alert prompting user to enroll
    broadcastAlert({
      type: "enrollment_prompt",
      message: `A person has been visible for 5 minutes. Would you like to enroll them as a contact?`,
      confidence: 1.0,
      timestamp: new Date().toISOString(),
    });

    // Also send a structured message with faceId for the frontend
    // We'll need to extend broadcastAlert or create a separate function
    // For now, include faceId in the message metadata via a custom alert type
    broadcastEnrollmentPrompt(track.faceId, track);
  }
}

/**
 * Broadcast a structured enrollment prompt message.
 */
function broadcastEnrollmentPrompt(faceId: string, track: any): void {
  broadcastAlert({
    type: "enrollment_prompt",
    message: "A person has been visible for 5 minutes. Would you like to enroll them as a contact?",
    confidence: 1.0,
    timestamp: new Date().toISOString(),
    faceId: faceId,
    track: {
      firstSeen: track.firstSeen,
      totalVisibleTime: track.totalVisibleTime,
    },
  });
}

/**
 * Confirm enrollment of a face that was prompted.
 * Extracts embedding from the current frame and saves the contact.
 */
export async function confirmEnrollment(
  faceId: string,
  name: string,
  description: string,
  imageBase64: string,
  bbox?: [number, number, number, number]
): Promise<{ success: boolean; contactId?: string; error?: string }> {
  try {
    // Get the face track to verify it exists
    const track = getFaceTrack(faceId);
    if (!track) {
      return { success: false, error: "Face track not found" };
    }

    // Extract face embedding - wrap in try-catch to handle errors gracefully
    let embedding: Float32Array | null = null;
    try {
      embedding = await extractFaceEmbedding(imageBase64, bbox || track.lastBbox);
    } catch (extractError) {
      // eslint-disable-next-line no-console
      console.debug("Error extracting face embedding for enrollment:", extractError);
      return { success: false, error: "Could not extract face embedding: " + (extractError instanceof Error ? extractError.message : "Unknown error") };
    }
    
    if (!embedding) {
      return { success: false, error: "Could not extract face embedding" };
    }

    // Check if contact with same name already exists
    const existingContacts = getAllContacts();
    if (existingContacts.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      return { success: false, error: "Contact with this name already exists" };
    }

    // Add contact
    const contact = addContact(name, description, embedding);

    // Remove from pending prompts and tracker
    pendingPrompts.delete(faceId);
    removeFaceTrack(faceId);

    // Send confirmation alert
    broadcastAlert({
      type: "enrollment_confirmed",
      message: `Successfully enrolled ${name}`,
      confidence: 1.0,
      timestamp: new Date().toISOString(),
    });

    return { success: true, contactId: contact.id };
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("Error confirming enrollment:", error);
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

/**
 * Reject/dismiss an enrollment prompt.
 */
export function rejectEnrollmentPrompt(faceId: string): void {
  pendingPrompts.delete(faceId);
  // Optionally remove the track to stop tracking this face
  // removeFaceTrack(faceId);
}

/**
 * Get all pending enrollment prompts.
 */
export function getPendingPrompts(): string[] {
  return Array.from(pendingPrompts);
}

