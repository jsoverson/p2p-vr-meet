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

/** A bare signaling client: fills a seat without a browser or WebGL. */
const seat = (baseURL: string, code: string, i: number) =>
  new Promise<WebSocket>((resolve, reject) => {
    const url = new URL(`/ws/room/${code}`, baseURL);
    url.protocol = 'ws:';
    const ws = new WebSocket(url);
    ws.onopen = () =>
      ws.send(JSON.stringify({ type: 'hello', sessionId: `seat-${i}`, name: `S${i}` }));
    ws.onmessage = (e) => {
      const msg = JSON.parse(String(e.data)) as { type: string };
      if (msg.type === 'welcome') resolve(ws);
      else if (msg.type === 'error') reject(new Error(String(e.data)));
    };
    ws.onerror = () => reject(new Error('socket error'));
  });

test('the 9th client is rejected with Room full', async ({ browser, baseURL }) => {
  const host = await openClient(browser, 'Host');
  const code = await createRoom(host);
  await expectJoined(host);

  // Seven more seats fill the room to its cap of 8.
  const seats = [];
  for (let i = 0; i < 7; i++) seats.push(await seat(baseURL!, code, i));
  await expect(host.getByTestId('peer-list').locator('li')).toHaveCount(7);

  const ninth = await openClient(browser, 'Late');
  await joinByCode(ninth, code);
  const status = ninth.getByTestId('room-status');
  await expect(status).toHaveAttribute('data-phase', 'rejected', { timeout: 30_000 });
  await expect(status).toHaveText('Room full');
  await expect(ninth.getByTestId('peer-list').locator('li')).toHaveCount(0);

  // Members never see the rejected client; freeing a seat lets the next one in.
  await expect(host.getByTestId('peer-list')).not.toContainText('Late');
  seats.pop()!.close();
  await expect(host.getByTestId('peer-list').locator('li')).toHaveCount(6);
  const retry = await openClient(browser, 'Retry');
  await joinByCode(retry, code);
  await expectJoined(retry);
  seats.forEach((s) => s.close());
});
