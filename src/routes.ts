import { Router } from "express";
import { analyzeFrameBase64 } from "./visionWorker";
import { getRecentAtoms } from "./stm";
import { answerPrompt } from "./promptHandler";
import { transcribeAudio } from "./transcribeAudio";
import { detectEvents, addOngoingCommand, removeOngoingCommand, getOngoingCommands, Alert } from "./eventDetector";
import { broadcastAlert } from "./server";
import { updateFaceVisibility } from "./faceTracker";
import { checkForEnrollmentPrompts, confirmEnrollment, rejectEnrollmentPrompt } from "./enrollmentPrompt";
import { getAllContacts, addContact, deleteContact } from "./contacts";
import { extractFaceEmbedding } from "./faceMatcher";

const router = Router();

// Receive a single frame from the browser (base64 JPEG) and analyze it.
router.post("/api/frame", async (req, res) => {
  const { imageBase64 } = req.body as { imageBase64?: string };
  if (!imageBase64) {
    return res.status(400).json({ error: "imageBase64 is required" });
  }
  const tsIso = new Date().toISOString();
  try {
    const atom = await analyzeFrameBase64(imageBase64, tsIso);
    
    // Update face visibility tracking
    updateFaceVisibility(atom);
    
    // Check for enrollment prompts (faces that reached 5 minutes)
    // Only attempt if models are loaded
    try {
      const { areModelsLoaded } = await import("./faceMatcher");
      if (areModelsLoaded()) {
        await checkForEnrollmentPrompts(imageBase64);
      }
    } catch (enrollmentError) {
      // eslint-disable-next-line no-console
      console.debug("Enrollment prompt check failed (non-critical):", enrollmentError instanceof Error ? enrollmentError.message : String(enrollmentError));
    }
    
    // Run event detection and send alerts
    const alerts = detectEvents(atom);
    for (const alert of alerts) {
      broadcastAlert({
        type: alert.type,
        message: alert.message,
        confidence: alert.confidence,
        timestamp: alert.timestamp,
      });
    }
    
    res.json({ atom, alerts: alerts.length > 0 ? alerts : undefined });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("vision error", err);
    res.status(500).json({ error: "vision analysis failed" });
  }
});

// Debug endpoint to inspect recent STM atoms
router.get("/api/stm", (_req, res) => {
  res.json({ atoms: getRecentAtoms() });
});

// Accept audio input, transcribe it, then answer
router.post("/api/ask", async (req, res) => {
  const { audioBase64, mimeType, prompt } = req.body as {
    audioBase64?: string;
    mimeType?: string;
    prompt?: string;
  };

  let questionText = prompt;

  // If audio is provided, transcribe it first
  if (audioBase64 && mimeType) {
    try {
      questionText = await transcribeAudio(audioBase64, mimeType);
      // eslint-disable-next-line no-console
      console.log("Transcribed question:", questionText);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("transcription error", err);
      return res.status(500).json({ error: "audio transcription failed" });
    }
  }

  if (!questionText || questionText.trim().length === 0) {
    return res.status(400).json({ error: "prompt or audio is required" });
  }

  try {
    const answer = await answerPrompt(questionText);
    res.json({ answer, transcribedQuestion: questionText });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("prompt error", err);
    res.status(500).json({ error: "prompt handling failed" });
  }
});

// Ongoing commands API
router.get("/api/ongoing-commands", (_req, res) => {
  res.json({ commands: getOngoingCommands() });
});

router.post("/api/ongoing-commands", (req, res) => {
  const { command, condition } = req.body as { command?: string; condition?: string };
  if (!command || !condition) {
    return res.status(400).json({ error: "command and condition are required" });
  }
  const id = addOngoingCommand(command, condition);
  res.json({ id, commands: getOngoingCommands() });
});

router.delete("/api/ongoing-commands/:id", (req, res) => {
  const { id } = req.params;
  const removed = removeOngoingCommand(id);
  if (!removed) {
    return res.status(404).json({ error: "command not found" });
  }
  res.json({ success: true, commands: getOngoingCommands() });
});

// Contact management API
router.get("/api/contacts", (_req, res) => {
  const contacts = getAllContacts();
  // Convert Float32Array to regular array for JSON serialization (or omit embedding)
  const contactsWithoutEmbeddings = contacts.map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description,
    enrolledAt: c.enrolledAt,
  }));
  res.json({ contacts: contactsWithoutEmbeddings });
});

router.post("/api/contacts", async (req, res) => {
  // eslint-disable-next-line no-console
  console.log("POST /api/contacts - received request");
  
  const { imageBase64, name, description, bbox } = req.body as {
    imageBase64?: string;
    name?: string;
    description?: string;
    bbox?: [number, number, number, number];
  };

  if (!imageBase64 || !name) {
    // eslint-disable-next-line no-console
    console.log("POST /api/contacts - missing required fields");
    return res.status(400).json({ error: "imageBase64 and name are required" });
  }

  // eslint-disable-next-line no-console
  console.log("POST /api/contacts - processing contact for:", name);

  try {
    // Extract face embedding
    // Only attempt if models are loaded
    let embedding: Float32Array | null = null;
    
    // Check if models are available before attempting face extraction
    const { areModelsLoaded } = await import("./faceMatcher");
    if (!areModelsLoaded()) {
      // eslint-disable-next-line no-console
      console.error("Face recognition models not loaded, cannot enroll contact");
      return res.status(503).json({ 
        success: false,
        error: "Face recognition models are not available. Please ensure models are loaded." 
      });
    }
    
    // Attempt face extraction - REQUIRED for enrollment
    // eslint-disable-next-line no-console
    console.log("Attempting face extraction for contact...");
    
    try {
      // No timeout - let it complete naturally (should be fast for valid images)
      embedding = await extractFaceEmbedding(imageBase64, bbox);
      
      if (embedding) {
        // eslint-disable-next-line no-console
        console.log("Face extraction successful, embedding created");
      } else {
        // eslint-disable-next-line no-console
        console.error("Face extraction failed: No face detected in image");
        return res.status(400).json({ 
          success: false,
          error: "No face detected in the provided image. Please upload a clear photo with a visible face." 
        });
      }
    } catch (faceError) {
      // Log the error for debugging
      const errorMsg = faceError instanceof Error ? faceError.message : String(faceError);
      const errorStack = (faceError instanceof Error ? faceError.stack : "") || "";
      
      // Check if this is a canvas width error
      if (errorMsg.includes("Canvas width is 0") || errorMsg.includes("width is 0") ||
          errorStack.includes("Canvas width is 0") || errorStack.includes("fromPixels")) {
        // eslint-disable-next-line no-console
        console.error("Face extraction failed: Canvas width error - image may be invalid or corrupted");
        return res.status(400).json({ 
          success: false,
          error: "Failed to process image. Please try a different image file (JPEG or PNG)." 
        });
      }
      
      // Log other errors
      // eslint-disable-next-line no-console
      console.error("Face extraction failed:", errorMsg);
      return res.status(400).json({ 
        success: false,
        error: `Face extraction failed: ${errorMsg}. Please ensure the image contains a clear, visible face.` 
      });
    }
    
    // At this point, embedding must be valid (we've already checked and returned errors if not)
    if (!embedding) {
      // This should never happen, but safety check
      // eslint-disable-next-line no-console
      console.error("Unexpected: embedding is null after successful extraction");
      return res.status(500).json({ 
        success: false,
        error: "Internal error: Face extraction completed but no embedding was created." 
      });
    }

    // Add contact with embedding
    // eslint-disable-next-line no-console
    console.log("POST /api/contacts - adding contact to storage");
    const contact = addContact(name, description || "", embedding);

    // Get all contacts safely
    let contactsList: Array<{ id: string; name: string; description: string; enrolledAt: string }> = [];
    try {
      contactsList = getAllContacts().map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        enrolledAt: c.enrolledAt,
      }));
    } catch (contactsError) {
      // eslint-disable-next-line no-console
      console.error("Error getting contacts list:", contactsError);
      // Continue with empty list
    }

    // eslint-disable-next-line no-console
    console.log("POST /api/contacts - sending success response");
    res.json({
      success: true,
      contact: {
        id: contact.id,
        name: contact.name,
        description: contact.description,
        enrolledAt: contact.enrolledAt,
      },
      contacts: contactsList,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("Error adding contact:", err);
    // Make sure we always send a response, even on error
    if (!res.headersSent) {
      try {
        res.status(500).json({ 
          success: false,
          error: "Failed to add contact: " + (err instanceof Error ? err.message : String(err)) 
        });
      } catch (responseError) {
        // eslint-disable-next-line no-console
        console.error("Failed to send error response:", responseError);
        // Last resort - try to send a basic error
        try {
          if (!res.headersSent) {
            res.status(500).end("Internal server error");
          }
        } catch (finalError) {
          // eslint-disable-next-line no-console
          console.error("Completely failed to send response:", finalError);
        }
      }
    }
  }
});

router.delete("/api/contacts/:id", (req, res) => {
  const { id } = req.params;
  const removed = deleteContact(id);
  if (!removed) {
    return res.status(404).json({ error: "contact not found" });
  }
  res.json({ success: true });
});

// Enrollment confirmation API
router.post("/api/enrollment/confirm", async (req, res) => {
  const { faceId, name, description, imageBase64, bbox } = req.body as {
    faceId?: string;
    name?: string;
    description?: string;
    imageBase64?: string;
    bbox?: [number, number, number, number];
  };

  if (!faceId || !name || !imageBase64) {
    return res.status(400).json({ error: "faceId, name, and imageBase64 are required" });
  }

  try {
    const result = await confirmEnrollment(faceId, name, description || "", imageBase64, bbox);
    if (!result.success) {
      return res.status(400).json({ error: result.error || "Failed to confirm enrollment" });
    }

    res.json({ success: true, contactId: result.contactId });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("Error confirming enrollment:", err);
    res.status(500).json({ error: "Failed to confirm enrollment" });
  }
});

router.post("/api/enrollment/reject", (req, res) => {
  const { faceId } = req.body as { faceId?: string };
  if (!faceId) {
    return res.status(400).json({ error: "faceId is required" });
  }

  rejectEnrollmentPrompt(faceId);
  res.json({ success: true });
});

export default router;


