export type AiProviderKind = "ollama" | "none";
const baseUrl="http://127.0.0.1:11434";
export function getAiProviderKind(): AiProviderKind {
  return process.env.NODE_ENV === "test" || process.env.LOCAL_AI === "off" ? "none" : "ollama";
}
export function getActiveAiProviderLabel() {
  return isLiveAiAvailable() ? "Local Ollama · automatic fallback" : "Rules only";
}
export function isLiveAiAvailable(){return getAiProviderKind() === "ollama"}
export async function callLocalJson(params: {
  system: string;
  prompt: string;
  maxOutputTokens?: number;
  format?:object;timeout?:number;
}): Promise<{ text: string; tokensIn: number; tokensOut: number; provider: AiProviderKind }> {
  const kind = getAiProviderKind();

  if (kind === "ollama") {

    const model = process.env.OLLAMA_MODEL || "llama3.2:3b";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeout??1650);
    try {
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST", redirect: "error",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          format: params.format??"json",
          options: {
            temperature: 0.15,
            num_predict: Math.max(params.maxOutputTokens ?? 700, 750),
          },
          messages: [
            { role: "system", content: params.system },
            { role: "user", content: params.prompt },
          ],
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Ollama ${res.status}: ${errText.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
      };
      return {
        text: data.message?.content ?? "",
        tokensIn: data.prompt_eval_count ?? 0,
        tokensOut: data.eval_count ?? 0,
        provider: "ollama",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw Error("Local inference disabled");
}

export async function embedTextIfLive(text: string): Promise<number[] | null> {
  const kind = getAiProviderKind();
  if (kind === "none" || !text.trim()) return null;

  if (kind === "ollama") {
    // Only call Ollama embeddings if explicitly configured; default uses fast local hashed embed
    const embedModel = process.env.OLLAMA_EMBED_MODEL;
    if (!embedModel) return null;
    try {
  
      const res = await fetch(`${baseUrl}/api/embed`, {
        method: "POST", redirect: "error",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(450), body: JSON.stringify({ model: embedModel, input: text.slice(0, 1200) }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { embeddings?: number[][] };
      return data.embeddings?.[0] ?? null;
    } catch {
      return null;
    }
  }

  return null;
}
