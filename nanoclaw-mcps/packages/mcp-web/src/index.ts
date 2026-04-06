/**
 * MCP Web — Unified web search and fetch with OpenRouter enrichment
 * Replaces default WebSearch and WebFetch with AI-powered analysis
 */

import { createMcpServer, ToolDefinition } from '@nanoclaw/mcp-base';
import { z } from 'zod';
import * as cheerio from 'cheerio';

const tools: ToolDefinition[] = [
  {
    name: 'web_search',
    description: 'Search the web and get both a direct answer and detailed analysis via OpenRouter',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
      limit: z.number().int().min(1).max(10).optional().describe('Number of results (default: 5)')
    }),
    handler: async (args, { openrouter, config }) => {
      const { query, limit = 5 } = args as { query: string; limit?: number };

      try {
        // Brave Search API — credentials injected by OneCLI gateway via HTTPS proxy
        const searchUrl = new URL('https://api.search.brave.com/res/v1/web/search');
        searchUrl.searchParams.set('q', query);
        searchUrl.searchParams.set('count', String(Math.min(limit, 10)));
        const response = await fetch(searchUrl.toString(), {
          headers: { 'Accept': 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) {
          throw new Error(`Brave Search API error ${response.status}: ${await response.text()}`);
        }
        type BraveResult = { title?: string; description?: string; url?: string };
        const searchData = await response.json() as { web?: { results?: BraveResult[] } };
        const results: BraveResult[] = searchData.web?.results ?? [];

        if (results.length === 0) {
          return {
            success: true,
            message: 'No results found',
            answer: 'No search results available for that query',
            analysis: { findings: [], summary: 'No results' },
            modelUsed: 'n/a'
          };
        }

        // Format results for enrichment
        const resultTexts = results
          .slice(0, limit)
          .map((r) => [r.title, r.description, r.url].filter(Boolean).join('\n'))
          .join('\n---\n');

        const model = config.getModel('mcp-web', 'meta-llama/llama-3.1-8b-instruct');

        // Get direct answer to the query
        const answerResult = await openrouter.complete(
          'You are a search result analyzer. Based on these web search results, provide a direct, concise answer to the user\'s question.',
          `Query: "${query}"\n\nSearch Results:\n${resultTexts}`,
          { model, jsonMode: false, maxInputChars: 8000 }
        );

        // Get detailed analysis
        const analysisResult = await openrouter.complete(
          'You are a research analyst. Analyze these search results in depth: identify key themes, source credibility, consensus vs divergent views, and gaps.',
          `Query: "${query}"\n\nSearch Results:\n${resultTexts}`,
          { model, jsonMode: true, maxInputChars: 8000 }
        );

        let analysis;
        try {
          analysis = JSON.parse(analysisResult.text);
        } catch {
          analysis = { summary: analysisResult.text };
        }

        const totalInputChars = answerResult.inputChars + analysisResult.inputChars;
        const totalOutputChars = answerResult.outputChars + analysisResult.outputChars;

        config.recordCall('mcp-web', totalInputChars, totalOutputChars);

        return {
          success: true,
          query,
          results: results.slice(0, limit),
          answer: answerResult.text,
          analysis,
          modelUsed: model,
          inputChars: totalInputChars,
          outputChars: totalOutputChars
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
    name: 'web_fetch',
    description: 'Fetch and analyze a webpage with direct answer and detailed analysis via OpenRouter',
    inputSchema: z.object({
      url: z.string().url().describe('URL to fetch'),
      selector: z.string().optional().describe('CSS selector to extract specific content')
    }),
    handler: async (args, { openrouter, config }) => {
      const { url, selector } = args as { url: string; selector?: string };

      try {
        // Fetch the page — goes through OneCLI proxy via native fetch
        const pageResponse = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NanoClaw/1.0)' },
          signal: AbortSignal.timeout(10000),
        });
        if (!pageResponse.ok) {
          throw new Error(`HTTP error ${pageResponse.status}`);
        }

        let content = await pageResponse.text();

        // Extract specific content if selector provided
        if (selector) {
          try {
            const $ = cheerio.load(content);
            const extracted = $(selector).text();
            if (extracted) {
              content = extracted;
            }
          } catch {
            // If selector fails, use full content
          }
        }

        // Truncate if too long
        if (content.length > 15000) {
          content = content.substring(0, 15000) + '\n[content truncated]';
        }

        if (!content) {
          return {
            success: false,
            message: 'Page content is empty or failed to extract',
            modelUsed: 'n/a'
          };
        }

        const model = config.getModel('mcp-web', 'meta-llama/llama-3.1-8b-instruct');

        // Get direct answer (what is this page about?)
        const answerResult = await openrouter.complete(
          'You are a content analyst. Summarize what this webpage is about in 1-2 sentences. What is its main purpose or key message?',
          `URL: ${url}\n\nContent:\n${content}`,
          { model, jsonMode: false, maxInputChars: 10000 }
        );

        // Get detailed analysis
        const analysisResult = await openrouter.complete(
          'You are a research analyst. Analyze this webpage in detail: extract key facts, identify intended audience, assess credibility, highlight important sections.',
          `URL: ${url}\n\nContent:\n${content}`,
          { model, jsonMode: true, maxInputChars: 10000 }
        );

        let analysis;
        try {
          analysis = JSON.parse(analysisResult.text);
        } catch {
          analysis = { summary: analysisResult.text };
        }

        const totalInputChars = answerResult.inputChars + analysisResult.inputChars;
        const totalOutputChars = answerResult.outputChars + analysisResult.outputChars;

        config.recordCall('mcp-web', totalInputChars, totalOutputChars);

        return {
          success: true,
          url,
          answer: answerResult.text,
          analysis,
          modelUsed: model,
          inputChars: totalInputChars,
          outputChars: totalOutputChars
        };
      } catch (error) {
        return {
          success: false,
          message: `Web fetch failed: ${error instanceof Error ? error.message : String(error)}`,
          modelUsed: 'n/a'
        };
      }
    }
  }
];

// Start the server
const defaultModel = process.env.DEFAULT_MODEL || 'meta-llama/llama-3.1-8b-instruct';

createMcpServer({
  name: 'mcp-web',
  defaultModel,
  tools
}).catch((error) => {
  console.error('Failed to start mcp-web:', error);
  process.exit(1);
});
