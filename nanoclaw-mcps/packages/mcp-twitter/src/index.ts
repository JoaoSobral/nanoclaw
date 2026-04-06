/**
 * MCP Twitter - X (Twitter) integration with OpenRouter enrichment
 * Provides all X operations: post, like, reply, retweet, quote, follow, unfollow, feed
 */

import { createMcpServer } from '@nanoclaw/mcp-base';
import { tools } from './tools.js';

// Start the server
const defaultModel = process.env.DEFAULT_MODEL || 'meta-llama/llama-3.1-8b-instruct';

createMcpServer({
  name: 'mcp-twitter',
  defaultModel,
  tools
}).catch((error) => {
  console.error('Failed to start mcp-twitter:', error);
  process.exit(1);
});
