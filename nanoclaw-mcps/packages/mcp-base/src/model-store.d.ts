/**
 * Manages runtime model configuration via shared config/models.json file
 * Reads fresh on every call (no caching) so model swaps take effect instantly
 */
export interface ModelConfig {
    [mcpName: string]: {
        model: string;
        lastUpdated: string;
        callCount: number;
        totalInputChars: number;
        totalOutputChars: number;
    };
}
export declare class ModelConfigStore {
    private configPath;
    constructor(configPath?: string);
    /**
     * Get the model for an MCP service (reads file fresh)
     */
    getModel(mcpName: string, fallback: string): string;
    /**
     * Set the model for an MCP service
     */
    setModel(mcpName: string, model: string): void;
    /**
     * Record a tool call for statistics
     */
    recordCall(mcpName: string, inputChars: number, outputChars: number): void;
    /**
     * Get all configuration
     */
    getAll(): ModelConfig;
    /**
     * Reset statistics for one or all MCPs
     */
    resetStats(mcpName?: string): void;
    private readConfig;
    private writeConfig;
}
//# sourceMappingURL=model-store.d.ts.map