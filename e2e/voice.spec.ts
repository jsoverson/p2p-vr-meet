import { expect, test, type Page } from '@playwright/test';
import { createRoom, expectJoined, joinByCode, openClient } from './helpers';

type VoiceDebug = {
  muted: boolean;
  speaking: boolean;
  peers: Record<string, { name: string; gain: number | null; distance: number; indicator: string }>;
};
type App = {
  voice(): VoiceDebug | null;
  teleport(x: number, z: number): void;
};

const voice = (page: Page) =>
  page.evaluate(() => (window as unknown as { __app: App }).__app.voice());
const teleport = (page: Page, x: number, z: number) =>
  page.evaluate(
    ([px, pz]) => (window as unknown as { __app: App }).__app.teleport(px!, pz!),
    [x, z],
  );
const peer = async (page: Page, name: string) =>
  Object.values((await voice(page))?.peers ?? {}).find((p) => p.name === name);

test('proximity gain and speaking indicators follow distance', async ({ browser }) => {
  const alice = await openClient(browser, 'Alice');
  const bob = await openClient(browser, 'Bob');
  const code = await createRoom(alice);
  await expectJoined(alice);
  await joinByCode(bob, code);
  await expectJoined(bob);

  // Bob's fake mic plays a tone, so he registers as speaking.
  await expect.poll(async () => (await voice(bob))?.speaking, { timeout: 15_000 }).toBe(true);

  // Near: full volume, active indicator.
  await teleport(alice, 0, 0);
  await teleport(bob, 1, 0);
  await expect
    .poll(async () => (await peer(alice, 'Bob'))?.gain, { timeout: 15_000 })
    .toBeCloseTo(1, 1);
  await expect.poll(async () => (await peer(alice, 'Bob'))?.indicator).toBe('speaking');
  await expect(alice.getByTestId('out-of-range')).toBeHidden();

  // Halfway between 2 m and 10 m on the default linear curve.
  await teleport(bob, 6, 0);
  await expect.poll(async () => (await peer(alice, 'Bob'))?.gain).toBeCloseTo(0.5, 1);

  // Beyond the silence radius: silent, greyed indicator, listed in the HUD.
  await teleport(bob, 12, 0);
  await expect.poll(async () => (await peer(alice, 'Bob'))?.gain).toBeCloseTo(0, 2);
  await expect.poll(async () => (await peer(alice, 'Bob'))?.indicator).toBe('out-of-range');
  await expect(alice.getByTestId('out-of-range')).toHaveText('Talking out of range: Bob');

  // Muting stops Bob's speaking state; Alice's indicator and HUD clear.
  await bob.keyboard.press('KeyM');
  await expect(bob.getByTestId('mute')).toHaveAttribute('data-muted', 'true');
  await expect
    .poll(async () => (await peer(alice, 'Bob'))?.indicator, { timeout: 5_000 })
    .toBe('none');
  await expect(alice.getByTestId('out-of-range')).toBeHidden();
});
