/**
 * MCP Server factory using @modelcontextprotocol/sdk
 * Creates stdio-based MCP servers for integration with agent SDK
 */
import { z } from 'zod';
import { OpenRouterClient } from './openrouter.js';
import { ModelConfigStore } from './model-store.js';
export interface ToolDefinition {
    name: string;
    description: string;
    inputSchema: z.ZodType<unknown>;
    handler: (args: unknown, ctx: {
        openrouter: OpenRouterClient;
        config: ModelConfigStore;
    }) => Promise<unknown>;
}
export interface CreateMcpServerOptions {
    name: string;
    port?: number;
    defaultModel: string;
    tools: ToolDefinition[];
}
/**
 * Create and run an MCP stdio server
 * Communicates via stdin/stdout for integration with Claude Agent SDK
 * Credentials are injected by OneCLI gateway, not stored in code
 */
export declare function createMcpServer(options: CreateMcpServerOptions): Promise<void>;
//# sourceMappingURL=server.d.ts.map