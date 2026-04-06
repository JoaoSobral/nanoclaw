#!/usr/bin/env npx tsx
/**
 * X Integration - Read Feed
 * Usage: echo '{"limit":10}' | npx tsx feed.ts
 */

import { getBrowserContext, runScript, config, ScriptResult } from '../lib/browser.js';

interface FeedInput {
  limit?: number;
}

interface Tweet {
  author: string;
  handle: string;
  content: string;
  url: string;
  timestamp?: string;
}

async function readFeed(input: FeedInput): Promise<ScriptResult> {
  const limit = Math.min(input.limit || 10, 20); // Cap at 20 tweets

  let context = null;
  try {
    context = await getBrowserContext();
    const page = context.pages()[0] || await context.newPage();

    // Navigate to home feed
    await page.goto('https://x.com/home', { timeout: config.timeouts.navigation, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(config.timeouts.pageLoad);

    // Verify we're logged in and on the feed
    const feedExists = await page.locator('[data-testid="primaryColumn"]').isVisible().catch(() => false);
    if (!feedExists) {
      return { success: false, message: 'Could not load feed. Ensure you are logged in.' };
    }

    const tweets: Tweet[] = [];

    // Scroll and collect tweets
    let scrollCount = 0;
    const maxScrolls = Math.ceil(limit / 3) + 2; // Estimate ~3 tweets per scroll

    while (tweets.length < limit && scrollCount < maxScrolls) {
      // Get all tweet articles currently visible
      const tweetElements = await page.locator('article[data-testid="tweet"]').all();

      for (const element of tweetElements) {
        if (tweets.length >= limit) break;

        try {
          // Extract author info
          const authorLink = element.locator('a[role="link"]').first();
          const authorText = await authorLink.textContent().catch(() => '');

          // Get handle from the link
          const href = await authorLink.getAttribute('href').catch(() => '');
          const handle = href?.split('/')[1] || '';

          // Extract tweet content - look for the main text content
          const textDiv = element.locator('[data-testid="tweetText"]').first();
          const content = await textDiv.textContent().catch(() => '');

          // Get tweet URL
          const tweetLink = element.locator('a[href*="/status/"]').first();
          const url = await tweetLink.getAttribute('href').catch(() => '');

          if (content && handle) {
            tweets.push({
              author: authorText || handle,
              handle: `@${handle}`,
              content: content.trim(),
              url: `https://x.com${url}`,
              timestamp: new Date().toISOString()
            });
          }
        } catch (err) {
          // Skip if we can't parse this tweet
          continue;
        }
      }

      // Stop if we have enough tweets
      if (tweets.length >= limit) break;

      // Scroll down to load more tweets
      await page.evaluate(() => {
        window.scrollBy(0, 300);
      });
      await page.waitForTimeout(1000); // Wait for tweets to load
      scrollCount++;
    }

    if (tweets.length === 0) {
      return { success: false, message: 'No tweets found in feed' };
    }

    // Format the feed for display
    const feedText = tweets
      .slice(0, limit)
      .map((tweet, idx) => `${idx + 1}. ${tweet.author} (${tweet.handle})\n${tweet.content}\n📎 ${tweet.url}`)
      .join('\n\n');

    return {
      success: true,
      message: `Loaded ${tweets.length} tweets from your feed:`,
      data: { tweets: tweets.slice(0, limit), formatted: feedText }
    };

  } catch (err) {
    return { success: false, message: `Feed read failed: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    if (context) await context.close();
  }
}

runScript<FeedInput>(readFeed);
