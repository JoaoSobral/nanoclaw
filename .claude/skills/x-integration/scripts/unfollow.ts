#!/usr/bin/env npx tsx
/**
 * X Integration - Unfollow User
 * Usage: echo '{"userUrl":"https://x.com/username"}' | npx tsx unfollow.ts
 */

import { getBrowserContext, runScript, config, ScriptResult } from '../lib/browser.js';

interface UnfollowInput {
  userUrl: string;
}

async function unfollowUser(input: UnfollowInput): Promise<ScriptResult> {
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

    // Find the unfollow button
    const unfollowButton = page.locator('[data-testid="unfollow"]').first();
    const isVisible = await unfollowButton.isVisible().catch(() => false);

    if (!isVisible) {
      // Check if we're already not following (follow button would be visible instead)
      const followButton = page.locator('[data-testid="follow"]').first();
      const alreadyNotFollowing = await followButton.isVisible().catch(() => false);
      if (alreadyNotFollowing) {
        return { success: true, message: 'Not following this user' };
      }
      return { success: false, message: 'Unfollow button not found. You may not be following this user.' };
    }

    // Click unfollow button
    await unfollowButton.click();
    await page.waitForTimeout(config.timeouts.afterClick);

    // A confirmation dialog may appear - look for confirm button
    const confirmButton = page.locator('[data-testid="confirmationSheetConfirm"]').first();
    const confirmVisible = await confirmButton.isVisible().catch(() => false);
    if (confirmVisible) {
      await confirmButton.click();
      await page.waitForTimeout(config.timeouts.afterClick);
    }

    // Verify unfollow was successful by checking if follow button reappears
    const followButton = page.locator('[data-testid="follow"]').first();
    const nowNotFollowing = await followButton.isVisible().catch(() => false);

    if (nowNotFollowing) {
      return { success: true, message: 'Unfollow successful' };
    }

    return { success: false, message: 'Unfollow action completed but could not verify success' };

  } catch (err) {
    return { success: false, message: `Unfollow failed: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    if (context) await context.close();
  }
}

runScript<UnfollowInput>(unfollowUser);
