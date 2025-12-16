import OpenAI from "openai";
import { getRecentAtoms } from "./stm";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function answerPrompt(prompt: string): Promise<string> {
  const recent = getRecentAtoms(30);
  const contextSummary = JSON.stringify(recent);

  const system = `
You are Pathlight, a blind-assist guide.
You already have precomputed scene context from the last ~30 seconds.
Use ONLY the provided JSON context and the user's prompt.
Be concise, spoken, and practical. Assume responses will be read aloud.
If you are unsure, say you are not sure rather than hallucinating.
`;

  const user = `
User prompt:
${prompt}

Recent context JSON:
${contextSummary}
`;

  const completion = await client.chat.completions.create({
    model: process.env.OPENAI_TEXT_MODEL || "gpt-5.2",
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });

  const text = completion.choices[0]?.message?.content ?? "";
  return text.trim();
}


