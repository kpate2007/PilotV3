import OpenAI from "openai";
import { addAtom, ContextAtom, Person } from "./stm";
import { extractAndMatch } from "./faceMatcher";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function analyzeFrameBase64(b64Jpeg: string, tsIso: string): Promise<ContextAtom> {
  const prompt = `
You are a real-time scene analyzer for a blind-assist system.
Return ONLY valid JSON matching this schema:
{
  "ts": string,
  "scene": string,
  "people": [{
    "id_hint": string,
    "bbox": [number,number,number,number],
    "action": string,
    "appearance": {
      "hair_color": string (e.g., "black", "brown", "blonde", "red", "gray"),
      "hair_style": string (e.g., "short", "long", "curly", "straight"),
      "clothing_color": string,
      "clothing_type": string (e.g., "shirt", "jacket", "dress"),
      "approximate_age": string (e.g., "young adult", "middle-aged", "elderly"),
      "other_notable_features": string
    },
    "confidence": number
  }],
  "objects": [{"label": string, "bbox":[number,number,number,number], "distance_hint": string, "risk": string, "confidence": number}],
  "text": [{"content": string, "location_hint": string, "confidence": number}],
  "hazards": [{"type": string, "why": string, "confidence": number}],
  "anomalies": [{"what": string, "why_interesting": string, "confidence": number}]
}
Rules:
- Be concise. Prefer phrases.
- For people: Always include appearance details (hair_color, clothing_color, etc.) when visible. If a detail is not visible, omit that field (don't set to null).
- Only include high-signal items (top ~10 objects max).
- If unsure, lower confidence.
- ts must equal: ${tsIso}
`;

  const res = await client.responses.create({
    // Allow overriding via env; default to gpt-5.2 as specified in product memo
    model: process.env.OPENAI_VISION_MODEL || "gpt-5.2",
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: prompt },
          {
            type: "input_image",
            image_url: `data:image/jpeg;base64,${b64Jpeg}`,
            detail: "high", // Use high detail for better appearance detection
          },
        ],
      },
    ],
  });

  const text = (res as any).output_text as string;
  const atom = JSON.parse(text) as ContextAtom;

  // Match faces against enrolled contacts and update id_hint
  // Only attempt if models are loaded and we have people to match
  try {
    const { areModelsLoaded } = await import("./faceMatcher");
    if (areModelsLoaded() && atom.people.length > 0) {
      await matchFacesInAtom(atom, b64Jpeg);
    }
  } catch (faceMatchError) {
    // Silently skip face matching if it fails - this is expected if models aren't loaded
    // eslint-disable-next-line no-console
    console.debug("Face matching skipped:", faceMatchError instanceof Error ? faceMatchError.message : String(faceMatchError));
  }

  addAtom(atom);
  return atom;
}

/**
 * Match detected faces against enrolled contacts and update id_hint.
 * Runs asynchronously to avoid blocking the main analysis flow.
 */
async function matchFacesInAtom(atom: ContextAtom, imageBase64: string): Promise<void> {
  // Only process if there are people detected and we have contacts to match against
  if (atom.people.length === 0) {
    return;
  }

  // Check if we have any contacts to match against
  const { getAllContacts } = await import("./contacts");
  const contacts = getAllContacts();
  if (contacts.length === 0) {
    // No contacts to match against, skip
    return;
  }

  // Check if face recognition is available (models loaded)
  // If not, skip face matching entirely to avoid errors
  try {
    // Process face matching for each detected person
    const matchPromises = atom.people.map(async (person: Person) => {
      // Skip if already enrolled
      if (person.id_hint && person.id_hint.startsWith("enrolled:")) {
        return;
      }

      // Skip if no bounding box
      if (!person.bbox || person.bbox.length !== 4) {
        return;
      }

      try {
        // Validate bbox before attempting face matching
        const [x, y, width, height] = person.bbox as [number, number, number, number];
        if (!width || !height || width <= 0 || height <= 0 || x < 0 || y < 0) {
          // Invalid bbox, skip face matching for this person
          return;
        }
        
        // Extract embedding and match against contacts
        const match = await extractAndMatch(imageBase64, person.bbox as [number, number, number, number], 0.6);

        if (match) {
          // Update id_hint to indicate this person is enrolled
          person.id_hint = `enrolled:${match.name}`;
          // eslint-disable-next-line no-console
          console.log(`Matched face to enrolled contact: ${match.name} (similarity: ${match.similarity.toFixed(2)})`);
        }
      } catch (error) {
        // Silently fail - face matching is optional and shouldn't break the main flow
        // eslint-disable-next-line no-console
        console.debug("Face matching failed for person:", error);
      }
    });

    // Wait for all matches to complete (with timeout to avoid blocking too long)
    // Use allSettled to ensure all promises complete even if some fail
    const results = await Promise.allSettled(matchPromises);
    
    // Log any failures for debugging (but don't throw)
    for (const result of results) {
      if (result.status === "rejected") {
        // eslint-disable-next-line no-console
        console.debug("Face matching promise rejected:", result.reason);
      }
    }
  } catch (error) {
    // If face recognition models aren't available, just skip matching
    // This is expected if models aren't loaded
    // eslint-disable-next-line no-console
    console.debug("Face matching unavailable (models not loaded):", error);
    // Don't rethrow - face matching is optional and shouldn't crash the server
  }
}


