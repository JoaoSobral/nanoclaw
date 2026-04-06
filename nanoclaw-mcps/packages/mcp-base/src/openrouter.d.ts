/**
 * OpenRouter API client for LLM completions
 * Credentials are injected by OneCLI gateway, not stored in code
 */
interface CompletionOptions {
    model?: string;
    jsonMode?: boolean;
    maxInputChars?: number;
}
interface CompletionResult {
    text: string;
    inputChars: number;
    outputChars: number;
}
export declare class OpenRouterClient {
    private defaultModel;
    private readonly API_BASE;
    constructor(defaultModel: string);
    complete(system: string, user: string, options?: CompletionOptions): Promise<CompletionResult>;
}
export {};
//# sourceMappingURL=openrouter.d.ts.map