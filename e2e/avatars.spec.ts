import { expect, test, type Page } from '@playwright/test';
import { createRoom, expectJoined, joinByCode, openClient } from './helpers';

type Debug = {
  local: { pos: number[]; yaw: number; camera: string };
  remotes: Array<{ name: string; loaded: boolean; avatar: string | null; pos: number[] | null }>;
};

const world = (page: Page) =>
  page.evaluate(() => (window as unknown as { __app: { world(): Debug | null } }).__app.world());

const remote = async (page: Page, name: string) =>
  (await world(page))?.remotes.find((r) => r.name === name);

const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);

test('avatars appear with chosen model and follow remote movement', async ({ browser }) => {
  const alice = await openClient(browser, 'Alice');
  const bob = await openClient(browser, 'Bob');
  await bob.getByTestId('avatar').selectOption('Suit_Female');

  const code = await createRoom(alice);
  await expectJoined(alice);
  await joinByCode(bob, code);
  await expectJoined(bob);

  // Each side loads the other's chosen avatar.
  await expect
    .poll(async () => (await remote(alice, 'Bob'))?.avatar, { timeout: 20_000 })
    .toBe('Suit_Female');
  await expect
    .poll(async () => (await remote(bob, 'Alice'))?.avatar, { timeout: 20_000 })
    .toBe('Casual_Male');

  // Bob sees Alice where Alice is.
  const start = (await world(alice))!.local.pos;
  await expect
    .poll(async () => dist((await remote(bob, 'Alice'))!.pos!, start), { timeout: 10_000 })
    .toBeLessThan(0.05);

  // Alice walks forward; Bob's copy of her moves and settles where she stopped.
  await alice.locator('canvas').click();
  await alice.keyboard.down('KeyW');
  await alice.waitForTimeout(1000);
  await alice.keyboard.up('KeyW');
  const end = (await world(alice))!.local.pos;
  expect(dist(start, end)).toBeGreaterThan(1);
  await expect
    .poll(async () => dist((await remote(bob, 'Alice'))!.pos!, end), { timeout: 10_000 })
    .toBeLessThan(0.05);

  // V toggles third person.
  await alice.keyboard.press('KeyV');
  expect((await world(alice))!.local.camera).toBe('third');
});

test('avatar choice and name persist on the device', async ({ browser }) => {
  const page = await openClient(browser, 'Cara');
  await page.getByTestId('avatar').selectOption('Casual3_Female');
  await page.getByTestId('create-room').click();
  await expectJoined(page);
  await page.getByTestId('leave').click();
  await page.reload();
  await expect(page.getByTestId('name')).toHaveValue('Cara');
  await expect(page.getByTestId('avatar')).toHaveValue('Casual3_Female');
});
