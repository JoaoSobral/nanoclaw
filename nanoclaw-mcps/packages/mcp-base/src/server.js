/**
 * MCP Server factory using @modelcontextprotocol/sdk
 * Creates stdio-based MCP servers for integration with agent SDK
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { OpenRouterClient } from './openrouter.js';
import { ModelConfigStore } from './model-store.js';
/**
 * Create and run an MCP stdio server
 * Communicates via stdin/stdout for integration with Claude Agent SDK
 * Credentials are injected by OneCLI gateway, not stored in code
 */
export async function createMcpServer(options) {
    const { name, defaultModel, tools } = options;
    // Initialize clients
    // API credentials are injected by OneCLI gateway
    const openrouter = new OpenRouterClient(defaultModel);
    const configStore = new ModelConfigStore();
    // Create MCP server
    const server = new McpServer({
        name: `nanoclaw-${name}`,
        version: '0.1.0'
    });
    // Register tools
    for (const tool of tools) {
        server.tool(tool.name, tool.description, tool.inputSchema, async (args) => {
            const startTime = Date.now();
            const model = configStore.getModel(name, defaultModel);
            try {
                const result = await tool.handler(args, { openrouter, config: configStore });
                const duration = Date.now() - startTime;
                // Extract input/output char counts if present
                const inputChars = (result && typeof result === 'object' && 'inputChars' in result)
                    ? result.inputChars || 0
                    : 0;
                const outputChars = (result && typeof result === 'object' && 'outputChars' in result)
                    ? result.outputChars || 0
                    : 0;
                if (inputChars > 0 || outputChars > 0) {
                    configStore.recordCall(name, inputChars, outputChars);
                }
                console.error(`[${name}] tool=${tool.name} model=${model} in=${inputChars}chars out=${outputChars}chars duration=${duration}ms`);
                return {
                    content: [{ type: 'text', text: JSON.stringify(result) }],
                    isError: false
                };
            }
            catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                console.error(`[${name}] tool=${tool.name} ERROR: ${message}`);
                return {
                    content: [{ type: 'text', text: `Error: ${message}` }],
                    isError: true
                };
            }
        });
    }
    // Use stdio transport (stdin/stdout) for integration with Claude Agent SDK
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error(`[${name}] MCP stdio server started`);
}
