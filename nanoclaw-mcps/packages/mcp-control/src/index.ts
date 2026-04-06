/**
 * MCP Control - Model management and visibility tools
 * Provides list_mcps, set_model, and reset_stats tools
 */

import { createMcpServer, ToolDefinition, ModelConfigStore } from '@nanoclaw/mcp-base';
import { z } from 'zod';

// Known models and their pricing (per 1M tokens)
const MODEL_PRICES: Record<string, number> = {
  'meta-llama/llama-3.1-8b-instruct': 0.06,
  'meta-llama/llama-3.1-70b-instruct': 0.81,
  'google/gemma-2-9b-it': 0.08,
  'google/gemma-2-27b-it': 0.27,
  'mistralai/mistral-7b-instruct': 0.06,
  'mistralai/mistral-8x7b': 0.05,
  'mistralai/mixtral-8x22b': 0.65,
  'anthropic/claude-3-haiku': 0.25,
  'anthropic/claude-3-sonnet': 3,
  'anthropic/claude-3-opus': 15,
  'openai/gpt-4o-mini': 0.15,
  'openai/gpt-4o': 5,
  'openai/gpt-4-turbo': 10
};

const tools: ToolDefinition[] = [
  {
    name: 'list_mcps',
    description: 'List all available MCP services, their current models, statistics, and estimated costs',
    inputSchema: z.object({}),
    handler: async (args, { config }) => {
      const models = config.getAll();

      const mcps = Object.entries(models).map(([name, data]) => {
        const costPer1M = MODEL_PRICES[data.model] || 0;
        // Estimate cost: (tokens / 1M) * costPer1M. Approximate: 1 token ≈ 4 characters
        const estimatedInputCost = (data.totalInputChars / 4 / 1_000_000) * costPer1M;
        const estimatedOutputCost = (data.totalOutputChars / 4 / 1_000_000) * costPer1M;
        const totalEstimatedCost = estimatedInputCost + estimatedOutputCost;

        return {
          name,
          model: data.model,
          callCount: data.callCount,
          totalInputChars: data.totalInputChars,
          totalOutputChars: data.totalOutputChars,
          estimatedCostUsd: totalEstimatedCost.toFixed(4),
          lastUpdated: data.lastUpdated
        };
      });

      return {
        mcps,
        availableModels: Object.entries(MODEL_PRICES).map(([id, costPer1MTokens]) => ({
          id,
          costPer1MTokens
        })),
        modelUsed: 'n/a (control plane)'
      };
    }
  },

  {
    name: 'set_model',
    description: 'Change the model used by an MCP service',
    inputSchema: z.object({
      mcpName: z.string().describe('Name of the MCP service (e.g., mcp-twitter, mcp-linkedin)'),
      model: z.string().describe('Model ID from availableModels list')
    }),
    handler: async (args, { config }) => {
      const { mcpName, model } = args as { mcpName: string; model: string };

      // Validate model exists
      if (!MODEL_PRICES[model]) {
        return {
          success: false,
          message: `Unknown model: ${model}`,
          availableModels: Object.keys(MODEL_PRICES)
        };
      }

      try {
        config.setModel(mcpName, model);
        return {
          success: true,
          mcpName,
          model,
          effectiveImmediately: true,
          message: `Model for ${mcpName} switched to ${model} (takes effect on next call)`
        };
      } catch (error) {
        return {
          success: false,
          message: `Failed to update model: ${error instanceof Error ? error.message : String(error)}`
        };
      }
    }
  },

  {
    name: 'reset_stats',
    description: 'Reset call statistics for one or all MCP services',
    inputSchema: z.object({
      mcpName: z.string().optional().describe('Specific MCP to reset, or omit to reset all')
    }),
    handler: async (args, { config }) => {
      const { mcpName } = args as { mcpName?: string };

      try {
        config.resetStats(mcpName);
        return {
          success: true,
          message: mcpName
            ? `Stats reset for ${mcpName}`
            : 'Stats reset for all MCPs'
        };
      } catch (error) {
        return {
          success: false,
          message: `Failed to reset stats: ${error instanceof Error ? error.message : String(error)}`
        };
      }
    }
  }
];

// Start the server
const defaultModel = process.env.DEFAULT_MODEL || 'meta-llama/llama-3.1-8b-instruct';

createMcpServer({
  name: 'mcp-control',
  defaultModel,
  tools
}).catch((error) => {
  console.error('Failed to start mcp-control:', error);
  process.exit(1);
});
