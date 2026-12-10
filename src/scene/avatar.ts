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
import { EYE_TO_HEIGHT } from '../core/avatarLook';

registerBuiltInLoaders();

const CLIPS: Readonly<Record<Locomotion, string>> = { idle: 'Idle', walk: 'Walk', run: 'Run' };
const TAG_WIDTH = 0.9;
const TAG_HEIGHT = 0.22;
const TAG_GAP = 0.18;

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

export type Avatar = {
  readonly root: TransformNode;
  readonly profile: Profile;
  setWeights(w: Weights): void;
  setVisible(visible: boolean): void;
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

  return {
    root,
    profile,
    setWeights: (w) => {
      for (const [loco, g] of clips) g.weight = w[loco];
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
