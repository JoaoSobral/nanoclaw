/**
 * X (Twitter) MCP tools
 * Includes all tweet operations (post, like, reply, retweet, quote, follow, unfollow)
 * Plus feed reading with OpenRouter enrichment
 */

import { ToolDefinition, OpenRouterClient } from '@nanoclaw/mcp-base';
import { z } from 'zod';
import { runBrowserScript } from './browser-script-runner.js';

export const tools: ToolDefinition[] = [
  {
    name: 'x_feed',
    description: 'Read your X (Twitter) feed with OpenRouter-powered enrichment',
    inputSchema: z.object({
      limit: z.number().int().min(1).max(20).optional().describe('Number of tweets to fetch (default: 10)')
    }),
    handler: async (args, { openrouter, config }) => {
      const { limit = 10 } = args as { limit?: number };

      // Get raw feed via browser script
      const feedResult = await runBrowserScript('feed', { limit });
      if (!feedResult.success) {
        return {
          success: false,
          message: feedResult.message,
          modelUsed: 'n/a'
        };
      }

      const tweets = feedResult.data && typeof feedResult.data === 'object' && 'tweets' in feedResult.data
        ? (feedResult.data as { tweets?: Array<{ content: string }> }).tweets || []
        : [];

      if (tweets.length === 0) {
        return {
          success: true,
          message: 'No tweets found',
          modelUsed: 'n/a'
        };
      }

      // Enrich with OpenRouter
      const tweetTexts = tweets
        .slice(0, limit)
        .map((t: { content?: string }) => t.content || '')
        .filter(Boolean)
        .join('\n---\n');

      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      try {
        const enrichment = await openrouter.complete(
          'You are a social media analyst. Summarize the following tweets, extract key topics, sentiment, and highlight the most engaging posts.',
          tweetTexts,
          { model, jsonMode: true, maxInputChars: 8000 }
        );

        let analysis;
        try {
          analysis = JSON.parse(enrichment.text);
        } catch {
          analysis = { summary: enrichment.text };
        }

        config.recordCall('mcp-twitter', enrichment.inputChars, enrichment.outputChars);

        return {
          success: true,
          tweets: tweets.slice(0, limit),
          analysis,
          modelUsed: model,
          inputChars: enrichment.inputChars,
          outputChars: enrichment.outputChars
        };
      } catch (error) {
        return {
          success: false,
          message: `OpenRouter enrichment failed: ${error instanceof Error ? error.message : String(error)}`,
          tweets: tweets.slice(0, limit),
          modelUsed: model
        };
      }
    }
  },

  {
    name: 'x_post',
    description: 'Post a tweet to X (Twitter)',
    inputSchema: z.object({
      content: z.string().max(280).describe('Tweet content (max 280 characters)')
    }),
    handler: async (args, { config }) => {
      const { content } = args as { content: string };

      if (content.length > 280) {
        return {
          success: false,
          message: `Tweet exceeds 280 characters (current: ${content.length})`,
          modelUsed: 'n/a'
        };
      }

      const result = await runBrowserScript('post', { content });
      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      return {
        ...result,
        modelUsed: model
      };
    }
  },

  {
    name: 'x_like',
    description: 'Like a tweet on X (Twitter)',
    inputSchema: z.object({
      tweetUrl: z.string().describe('Tweet URL or ID')
    }),
    handler: async (args, { config }) => {
      const { tweetUrl } = args as { tweetUrl: string };
      const result = await runBrowserScript('like', { tweetUrl });
      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      return {
        ...result,
        modelUsed: model
      };
    }
  },

  {
    name: 'x_reply',
    description: 'Reply to a tweet on X (Twitter)',
    inputSchema: z.object({
      tweetUrl: z.string().describe('Tweet URL or ID'),
      content: z.string().max(280).describe('Reply content (max 280 characters)')
    }),
    handler: async (args, { config }) => {
      const { tweetUrl, content } = args as { tweetUrl: string; content: string };
      const result = await runBrowserScript('reply', { tweetUrl, content });
      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      return {
        ...result,
        modelUsed: model
      };
    }
  },

  {
    name: 'x_retweet',
    description: 'Retweet a tweet on X (Twitter)',
    inputSchema: z.object({
      tweetUrl: z.string().describe('Tweet URL or ID')
    }),
    handler: async (args, { config }) => {
      const { tweetUrl } = args as { tweetUrl: string };
      const result = await runBrowserScript('retweet', { tweetUrl });
      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      return {
        ...result,
        modelUsed: model
      };
    }
  },

  {
    name: 'x_quote',
    description: 'Quote tweet on X (Twitter)',
    inputSchema: z.object({
      tweetUrl: z.string().describe('Tweet URL or ID'),
      comment: z.string().max(280).describe('Your comment (max 280 characters)')
    }),
    handler: async (args, { config }) => {
      const { tweetUrl, comment } = args as { tweetUrl: string; comment: string };
      const result = await runBrowserScript('quote', { tweetUrl, comment });
      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      return {
        ...result,
        modelUsed: model
      };
    }
  },

  {
    name: 'x_follow',
    description: 'Follow a user on X (Twitter)',
    inputSchema: z.object({
      userUrl: z.string().describe('User URL or username')
    }),
    handler: async (args, { config }) => {
      const { userUrl } = args as { userUrl: string };
      const result = await runBrowserScript('follow', { userUrl });
      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      return {
        ...result,
        modelUsed: model
      };
    }
  },

  {
    name: 'x_unfollow',
    description: 'Unfollow a user on X (Twitter)',
    inputSchema: z.object({
      userUrl: z.string().describe('User URL or username')
    }),
    handler: async (args, { config }) => {
      const { userUrl } = args as { userUrl: string };
      const result = await runBrowserScript('unfollow', { userUrl });
      const model = config.getModel('mcp-twitter', 'meta-llama/llama-3.1-8b-instruct');

      return {
        ...result,
        modelUsed: model
      };
    }
  }
];
