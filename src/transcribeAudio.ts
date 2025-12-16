import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Transcribe audio from base64 data URL to text using Whisper.
 * @param audioBase64 - Base64-encoded audio data (without data:audio/... prefix)
 * @param mimeType - MIME type like "audio/webm" or "audio/mp4"
 */
export async function transcribeAudio(audioBase64: string, mimeType: string): Promise<string> {
  // Convert base64 to a Buffer
  const audioBuffer = Buffer.from(audioBase64, "base64");

  // Determine file extension from MIME type
  let fileExtension = "webm";
  if (mimeType.includes("mp4") || mimeType.includes("m4a")) {
    fileExtension = "mp4";
  } else if (mimeType.includes("wav")) {
    fileExtension = "wav";
  } else if (mimeType.includes("ogg")) {
    fileExtension = "ogg";
  }

  // Create a File object for the OpenAI API (Node.js 18+ supports File constructor)
  const file = new File([audioBuffer], `audio.${fileExtension}`, { type: mimeType });

  const transcription = await client.audio.transcriptions.create({
    file: file,
    model: "whisper-1",
    language: "en", // Optional: specify language for better accuracy
  });

  return transcription.text.trim();
}

