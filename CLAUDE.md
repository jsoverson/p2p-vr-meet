# CLAUDE.md

Peer-to-peer VR/desktop meeting rooms with proximity voice and 3D flowchart drawing.
Owner: Jarrod. Repo is greenfield — the only existing content is the spec package and avatar assets.

## Read first
1. `SPEC.md` — what to build (source of truth).
2. `docs/PLAN.md` — slice order with acceptance criteria. Work the next unchecked slice; tick boxes as you finish.
3. `docs/DECISIONS.md` — settled decisions. Don't re-litigate; if something must change, ask Jarrod and append an entry.

## Working rules
- Commit directly to `main`, small commits per meaningful step. Keep CI green.
- Every slice ships with its tests. Everything must be testable **without a headset**
  (Vitest, Playwright multi-context, IWER XR emulation, fake media). Jarrod tests on a Quest only for feel.
- Put pure logic (falloff, IK, pose codec, arrow routing, settings schema, DO state machine) in framework-free
  modules so it's unit-testable without Babylon or the network.
- Every user-tunable value goes through the settings schema (`SPEC.md` §10) — no hidden magic numbers.
- Admin/lock/kick/password are enforced in the Durable Object, never only in the client.
- Use Yjs with a **custom provider** over our own data channel. Don't add y-webrtc.
- Quest performance matters: target 72 fps; avoid per-frame allocations, real-time shadows, and excess draw calls.
- Assets: avatars in `public/avatars/` (see its README). Don't commit the full Quaternius pack.

## Layout (target)
```
src/            client (Babylon scene, net, audio, tools, ui, settings)
src/core/       pure, framework-free logic + unit tests
worker/         Cloudflare Worker + Durable Object (signaling, admin enforcement, TURN creds)
e2e/            Playwright specs (multi-context, IWER)
public/avatars/ pre-converted GLBs
tools/          scripts (gltf_to_glb.py)
docs/           plan, decisions, checklists
```

## Commands (to be created in slice 1)
`npm run dev` (Vite + wrangler dev), `npm test` (Vitest), `npm run e2e` (Playwright), `npm run typecheck`, `npm run lint`.
