# Build plan

Vertical slices, in order. Each slice: code + tests, CI green, committed to `main`, and the
checkbox ticked here. Don't start a slice until the previous one's acceptance criteria pass.

## 1. Scaffold + signaling + join by code
- [ ] Vite + TS strict + Babylon; ESLint/Prettier; Vitest; Playwright; GitHub Actions CI.
- [ ] `worker/` Cloudflare Worker + Durable Object (per room), `wrangler dev` script; TURN credential endpoint (stub OK locally).
- [ ] Lobby UI: create room (generate code) / join by code; URL `/#/room/<CODE>`.
- [ ] WebRTC mesh with `sync` + `pose` data channels; capacity cap 8 (`ROOM_FULL`).
- **Accept**: Playwright opens 3 contexts in one room, all see each other in a peer list; 9th context rejected.

## 2. Scene, desktop movement, avatars
- [ ] Grid floor, skybox, bounds walls.
- [ ] Load avatar GLBs, normalize scale, Idle/Walk/Run state machine, name tags.
- [ ] Desktop controls: WASD, Shift, right-drag mouse-look, V camera toggle, bounds collision.
- [ ] Pose channel binary encode/decode @20 Hz + interpolation of remote avatars.
- [ ] Avatar picker + recolor (Skin/Shirt/Pants/Hair; Suit's `Black`), saved per device.
- **Accept**: two contexts see each other's avatar move; unit tests for pose codec.

## 3. Proximity voice
- [ ] Mic capture, audio tracks over mesh, Web Audio graph per peer (gain + HRTF panner).
- [ ] Falloff function (linear/inverse/exponential) — unit tested.
- [ ] Speaking detection, speaking icon, out-of-range greyed icon + HUD list.
- [ ] Mute toggle, push-to-talk.
- **Accept**: with fake media, E2E asserts gain≈1 near, 0 beyond silence radius, and indicator state flips.

## 4. Shapes, lines, arrows + persistence
- [ ] Y.Doc schema (`SPEC.md` §5), custom Yjs provider over `sync` channel, `y-indexeddb`.
- [ ] Desktop toolbar: shapes, line on depth plane (wheel), arrows A→B, select gizmo, color/thickness, delete.
- [ ] Arrows re-route when endpoints move; delete cascades arrows of a deleted shape.
- [ ] Soft lock via awareness (outline in holder color).
- [ ] Export / import JSON.
- **Accept**: E2E — A draws, B sees; both leave; A rejoins alone and sees content; B rejoins with offline edits and they merge.

## 5. VR / AR + arm IK
- [ ] WebXR enter VR / AR (passthrough) buttons; IWER injection in dev (`?xr=emulate`) and Playwright.
- [ ] Locomotion: teleport (left), smooth move/turn (right), comfort options.
- [ ] Controller tools: trigger line drawing, grip grab, two-hand scale, laser arrow, wrist menu.
- [ ] Two-bone arm IK (VR hands → controllers; desktop right arm → pointer target). Height calibration.
- **Accept**: IWER-driven E2E draws a line, grabs + moves a shape, teleports; IK unit tests reach targets within tolerance.

## 6. Admin + settings
- [ ] DO: creator admin token, acting admin, longest-present handoff, kick+ban, lock (resets when empty), password hash.
- [ ] Settings schema driving a two-tab panel (Personal / Room); Room tab read-only for non-admins.
- [ ] Ignore non-admin writes to `roomSettings`; admin-only clear/import.
- **Accept**: DO state-machine unit tests; E2E for password reject, lock reject, kick disconnect, admin handoff + return.

## 7. Polish & deploy
- [ ] Cloudflare Pages + Worker deploy docs/scripts; TURN provider configured via secrets.
- [ ] Quest performance pass (72 fps target); manual Quest checklist in `docs/QUEST_CHECKLIST.md`.
