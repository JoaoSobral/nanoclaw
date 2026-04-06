/**
 * MCP Bravo Search - Web search with LLM context using Brave Search API
 * Provides web_search and web_search_with_llm tools
 */

import { createMcpServer, ToolDefinition } from '@nanoclaw/mcp-base';
import { z } from 'zod';

type BraveResult = { title?: string; description?: string; url?: string };
type BraveResponse = { web?: { results?: BraveResult[] } };

async function braveSearch(query: string, count: number, extraParams?: Record<string, string>): Promise<BraveResult[]> {
  const searchUrl = new URL('https://api.search.brave.com/res/v1/web/search');
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('count', String(Math.min(count, 20)));
  searchUrl.searchParams.set('offset', '0');
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      searchUrl.searchParams.set(k, v);
    }
  }
  // API key is injected by OneCLI gateway via HTTPS_PROXY (NODE_USE_ENV_PROXY=1)
  const response = await fetch(searchUrl.toString(), {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`Brave Search API error ${response.status}: ${await response.text()}`);
  }
  const data = await response.json() as BraveResponse;
  return data.web?.results ?? [];
}

const tools: ToolDefinition[] = [
  {
    name: 'web_search',
    description: 'Search the web using Brave Search API and analyze results with OpenRouter',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      count: z.number().int().min(1).max(20).optional().describe('Number of results (default: 10)')
    }),
    handler: async (args, { openrouter, config }) => {
      const { query, count = 10 } = args as { query: string; count?: number };

      try {
        const results = await braveSearch(query, count);

        if (results.length === 0) {
          return {
            success: true,
            message: 'No results found',
            results: [],
            modelUsed: 'n/a'
          };
        }

        // Format results for enrichment
        const resultTexts = results
          .slice(0, count)
          .map((r) => [r.title, r.description, r.url].filter(Boolean).join('\n'))
          .join('\n---\n');

        const model = config.getModel('mcp-bravo', 'meta-llama/llama-3.1-8b-instruct');

        // Enrich with OpenRouter: synthesize key findings
        const enrichment = await openrouter.complete(
          'You are a search results analyst. Synthesize the following web search results: identify key themes, relevant sources, and actionable insights.',
          resultTexts,
          { model, jsonMode: true, maxInputChars: 8000 }
        );

        let analysis;
        try {
          analysis = JSON.parse(enrichment.text);
        } catch {
          analysis = { summary: enrichment.text };
        }

        config.recordCall('mcp-bravo', enrichment.inputChars, enrichment.outputChars);

        return {
          success: true,
          query,
          results: results.slice(0, count),
          analysis,
          modelUsed: model,
          inputChars: enrichment.inputChars,
          outputChars: enrichment.outputChars
        };
      } catch (error) {
        return {
          success: false,
          message: `Web search failed: ${error instanceof Error ? error.message : String(error)}`,
          modelUsed: 'n/a'
        };
      }
    }
  },

  {
    name: 'web_search_with_llm',
    description: 'Search the web with LLM-optimized context using Brave Search API',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      count: z.number().int().min(1).max(20).optional().describe('Number of results (default: 10)')
    }),
    handler: async (args, { openrouter, config }) => {
      const { query, count = 10 } = args as { query: string; count?: number };

      try {
        const results = await braveSearch(query, count, { text_format: 'markdown' });

        if (results.length === 0) {
          return {
            success: true,
            message: 'No results found',
            results: [],
            modelUsed: 'n/a'
          };
        }

        // Format results for LLM
        const resultTexts = results
          .slice(0, count)
          .map((r) => [r.title, r.description, r.url].filter(Boolean).join('\n'))
          .join('\n---\n');

        const model = config.getModel('mcp-bravo', 'meta-llama/llama-3.1-8b-instruct');

        // Process with OpenRouter for deeper analysis
        const enrichment = await openrouter.complete(
          'You are a research assistant. Analyze these web search results in detail: extract key facts, identify consensus vs. divergent views, highlight credibility signals, and prepare a comprehensive summary for follow-up research.',
          resultTexts,
          { model, jsonMode: true, maxInputChars: 8000 }
        );

        let analysis;
        try {
          analysis = JSON.parse(enrichment.text);
        } catch {
          analysis = { summary: enrichment.text };
        }

        config.recordCall('mcp-bravo', enrichment.inputChars, enrichment.outputChars);

        return {
          success: true,
          query,
          results: results.slice(0, count),
          analysis,
          modelUsed: model,
          inputChars: enrichment.inputChars,
          outputChars: enrichment.outputChars
        };
      } catch (error) {
        return {
          success: false,
          message: `LLM-context search failed: ${error instanceof Error ? error.message : String(error)}`,
          modelUsed: 'n/a'
        };
      }
    }
  }
];

// Start the server
const defaultModel = process.env.DEFAULT_MODEL || 'meta-llama/llama-3.1-8b-instruct';

createMcpServer({
  name: 'mcp-bravo',
  defaultModel,
  tools
}).catch((error) => {
  console.error('Failed to start mcp-bravo:', error);
  process.exit(1);
});
