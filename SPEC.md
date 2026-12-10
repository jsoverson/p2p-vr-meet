# p2p-vr-meet — Product & Technical Spec

Status: **agreed** (design interview with Jarrod, 2026-12-10). This is the source of truth.
Rationale for each choice lives in `docs/DECISIONS.md`; build order in `docs/PLAN.md`.

## 1. Summary

A browser-based, peer-to-peer meeting space. People join a room by **code**, appear as
low-poly animated avatars, talk with **proximity voice**, and collaboratively build
**3D flowcharts / whiteboard drawings** (primitives, arrows, freehand 3D lines).
Works on desktop (WASD + mouse) and in VR/AR on Meta Quest via WebXR. Room content
persists **locally on each participant's device** and merges when people rejoin.

## 2. Platform & stack

| Concern | Choice |
|---|---|
| Runtime | Browser only. WebXR `immersive-vr` + `immersive-ar` (Quest passthrough). Desktop Chrome/Edge/Firefox. |
| Primary headset | Meta Quest 2/3/Pro (Quest Browser). No phone AR in v1. |
| Language / build | TypeScript (strict), Vite |
| 3D engine | Babylon.js (`@babylonjs/core`, `@babylonjs/loaders`, `@babylonjs/gui`) |
| Shared state | Yjs document per room, persisted with `y-indexeddb` |
| Transport | WebRTC full mesh (audio tracks + data channels) |
| Signaling | Cloudflare Worker + **one Durable Object per room** (WebSocket) |
| NAT traversal | Public STUN + TURN (Cloudflare Calls TURN or Metered.ca free tier; creds issued by the Worker) |
| Hosting | Cloudflare Pages (HTTPS required for WebXR + mic) |
| Repo | `github.com/jsoverson/p2p-vr-meet`, commit directly to `main` for now |
| Tests | Vitest (unit), Playwright (multi-context E2E), IWER for XR emulation, GitHub Actions CI |

## 3. Rooms, joining & access control

- **Room code**: ≥6 chars, random, unambiguous alphabet (no 0/O/1/I/L). URL form `/#/room/<CODE>`.
  "Create room" generates a code; "Join" takes a code.
- **Capacity**: hard cap **8** (admin may set lower). 9th joiner sees "Room full".
- **Password (optional)**: set by admin. Worker stores a salted hash (PBKDF2/SHA-256 via WebCrypto)
  in the Durable Object. Joiners must supply it; Worker rejects before introducing peers.
  **Persists** across sessions until admin changes/removes it.
- **Admin**:
  - Room creator receives an **admin token** (random secret) stored in their device's localStorage
    and registered (hashed) with the Durable Object. Holder of the token is admin whenever present.
  - If the creator is absent, the **first person into an empty room** becomes acting admin.
  - When the acting admin leaves, admin passes to the **longest-present** participant.
  - When the creator rejoins, admin returns to them.
- **Admin powers**: kick, lock/unlock, set/remove password, edit Room settings, "Clear room", "Import JSON".
- **Enforcement is server-side at the signaling layer** (not honor-system):
  - **Lock**: DO refuses new joins. Lock **resets when the room empties**.
  - **Kick**: DO closes the kicked socket and bans that session id for the rest of the room session;
    it broadcasts `peer-kicked` and every client immediately closes its RTCPeerConnection to that peer
    and ignores its data.
  - Admin identity is decided by the DO and broadcast; clients trust only DO-signed role messages.
- Everyone may create/move/delete any content (whiteboard semantics).

## 4. Networking

- **Signaling protocol** (JSON over WebSocket to `/<room>`): `hello{name, sessionId, passwordHash?, adminToken?}`,
  `welcome{peers, role, roomConfig}`, `peer-joined`, `peer-left`, `offer/answer/ice{to,from,...}`,
  `role-changed`, `kick{target}`, `lock{bool}`, `set-password`, `error{code}`
  (`ROOM_FULL`, `LOCKED`, `BAD_PASSWORD`, `BANNED`).
- **Mesh**: one RTCPeerConnection per remote peer. Deterministic offerer (lower sessionId offers) or perfect negotiation.
- **Channels per peer**:
  - Audio track (Opus, mic with echo cancellation / noise suppression / AGC).
  - `sync` data channel — reliable, ordered: Yjs updates + Yjs awareness (custom provider; **do not use y-webrtc**,
    it ships its own signaling).
  - `pose` data channel — unreliable, unordered (`maxRetransmits: 0`): avatar pose at ~20 Hz,
    compact binary (head pos/rot, hand pos/rot ×2, root pos/yaw, locomotion state, speaking level).
- **TURN credentials**: short-lived, minted by the Worker.

## 5. Persistence

- One `Y.Doc` per room code, persisted to IndexedDB via `y-indexeddb` (key = room code).
- On connect, peers exchange state vectors and merge (CRDT) — **everyone's edits union**, deletions propagate.
- If nobody with saved state is present, a newcomer sees an empty room (accepted).
- **Export** room → JSON file (anyone). **Import** JSON → room (admin-only; replaces content after confirm).
- Room settings (Section 9) live in the Y.Doc too (admin-writable only — enforce in UI and by
  ignoring non-admin writes to `roomSettings` on receipt, with admin identity from the DO).

### Y.Doc schema (initial)

```
roomSettings: Y.Map   // see Section 9
shapes: Y.Map<id, Y.Map>   // {type: 'cube'|'sphere'|'pyramid'|'cylinder'|'cone', pos[3], rot[4], scale[3], color, createdBy}
arrows: Y.Map<id, Y.Map>   // {from: shapeId, to: shapeId, color, thickness}
lines:  Y.Map<id, Y.Map>   // {points: Y.Array<number> (flat xyz), color, thickness, createdBy}
meta:   Y.Map               // {schemaVersion}
```
Awareness (ephemeral, not persisted): `{name, avatar, colors, heldShapeId?, selection?, tool}`.

## 6. Avatars

- Source: Quaternius **Ultimate Animated Character Pack** (CC0). Pre-converted GLBs committed in
  `public/avatars/` (see `public/avatars/README.md`). Roster (8): `Casual`, `Casual2`, `Casual3`, `Suit` × Male/Female.
- Rig: shared 23-bone skeleton (`Hips, Abdomen, Torso, Neck, Head, Shoulder/UpperArm/LowerArm/Fist .L/.R,
  UpperLeg/LowerLeg/Foot .L/.R, PoleTarget.L/.R`). 16–17 baked clips incl. `Idle`, `Walk`, `Run`, `Victory`.
- **Customization**: choose character + recolor material slots by name: `Skin`, `Shirt`, `Pants`, `Hair`
  (only those present; Suit uses `Black` for jacket/pants — expose as "Suit"). Plus **display name** tag above head.
  Saved per device.
- **Body animation**: locomotion state → `Idle` / `Walk` / `Run` blend. Body yaw follows head yaw with lag/deadzone.
- **Arm IK (v1)**: two-bone IK (`UpperArm → LowerArm → Fist`) with `PoleTarget` as pole.
  - VR: hands target controller grip poses.
  - Desktop: right arm IK-points toward the pointer target while a tool is active; otherwise animated.
- **Height calibration (VR)**: one-time "stand straight" step; avatar uniformly scaled so head matches HMD height.
  Stored per device. Desktop uses a default eye height (1.65 m).
- Normalize model scale at load (raw mesh is ~3.1 units tall).

## 7. Navigation

- **Desktop**: first-person default, **V** toggles third-person over-shoulder. WASD move, Shift run,
  **mouse-look while holding right mouse button** (left click reserved for tools). Collide with room bounds.
- **VR**: left stick = teleport (arc), right stick = smooth move/turn; comfort options: snap vs smooth turn, snap angle,
  move speed, vignette. Physical room-scale movement supported.
- **AR**: passthrough toggle (`immersive-ar`) on Quest; same interactions; hide skybox/floor visuals optionally.

## 8. Drawing & flowchart tools

Shapes: **cube, sphere, pyramid, cylinder, cone**. Freehand **3D lines**. **Arrows** connecting two shapes,
attached to both and auto-rerouted when either moves. Palette: 8 colors + custom; 3 thickness presets.

**Desktop**
- Toolbar: Select, Shape (with type), Line, Arrow, Color, Thickness, Delete.
- Shape tool: click places shape at pointer hit (floor/surface) or at the draw-plane depth.
- Line tool: freehand on a camera-facing plane at adjustable depth (mouse wheel changes depth; plane preview shown).
- Arrow tool: click shape A, then shape B.
- Select: gizmo for move/rotate/scale; Delete key removes.

**VR**
- Trigger draws a freehand line at the controller tip.
- **Wrist menu** (non-dominant hand) for tool/shape/color/thickness.
- Grip grabs shapes (move/rotate); **two-hand grip scales**.
- Arrow: laser-point shape A then shape B.

**Concurrency**: soft lock via awareness — a held/selected-for-transform shape shows the holder's colored
outline and cannot be grabbed by others until released. Stale locks expire when the holder disconnects.

**Later (not v1)**: undo/redo, text labels, snapping.

## 9. Proximity voice

- Web Audio per remote peer: `MediaStreamSource → GainNode → PannerNode (HRTF) → destination`
  (note Chrome quirk: remote WebRTC streams must also be attached to a muted `<audio>` element to flow).
- Gain from distance: 1.0 within **full-volume radius** (default 2 m), falls to 0 at **silence radius**
  (default 10 m); curve selectable (linear / inverse / exponential). Pure function, unit-tested.
- **Speaking detection**: AnalyserNode RMS over threshold with hold time; level sent in pose packets.
- **Indicators**:
  - Pulsing speaking icon above any speaking avatar.
  - If speaker is beyond silence radius: icon is **greyed with a muted-ear glyph**.
  - HUD list "Talking out of range: Sam, Alex" (toggleable).
- Mic mute toggle (M key / wrist menu), optional push-to-talk.

## 10. Settings panel (every knob configurable)

Single panel, two tabs. Room tab is read-only for non-admins.

**Room (admin, synced via Y.Doc; password/lock/capacity via DO)**: full-volume radius, silence radius, falloff curve,
max participants (≤8), password set/remove, lock, room bounds size, grid on/off, clear room, import JSON.

**Personal (device-local, localStorage)**: avatar + colors, display name, height calibration, mic/speaker device,
input gain, voice activation threshold vs push-to-talk (+ key), VR comfort (snap/smooth, snap angle, move speed,
vignette), mouse sensitivity, invert-Y, camera mode, default draw color/thickness, out-of-range HUD on/off,
per-person volume & mute.

Implement settings as a typed schema (key, type, default, min/max, scope) that drives both the UI and validation —
adding a knob should be a one-line change.

## 11. Environment

Simple grid floor, soft skybox, soft boundary walls (default ~30×30 m, configurable). Prioritize Quest frame rate
(target 72 fps): low draw calls, thin instances for repeated geometry, no real-time shadows by default.

## 12. Testing (headset-free by design)

- **Vitest**: falloff function, arrow routing math, IK solver, settings schema, Y.Doc schema ops/merge,
  pose packet encode/decode, Durable Object admin/lock/kick/password state machine.
- **IWER** (Meta Immersive Web Emulation Runtime) injected in dev (`?xr=emulate`) and in Playwright:
  scripted headset/controller poses to test teleport, grab, two-hand scale, wrist menu, line drawing, IK targets.
- **Playwright multi-context**: local `wrangler dev` signaling; ≥2 contexts (desktop + emulated VR) cover join by code,
  password, room full, lock, kick, admin handoff, shape/arrow/line sync, persistence after all leave and rejoin.
- **Fake media** (`--use-fake-device-for-media-stream`): assert per-peer gain values vs distance and the
  out-of-range indicator state.
- Expose a test hook (`window.__app` in dev/test builds only) for reading scene/audio state in E2E.
- CI: GitHub Actions runs typecheck, lint, unit, E2E.
- Real Quest used only for feel: comfort, performance, passthrough.

## 13. Out of scope for v1

Phone AR, SFU/media server, >8 participants, server-side room storage, accounts, undo/redo, text labels,
Universal Animation Library retargeting (e.g. talking idle), extra avatars beyond the 8.
