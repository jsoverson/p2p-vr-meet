import type { Scene } from '@babylonjs/core/scene';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import '@babylonjs/core/Animations/animatable';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { registerBuiltInLoaders } from '@babylonjs/loaders/dynamic';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import { avatarScale, hexToRgb, materialColors, type Profile } from '../core/avatarLook';
import type { Weights } from '../core/animBlend';
import type { Locomotion } from '../core/pose';
import type { Indicator } from '../core/voiceView';
import { EYE_TO_HEIGHT } from '../core/avatarLook';

registerBuiltInLoaders();

const CLIPS: Readonly<Record<Locomotion, string>> = { idle: 'Idle', walk: 'Walk', run: 'Run' };
const TAG_WIDTH = 0.9;
const TAG_HEIGHT = 0.22;
const TAG_GAP = 0.18;
const ICON_SIZE = 0.28;
const ICON_GAP = 0.22;
const PULSE_HZ = 1.5;
const PULSE_AMOUNT = 0.15;

/** One container per avatar model, shared by every instance of it. */
const containers = new Map<string, Promise<{ container: AssetContainer; height: number }>>();

const loadModel = (scene: Scene, avatar: string) => {
  const key = `${scene.uid}:${avatar}`;
  let p = containers.get(key);
  if (!p) {
    p = LoadAssetContainerAsync(`/avatars/${avatar}.glb`, scene, {
      // Clips are started per instance below; do not autoplay the first one (Death).
      pluginOptions: { gltf: { animationStartMode: 0 } },
    }).then((container) => {
      // Measure the bind pose once; the README notes the raw mesh is ~3.13 units tall.
      let min = Infinity;
      let max = -Infinity;
      for (const m of container.meshes) {
        m.computeWorldMatrix(true);
        const b = m.getBoundingInfo().boundingBox;
        min = Math.min(min, b.minimumWorld.y);
        max = Math.max(max, b.maximumWorld.y);
      }
      return { container, height: Number.isFinite(max - min) ? max - min : 0 };
    });
    containers.set(key, p);
    scene.onDisposeObservable.addOnce(() => containers.delete(key));
  }
  return p;
};

const setMaterialColor = (mat: Material, hex: string) => {
  const [r, g, b] = hexToRgb(hex);
  if (mat instanceof PBRMaterial) mat.albedoColor = new Color3(r, g, b);
  else if (mat instanceof StandardMaterial) mat.diffuseColor = new Color3(r, g, b);
};

const createNameTag = (scene: Scene, name: string, parent: TransformNode, height: number) => {
  const tex = new DynamicTexture('nametag', { width: 512, height: 128 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(8, 16, 496, 96);
  tex.drawText(name, null, 84, 'bold 56px system-ui, sans-serif', '#ffffff', null, true, true);

  const mat = new StandardMaterial('nametag', scene);
  mat.diffuseTexture = tex;
  mat.emissiveColor = Color3.White();
  mat.disableLighting = true;
  mat.useAlphaFromDiffuseTexture = true;
  mat.backFaceCulling = false;

  const plane = CreatePlane('nametag', { width: TAG_WIDTH, height: TAG_HEIGHT }, scene);
  plane.material = mat;
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  plane.isPickable = false;
  plane.parent = parent;
  plane.position.y = height + TAG_GAP;
  return plane;
};

/** Speaker glyph; `active` adds sound waves, otherwise it is grey with a slash (out of range). */
const drawSpeaker = (ctx: CanvasRenderingContext2D, active: boolean) => {
  const color = active ? '#4ade80' : '#9ca3af';
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(30, 50);
  ctx.lineTo(46, 50);
  ctx.lineTo(66, 32);
  ctx.lineTo(66, 96);
  ctx.lineTo(46, 78);
  ctx.lineTo(30, 78);
  ctx.closePath();
  ctx.fill();
  if (active) {
    for (const r of [18, 32]) {
      ctx.beginPath();
      ctx.arc(70, 64, r, -Math.PI / 4, Math.PI / 4);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(26, 26);
    ctx.lineTo(102, 102);
    ctx.stroke();
  }
};

/** Two shared icon materials per scene: speaking and out-of-range. */
const iconMaterials = new Map<string, Record<'speaking' | 'out-of-range', StandardMaterial>>();
const getIconMaterials = (scene: Scene) => {
  let mats = iconMaterials.get(scene.uid);
  if (!mats) {
    const make = (active: boolean) => {
      const tex = new DynamicTexture('speaker', { width: 128, height: 128 }, scene, true);
      tex.hasAlpha = true;
      drawSpeaker(tex.getContext() as unknown as CanvasRenderingContext2D, active);
      tex.update(true);
      const mat = new StandardMaterial(active ? 'speaking' : 'out-of-range', scene);
      mat.diffuseTexture = tex;
      mat.emissiveColor = Color3.White();
      mat.disableLighting = true;
      mat.useAlphaFromDiffuseTexture = true;
      mat.backFaceCulling = false;
      return mat;
    };
    mats = { speaking: make(true), 'out-of-range': make(false) };
    iconMaterials.set(scene.uid, mats);
    scene.onDisposeObservable.addOnce(() => iconMaterials.delete(scene.uid));
  }
  return mats;
};

export type Avatar = {
  readonly root: TransformNode;
  readonly profile: Profile;
  setWeights(w: Weights): void;
  setVisible(visible: boolean): void;
  /** Speaking icon state; `timeSeconds` drives the pulse. */
  setIndicator(state: Indicator, timeSeconds: number): void;
  dispose(): void;
};

/**
 * Instantiates an avatar: a parent node you move and rotate, the scaled model under it, and a
 * billboard name tag. Materials are cloned per instance so each avatar has its own colors.
 */
export const createAvatar = async (
  scene: Scene,
  profile: Profile,
  name: string,
  eyeHeight: number,
): Promise<Avatar> => {
  const { container, height } = await loadModel(scene, profile.avatar);
  const root = new TransformNode(`avatar:${name}`, scene);
  const inst = container.instantiateModelsToScene((n) => `${root.uniqueId}:${n}`, true);

  const model = new TransformNode('model', scene);
  model.parent = root;
  model.scaling.setAll(avatarScale(height, eyeHeight));
  for (const n of inst.rootNodes) n.parent = model;

  const colors = materialColors(profile);
  const meshes = model.getChildMeshes(false);
  for (const m of meshes) {
    m.isPickable = false;
    const mat = m.material;
    const base = mat?.name.slice(mat.name.indexOf(':') + 1);
    if (mat && base && colors[base]) setMaterialColor(mat, colors[base]);
  }

  const clips = new Map<Locomotion, AnimationGroup>();
  for (const g of inst.animationGroups) {
    g.stop();
    // Instantiated names carry our `<id>:` prefix.
    const clipName = g.name.slice(g.name.indexOf(':') + 1);
    const entry = Object.entries(CLIPS).find(([, clip]) => clip === clipName);
    if (entry) clips.set(entry[0] as Locomotion, g);
  }
  for (const [loco, g] of clips) {
    g.start(true);
    g.weight = loco === 'idle' ? 1 : 0;
  }

  const tag = createNameTag(scene, name, root, eyeHeight / EYE_TO_HEIGHT);
  const icons = getIconMaterials(scene);
  const icon = CreatePlane('speaker', { size: ICON_SIZE }, scene);
  icon.billboardMode = Mesh.BILLBOARDMODE_ALL;
  icon.isPickable = false;
  icon.parent = root;
  icon.position.y = tag.position.y + ICON_GAP;
  icon.setEnabled(false);
  let indicator: Indicator = 'none';

  return {
    root,
    profile,
    setWeights: (w) => {
      for (const [loco, g] of clips) g.weight = w[loco];
    },
    setIndicator: (state, t) => {
      if (state !== indicator) {
        indicator = state;
        icon.setEnabled(state !== 'none');
        if (state !== 'none') icon.material = icons[state];
      }
      if (state === 'speaking')
        icon.scaling.setAll(1 + PULSE_AMOUNT * Math.sin(t * PULSE_HZ * Math.PI * 2));
      else if (state === 'out-of-range') icon.scaling.setAll(1);
    },
    setVisible: (visible) => {
      root.setEnabled(visible);
    },
    dispose: () => {
      inst.animationGroups.forEach((g) => g.dispose());
      inst.skeletons.forEach((s) => s.dispose());
      tag.material?.dispose(true, true);
      root.dispose(false, true);
    },
  };
};
