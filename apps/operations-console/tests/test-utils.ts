import type { Page } from '@playwright/test';

export async function captureScreenshot(page: Page, name: string) {
  if (!process.env.CONSOLE_SCREENSHOTS) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `screenshots/${name}.png`,
    animations: 'disabled',
    fullPage: true,
  });
}

export async function getLocalStorageKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => Object.keys(window.localStorage));
}
