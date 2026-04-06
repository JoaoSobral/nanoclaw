/**
 * OpenRouter API client for LLM completions
 * Credentials are injected by OneCLI gateway, not stored in code
 */

interface CompletionOptions {
  model?: string;
  jsonMode?: boolean;
  maxInputChars?: number;
}

export interface CompletionResult {
  text: string;
  inputChars: number;
  outputChars: number;
}

export class OpenRouterClient {
  private defaultModel: string;
  private readonly API_BASE = 'https://openrouter.ai/api/v1';

  constructor(defaultModel: string) {
    this.defaultModel = defaultModel;
  }

  async complete(
    system: string,
    user: string,
    options: CompletionOptions = {}
  ): Promise<CompletionResult> {
    const model = options.model || this.defaultModel;
    const maxInputChars = options.maxInputChars || 12000;

    // Truncate input if needed
    let truncatedUser = user;
    if (user.length > maxInputChars) {
      truncatedUser = user.substring(0, maxInputChars) + '\n[truncated]';
    }

    // Reasoning models (o1, o3, o4 series) reject custom temperature
    const isReasoningModel = /\/(o1|o3|o4)[-\w]*/.test(model) || /^(o1|o3|o4)[-\w]*/.test(model);

    // When using JSON mode, ensure both system and user messages mention JSON
    // (some providers validate all messages, and reasoning models may drop system role)
    let systemPrompt = system;
    if (options.jsonMode && !system.toLowerCase().includes('json')) {
      systemPrompt = system + '\n\nRespond with valid JSON.';
    }
    let userContent = truncatedUser;
    if (options.jsonMode && !truncatedUser.toLowerCase().includes('json')) {
      userContent = truncatedUser + '\n\nRespond with valid JSON.';
    }

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent }
    ];

    const body: Record<string, unknown> = {
      model,
      messages,
      max_tokens: 2000
    };

    if (!isReasoningModel) {
      body.temperature = 0.7;
    }

    // Add JSON mode if requested
    if (options.jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    try {
      const response = await fetch(`${this.API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://github.com/anthropics/nanoclaw',
          'X-Title': 'NanoClaw MCP'
          // Authorization header is injected by OneCLI gateway
        },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`OpenRouter API error ${response.status}: ${errorText}`);
      }

      const data = await response.json() as {
        choices: Array<{ message: { content: string } }>;
        usage: { prompt_tokens: number; completion_tokens: number };
      };

      const text = data.choices[0]?.message?.content || '';
      const inputChars = truncatedUser.length;
      const outputChars = text.length;

      return { text, inputChars, outputChars };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`OpenRouter completion failed: ${message}`);
    }
  }
}
