export type LLMMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type LLMOptions = {
  temperature?: number;
  max_tokens?: number;
};

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

export async function generateWithCopilotCompatibleAPI(
  messages: LLMMessage[],
  options: LLMOptions = {},
): Promise<string> {
  const apiKey = process.env.COPILOT_API_KEY;
  const baseUrl = (process.env.COPILOT_API_BASE_URL ?? "https://api.openai.com/v1").replace(
    /\/+$/,
    "",
  );
  const model = process.env.COPILOT_MODEL ?? "gpt-4o-mini";

  if (!apiKey) {
    throw new Error("COPILOT_API_KEY is required for Copilot-compatible provider requests.");
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.max_tokens ?? 900,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Copilot-compatible API request failed with status ${response.status} ${response.statusText}`,
    );
  }

  const data = (await response.json()) as ChatCompletionResponse;
  const content = data.choices?.[0]?.message?.content;

  if (typeof content !== "string" || content.trim().length === 0) {
    throw new Error("Copilot-compatible API response did not include message content.");
  }

  return content;
}

export function getSafeLLMErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "LLM provider request failed";
  const apiKey = process.env.COPILOT_API_KEY;
  const sanitized = apiKey ? message.replaceAll(apiKey, "") : message;

  return sanitized.slice(0, 300);
}
