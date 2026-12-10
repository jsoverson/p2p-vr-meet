import { expect, test, type Page } from '@playwright/test';
import { createRoom, expectJoined, joinByCode, openClient } from './helpers';

type Content = {
  shapes: Array<{ id: string; pos: number[]; createdBy: string }>;
  arrows: Array<{ id: string; from: string; to: string }>;
  lines: Array<{ id: string; points: number[] }>;
};
type App = {
  doc(): Content | null;
  rendered(): { shapes: string[]; arrows: string[]; lines: string[] } | null;
  tools(): { selection: { kind: string; id: string } | null } | null;
  teleport(x: number, z: number): void;
  setView(yaw: number, pitch: number): void;
  project(x: number, y: number, z: number): { x: number; y: number } | null;
};
const call = <R>(page: Page, fn: (app: App, arg: unknown) => R, arg?: unknown) =>
  page.evaluate(
    ({ src, arg }) =>
      new Function('app', 'arg', `return (${src})(app, arg)`)(
        (window as unknown as { __app: App }).__app,
        arg,
      ) as R,
    { src: fn.toString(), arg },
  );

const doc = (p: Page) => call(p, (a) => a.doc());
const rendered = (p: Page) => call(p, (a) => a.rendered());
const count = async (p: Page) => {
  const d = await doc(p);
  return d ? [d.shapes.length, d.arrows.length, d.lines.length] : null;
};

/** Stand at the origin facing +Z, looking down so the screen center hits the floor ~3 m ahead. */
const stage = async (p: Page) => {
  await call(p, (a) => {
    a.teleport(0, 0);
    a.setView(0, 0.5);
  });
  await p.waitForTimeout(200);
};

const click = (p: Page, x: number, y: number) => p.mouse.click(x, y);
const clickShape = async (p: Page, id: string) => {
  const s = (await doc(p))!.shapes.find((x) => x.id === id)!;
  const pt = (await call(p, (a, pos) => a.project(...(pos as [number, number, number])), s.pos))!;
  await click(p, pt.x, pt.y);
};
const tool = (p: Page, name: string) => p.getByTestId(`tool-${name}`).click();
const leave = (p: Page) => p.getByTestId('leave').click();
const rejoin = async (p: Page, code: string) => {
  await joinByCode(p, code);
  await expectJoined(p);
};

test('draw, sync, persist across leaving, and merge offline edits', async ({ browser }) => {
  const alice = await openClient(browser, 'Alice');
  const bob = await openClient(browser, 'Bob');
  const code = await createRoom(alice);
  await expectJoined(alice);
  await joinByCode(bob, code);
  await expectJoined(bob);
  await stage(alice);

  // Two shapes, an arrow between them, and a freehand line.
  await tool(alice, 'shape');
  await click(alice, 540, 420);
  await click(alice, 740, 420);
  await expect.poll(() => count(alice)).toEqual([2, 0, 0]);
  const [s1, s2] = (await doc(alice))!.shapes.map((s) => s.id);

  await tool(alice, 'arrow');
  await clickShape(alice, s1!);
  await clickShape(alice, s2!);
  await expect.poll(() => count(alice)).toEqual([2, 1, 0]);

  await tool(alice, 'line');
  await alice.mouse.move(500, 250);
  await alice.mouse.down();
  for (let i = 1; i <= 10; i++) await alice.mouse.move(500 + i * 20, 250 + (i % 2) * 15);
  await alice.mouse.up();
  await expect.poll(() => count(alice)).toEqual([2, 1, 1]);
  expect((await doc(alice))!.lines[0]!.points.length).toBeGreaterThan(9);

  // Bob receives and renders all of it.
  await expect.poll(() => count(bob)).toEqual([2, 1, 1]);
  await expect
    .poll(() => rendered(bob))
    .toEqual({
      shapes: [s1, s2].sort(),
      arrows: (await doc(alice))!.arrows.map((a) => a.id),
      lines: (await doc(alice))!.lines.map((l) => l.id),
    });

  // Both leave; Alice rejoins alone and still has everything (IndexedDB).
  await leave(alice);
  await leave(bob);
  await rejoin(alice, code);
  await expect.poll(() => count(alice)).toEqual([2, 1, 1]);
  await leave(alice);

  // Bob, alone, adds a shape. Alice, alone, deletes shape 1 (cascading the arrow).
  await rejoin(bob, code);
  await stage(bob);
  await tool(bob, 'shape');
  await click(bob, 640, 400);
  await expect.poll(() => count(bob)).toEqual([3, 1, 1]);
  await leave(bob);

  await rejoin(alice, code);
  await stage(alice);
  await clickShape(alice, s1!);
  await expect.poll(async () => (await call(alice, (a) => a.tools()))?.selection?.id).toBe(s1);
  await alice.keyboard.press('Delete');
  await expect.poll(() => count(alice)).toEqual([1, 0, 1]);

  // Bob rejoins: both converge on the union of edits.
  await rejoin(bob, code);
  await expect.poll(() => count(alice)).toEqual([2, 0, 1]);
  await expect.poll(() => count(bob)).toEqual([2, 0, 1]);
  expect(await doc(alice)).toEqual(await doc(bob));
});

test('soft lock: a shape held by one person cannot be grabbed by another', async ({ browser }) => {
  const alice = await openClient(browser, 'Alice');
  const bob = await openClient(browser, 'Bob');
  const code = await createRoom(alice);
  await expectJoined(alice);
  await joinByCode(bob, code);
  await expectJoined(bob);
  await stage(alice);
  await stage(bob);

  await tool(alice, 'shape');
  await click(alice, 640, 420);
  await expect.poll(() => count(bob)).toEqual([1, 0, 0]);
  const id = (await doc(alice))!.shapes[0]!.id;

  await tool(alice, 'select');
  await clickShape(alice, id);
  await expect.poll(async () => (await call(alice, (a) => a.tools()))?.selection?.id).toBe(id);

  // Bob tries to select the same shape; the lock refuses it.
  await bob.waitForTimeout(500);
  await clickShape(bob, id);
  await bob.waitForTimeout(300);
  expect((await call(bob, (a) => a.tools()))?.selection).toBeNull();

  // Alice releases; now Bob can take it.
  await alice.keyboard.press('Escape');
  await bob.waitForTimeout(500);
  await clickShape(bob, id);
  await expect.poll(async () => (await call(bob, (a) => a.tools()))?.selection?.id).toBe(id);
});

test('export then import restores content', async ({ browser }) => {
  const alice = await openClient(browser, 'Alice');
  const code = await createRoom(alice);
  await expectJoined(alice);
  await stage(alice);
  await tool(alice, 'shape');
  await click(alice, 600, 420);
  await click(alice, 700, 420);
  await expect.poll(() => count(alice)).toEqual([2, 0, 0]);
  const before = await doc(alice);

  const [download] = await Promise.all([
    alice.waitForEvent('download'),
    alice.getByTestId('export').click(),
  ]);
  expect(download.suggestedFilename()).toBe(`room-${code}.json`);
  const file = await download.path();

  await click(alice, 650, 480);
  await expect.poll(() => count(alice)).toEqual([3, 0, 0]);

  alice.once('dialog', (d) => void d.accept());
  await alice.locator('.toolbar input[type=file]').setInputFiles(file);
  await expect.poll(() => doc(alice)).toEqual(before);
});
