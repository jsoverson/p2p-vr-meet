# Avatars

From **Ultimate Animated Character Pack (Nov 2019)** by Quaternius — CC0 1.0 (public domain).
https://quaternius.com/packs/ultimatedanimatedcharacter.html

Converted from the pack's `glTF/` folder (embedded buffers) to `.glb` with `tools/gltf_to_glb.py`. Contents are unchanged.

| File | Materials (recolor by name) |
|---|---|
| Casual_Male / Casual_Female, Casual2_*, Casual3_* | Skin, Shirt, Pants, Belt, Face, Hair |
| Suit_Male / Suit_Female | Skin, Black (jacket+pants), Belt, Shirt, Details, Face, Hair |

- No textures; colors are material base colors.
- Shared 23-bone rig: Bone, Body, Hips, Abdomen, Torso, Neck, Head, Shoulder/UpperArm/LowerArm/Fist.(L|R),
  UpperLeg/LowerLeg/Foot.(L|R), PoleTarget.(L|R).
- Animations (17): Death, Defeat, Idle, Jump, PickUp, Punch, RecieveHit (sic), Roll, Run, Run_Carry,
  Shoot_OneHanded, SitDown, StandUp, SwordSlash, Victory, Walk, Walk_Carry. `Suit_Male` lacks `Punch`.
- Raw mesh is ~3.13 units tall (bind pose) — normalize at load.

To add a character: copy its `.gltf` from the pack and run
`python3 tools/gltf_to_glb.py path/X.gltf public/avatars/X.glb`, then add it to the roster list in code.
