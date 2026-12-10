import { expect, type Browser, type Page } from '@playwright/test';

/** Opens a fresh browser context (separate storage, like a separate device) at the lobby. */
export const openClient = async (browser: Browser, name: string): Promise<Page> => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('name').fill(name);
  return page;
};

export const createRoom = async (page: Page): Promise<string> => {
  await page.getByTestId('create-room').click();
  const code = await page.getByTestId('room-code').textContent();
  if (!code) throw new Error('no room code');
  return code;
};

export const joinByCode = async (page: Page, code: string): Promise<void> => {
  await page.getByTestId('join-code').fill(code.toLowerCase());
  await page.getByTestId('join-room').click();
};

export const expectJoined = (page: Page) =>
  expect(page.getByTestId('room-status')).toHaveAttribute('data-phase', 'joined', {
    timeout: 30_000,
  });

/** Asserts the peer list shows exactly `names`, each with an open data channel. */
export const expectConnectedPeers = async (page: Page, names: readonly string[]) => {
  const items = page.getByTestId('peer-list').locator('li');
  await expect(items).toHaveText([...names].sort(), { useInnerText: true, timeout: 20_000 });
  await expect(page.locator('[data-testid=peer-list] li[data-state=connected]')).toHaveCount(
    names.length,
    { timeout: 20_000 },
  );
};
