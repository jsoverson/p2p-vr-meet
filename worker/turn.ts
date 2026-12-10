/**
 * ICE server list for clients. Slice 1 returns STUN only; minting short-lived TURN credentials
 * from a provider (configured via secrets) lands in slice 7.
 */
export type IceServersEnv = { STUN_URLS?: string };
export type IceServer = { urls: string[]; username?: string; credential?: string };

export const iceServers = (env: IceServersEnv): IceServer[] => {
  const urls = (env.STUN_URLS ?? '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  return urls.length ? [{ urls }] : [];
};

export const iceServersResponse = (env: IceServersEnv): Response =>
  Response.json({ iceServers: iceServers(env) }, { headers: { 'Cache-Control': 'no-store' } });
