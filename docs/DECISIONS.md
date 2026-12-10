# Decision log

Decided in the 2026-12-10 design interview. Change only with Jarrod's agreement; append new entries.

1. **Browser + WebXR, not native.** No install; room code becomes a URL. Quest Browser is the VR target.
2. **Small signaling server (Cloudflare Worker + Durable Object) + TURN** rather than serverless public relays
   (Trystero) or an SFU. Reliable on school/corporate networks; media and data stay P2P.
3. **Mesh capped at 8.** Mesh audio scales poorly past ~8, especially on Quest; an SFU would contradict P2P.
4. **Yjs CRDT + IndexedDB per device**, merging on rejoin. No server-side room storage; empty room if nobody
   with state is present (accepted). JSON export/import as manual backup.
5. **Code + optional password; first-person admin.** Creator holds an admin token; otherwise first-in is acting admin,
   handing off to longest-present. Enforcement in the Durable Object so kick/lock/password are real gates.
   Password persists; lock resets when room empties.
6. **Everyone edits everything**; clear/import are admin-only.
7. **Avatars**: 8 Quaternius Ultimate pack characters, material-name recoloring + name tag.
8. **Two-bone arm IK in v1** (Jarrod chose this over animation-only bodies), with VR height calibration.
9. **Desktop**: first-person + V toggle third-person; right-drag mouse-look so left click is free for tools.
10. **VR**: teleport left stick, smooth move/turn right stick, comfort settings; trigger draw, grip grab, wrist menu.
11. **Soft locks** on held shapes via Yjs awareness.
12. **Proximity voice** with HRTF; defaults 2 m full / 10 m silent; out-of-range speaking indicator + HUD list.
13. **Every knob configurable** via a schema-driven settings panel split Personal / Room (admin).
14. **Quest passthrough AR only** (no phone AR) for v1.
15. **Headset-free testability**: IWER + Playwright multi-context + fake media; Quest only for feel.
16. **Universal Animation Library skipped for v1** — different 65-bone rig, would need retargeting.
17. **Commit to `main`** for now (no PR flow).
