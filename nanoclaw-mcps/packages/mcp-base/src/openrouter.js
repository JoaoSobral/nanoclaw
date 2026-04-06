/**
 * OpenRouter API client for LLM completions
 * Credentials are injected by OneCLI gateway, not stored in code
 */
export class OpenRouterClient {
    constructor(defaultModel) {
        this.API_BASE = 'https://openrouter.ai/api/v1';
        this.defaultModel = defaultModel;
    }
    async complete(system, user, options = {}) {
        const model = options.model || this.defaultModel;
        const maxInputChars = options.maxInputChars || 12000;
        // Truncate input if needed
        let truncatedUser = user;
        if (user.length > maxInputChars) {
            truncatedUser = user.substring(0, maxInputChars) + '\n[truncated]';
        }
        const messages = [
            { role: 'system', content: system },
            { role: 'user', content: truncatedUser }
        ];
        const body = {
            model,
            messages,
            temperature: 0.7,
            max_tokens: 2000
        };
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
            const data = await response.json();
            const text = data.choices[0]?.message?.content || '';
            const inputChars = truncatedUser.length;
            const outputChars = text.length;
            return { text, inputChars, outputChars };
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`OpenRouter completion failed: ${message}`);
        }
    }
}
