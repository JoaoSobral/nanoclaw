#!/usr/bin/env npx tsx
/**
 * X Integration - Follow User
 * Usage: echo '{"userUrl":"https://x.com/username"}' | npx tsx follow.ts
 */

import { getBrowserContext, runScript, config, ScriptResult } from '../lib/browser.js';

interface FollowInput {
  userUrl: string;
}

async function followUser(input: FollowInput): Promise<ScriptResult> {
  const { userUrl } = input;

  if (!userUrl) {
    return { success: false, message: 'Please provide a user URL or username' };
  }

  let context = null;
  try {
    context = await getBrowserContext();
    const page = context.pages()[0] || await context.newPage();

    // Build profile URL
    let url = userUrl;
    if (!userUrl.startsWith('http')) {
      // If just a username, convert to profile URL
      const username = userUrl.replace(/^@/, '');
      url = `https://x.com/${username}`;
    }

    // Navigate to profile
    await page.goto(url, { timeout: config.timeouts.navigation, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(config.timeouts.pageLoad);

    // Verify profile loaded
    const profileExists = await page.locator('[data-testid="profile"]').isVisible().catch(() => false);
    if (!profileExists) {
      return { success: false, message: 'Profile not found. It may have been deleted or the URL is invalid.' };
    }

    // Find the follow button
    const followButton = page.locator('[data-testid="follow"]').first();
    const isVisible = await followButton.isVisible().catch(() => false);

    if (!isVisible) {
      // Check if already following (unfollow button would be visible instead)
      const unfollowButton = page.locator('[data-testid="unfollow"]').first();
      const alreadyFollowing = await unfollowButton.isVisible().catch(() => false);
      if (alreadyFollowing) {
        return { success: true, message: 'Already following this user' };
      }
      return { success: false, message: 'Follow button not found. You may already be following this user.' };
    }

    // Click follow button
    await followButton.click();
    await page.waitForTimeout(config.timeouts.afterClick);

    // Verify follow was successful by checking if unfollow button appears
    const unfollowButton = page.locator('[data-testid="unfollow"]').first();
    const nowFollowing = await unfollowButton.isVisible().catch(() => false);

    if (nowFollowing) {
      return { success: true, message: 'Follow successful' };
    }

    return { success: false, message: 'Follow action completed but could not verify success' };

  } catch (err) {
    return { success: false, message: `Follow failed: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    if (context) await context.close();
  }
}

runScript<FollowInput>(followUser);
