import { expect, test } from '@playwright/test';
import { createRoom, expectConnectedPeers, expectJoined, joinByCode, openClient } from './helpers';

test('three clients join by code and form a connected mesh', async ({ browser }) => {
  const [alice, bob, cara] = await Promise.all(
    ['Alice', 'Bob', 'Cara'].map((n) => openClient(browser, n)),
  );
  const code = await createRoom(alice!);
  await expect(alice!).toHaveURL(new RegExp(`#/room/${code}$`));
  await expectJoined(alice!);

  await joinByCode(bob!, code);
  await joinByCode(cara!, code);
  await Promise.all([bob, cara].map((p) => expectJoined(p!)));

  await expectConnectedPeers(alice!, ['Bob', 'Cara']);
  await expectConnectedPeers(bob!, ['Alice', 'Cara']);
  await expectConnectedPeers(cara!, ['Alice', 'Bob']);

  // Leaving removes the peer from everyone else's list.
  await cara!.getByTestId('leave').click();
  await expectConnectedPeers(alice!, ['Bob']);
  await expectConnectedPeers(bob!, ['Alice']);
});

test('the 9th client is rejected with Room full', async ({ browser }) => {
  const names = Array.from({ length: 9 }, (_, i) => `P${i + 1}`);
  const pages = await Promise.all(names.map((n) => openClient(browser, n)));
  const [host, ...rest] = pages;
  const code = await createRoom(host!);
  await expectJoined(host!);

  const members = rest.slice(0, 7);
  for (const p of members) await joinByCode(p, code);
  await Promise.all(members.map(expectJoined));

  const ninth = rest[7]!;
  await joinByCode(ninth, code);
  const status = ninth.getByTestId('room-status');
  await expect(status).toHaveAttribute('data-phase', 'rejected');
  await expect(status).toHaveText('Room full');
  await expect(ninth.getByTestId('peer-list').locator('li')).toHaveCount(0);

  // Members never see the rejected client.
  await expect(host!.getByTestId('peer-list').locator('li')).toHaveCount(7);
  await expect(host!.getByTestId('peer-list')).not.toContainText('P9');
});
