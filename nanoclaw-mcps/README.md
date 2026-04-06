# NanoClaw MCPs — Multi-MCP with OpenRouter & Model Swapping

Standalone stdio MCP servers for NanoClaw with:
- **X (Twitter)** — all operations + OpenRouter-powered feed enrichment
- **Brave Search** — web search + LLM-optimized results with OpenRouter enrichment
- **Web** — unified web search & fetch (replaces default tools) with both direct answers & analysis via OpenRouter
- **Model Control** — runtime model swapping, cost tracking, statistics

## Architecture

Each MCP runs as a stdio server (child process in the container). No API tokens are stored in code or `.env` — **all credentials are managed by OneCLI gateway**, which intercepts HTTPS requests and injects credentials transparently.

```
Container Agent
  ├── mcp-twitter (stdio)     → OpenRouter (credentials via OneCLI)
  ├── mcp-bravo (stdio)       → Brave Search + OpenRouter (credentials via OneCLI)
  └── mcp-control (stdio)     → Model configuration
```

## Setup

### 1. Install dependencies

```bash
pnpm install
pnpm build
```

### 2. Configure API credentials in OneCLI (not .env)

```bash
# OpenRouter API key (for Twitter feed and Brave Search enrichment)
onecli secret set openrouter_api_key sk-...

# Brave Search API key (for web search)
onecli secret set brave_search_api_key <your-brave-search-key>
```

Get credentials:
- **OpenRouter:** https://openrouter.ai/keys
- **Brave Search:** https://api-dashboard.search.brave.com/access-keys

Verify:
```bash
onecli secret list
```

### 3. Add MCPs to container

**Option A: Mount nanoclaw-mcps into container (recommended)**

In `src/container-runner.ts`, add to `buildVolumeMounts()`:

```typescript
// Mount nanoclaw-mcps for MCP servers
if (isMain) {
  mounts.push({
    hostPath: path.join(projectRoot, 'nanoclaw-mcps', 'dist'),
    containerPath: '/workspace/mcps',
    readonly: true,
  });
}
```

Then in `container/agent-runner/src/index.ts`, add to `mcpServers`:

```typescript
// X (Twitter) integration
'mcp-twitter': {
  command: 'node',
  args: ['/workspace/mcps/mcp-twitter/index.js'],
  env: {
    MODEL_CONFIG_PATH: process.env.MODEL_CONFIG_PATH,
    DEFAULT_MODEL: process.env.DEFAULT_MODEL,
  },
},
// Brave Search integration
'mcp-bravo': {
  command: 'node',
  args: ['/workspace/mcps/mcp-bravo/index.js'],
  env: {
    MODEL_CONFIG_PATH: process.env.MODEL_CONFIG_PATH,
    DEFAULT_MODEL: process.env.DEFAULT_MODEL,
  },
},
// Web search & fetch (replaces default WebSearch/WebFetch)
'mcp-web': {
  command: 'node',
  args: ['/workspace/mcps/mcp-web/index.js'],
  env: {
    MODEL_CONFIG_PATH: process.env.MODEL_CONFIG_PATH,
    DEFAULT_MODEL: process.env.DEFAULT_MODEL,
  },
},
// Model control
'mcp-control': {
  command: 'node',
  args: ['/workspace/mcps/mcp-control/index.js'],
  env: {
    MODEL_CONFIG_PATH: process.env.MODEL_CONFIG_PATH,
    DEFAULT_MODEL: process.env.DEFAULT_MODEL,
  },
},
```

And add to `allowedTools` array:
```typescript
'mcp__mcp-twitter__*',
'mcp__mcp-bravo__*',
'mcp__mcp-control__*',
```

**Option B: Publish to npm (if you want to reuse across projects)**

```bash
pnpm publish
```

Then install in container Dockerfile.

### 4. Rebuild NanoClaw

```bash
npm run build
./container/build.sh
systemctl --user restart nanoclaw
```

## Packages

### `mcp-base` — Shared foundation
- `OpenRouterClient` — fetch-based API client (no hardcoded keys)
- `ModelConfigStore` — runtime model config from `config/models.json`
- `createMcpServer` — stdio MCP server factory

### `mcp-twitter` — X (Twitter)
**Tools:**
- `x_post` — post a tweet (uses existing browser script)
- `x_like` — like a tweet
- `x_reply` — reply to a tweet
- `x_retweet` — retweet
- `x_quote` — quote tweet
- `x_follow` — follow a user
- `x_unfollow` — unfollow a user
- `x_feed` — read + analyze your feed (browser fetch + OpenRouter enrichment)

All write tools reuse existing Playwright browser automation from `.claude/skills/x-integration/scripts/`.

### `mcp-bravo` — Brave Search
**Tools:**
- `web_search` — search the web + analyze results with OpenRouter
- `web_search_with_llm` — search with LLM-optimized context and deep analysis

### `mcp-web` — Web Search & Fetch (replaces default tools)
**Replaces:** Default `WebSearch` and `WebFetch` from agent SDK
**Tools:**
- `web_search` — search the web, returns both direct answer + detailed analysis
- `web_fetch` — fetch and analyze a webpage, returns both summary + in-depth analysis
**Key difference:** Both tools return two layers of OpenRouter enrichment:
  1. **Answer** — Direct response to "what is this about?"
  2. **Analysis** — Detailed findings, credibility assessment, key facts

### `mcp-control` — Model Management
**Tools:**
- `list_mcps` — see all MCPs, models, stats, estimated costs
- `set_model` — swap models at runtime (no restart)
- `reset_stats` — zero out usage counters

## How Credentials Work

### OpenRouter (API key)
1. You set it via `onecli secret set openrouter_api_key <key>`
2. Container makes a request to `https://openrouter.ai/api/v1/chat/completions`
3. OneCLI gateway intercepts the HTTPS request
4. OneCLI injects the Authorization header automatically
5. Request continues to OpenRouter with credentials

**Your code never sees or stores the key** — it's transparent.

### Brave Search (X-Subscription-Token header)
1. You set it via `onecli secret set brave_search_api_key <key>`
2. Container makes a request to `https://api.search.brave.com/...`
3. OneCLI gateway intercepts the request
4. OneCLI injects the `X-Subscription-Token` header
5. Request continues with credentials

## Usage Examples

```
@Assistant list mcps
  → shows all MCP services, current models, costs

@Assistant read my x feed (15 tweets)
  → fetch 15 tweets, analyze with current model

@Assistant follow @username
  → uses browser automation (existing script)

@Assistant search for "best rust libraries"
  → search the web, analyze results with OpenRouter

@Assistant search with llm context for "kubernetes best practices"
  → deep web search with LLM-optimized context

@Assistant switch x to gpt-4o-mini
  → calls set_model tool, updates config/models.json
  → takes effect on next x_feed call (no restart)
```

## Configuration

### config/models.json

Runtime model configuration. Each MCP can use a different model:

```json
{
  "mcp-twitter": {
    "model": "meta-llama/llama-3.1-8b-instruct",
    "callCount": 42,
    "totalInputChars": 12345,
    "totalOutputChars": 3456,
    "lastUpdated": "2025-04-05T12:34:56Z"
  },
  ...
}
```

**No caching** — read fresh on every call so model swaps take effect immediately.

### Environment Variables

| Variable | Purpose | Example |
|----------|---------|---------|
| `MODEL_CONFIG_PATH` | Path to models.json | `./nanoclaw-mcps/config/models.json` |
| `DEFAULT_MODEL` | Fallback model | `meta-llama/llama-3.1-8b-instruct` |
| `NANOCLAW_ROOT` | Path to nanoclaw repo (for browser scripts) | `../` |

## Security Model

- **No plaintext secrets** — API keys never stored in `.env`, code, or logs
- **OneCLI gateway** — intercepts HTTPS and injects credentials at request time
- **Per-service credentials** — X and LinkedIn can have separate API keys if needed
- **Audit trail** — OneCLI logs all credential usage

## Troubleshooting

### "OpenRouter completion failed"
Check that `onecli secret set openrouter_api_key <key>` was run and OneCLI is running.

### "Web search failed" or "LLM-context search failed"
Check that:
1. Brave Search API key is set: `onecli secret set brave_search_api_key <key>`
2. Your Brave Search plan is active and has quota remaining
3. Brave Search API endpoint is accessible (check status: https://api-dashboard.search.brave.com)

### Model swap not taking effect
Models are read fresh per call. If you swapped the model but still see old one:
1. Verify `set_model` succeeded (check response)
2. Make a new feed call (confirm `modelUsed` changed)

### Port conflicts
Each MCP listens on stdio (no explicit port). If you see "Cannot spawn", check:
- Node.js is installed in container
- Built files exist at `/workspace/mcps/*/index.js`

## Development

Build in watch mode:
```bash
pnpm dev
```

Test a single tool:
```bash
cd packages/mcp-twitter
npm start < test-input.json
```

Add a new tool:
1. Create `packages/mcp-{service}/src/tools/{name}.ts`
2. Export from `tools.ts`
3. Rebuild: `pnpm build`
