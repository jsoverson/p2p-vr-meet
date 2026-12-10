import type { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';

export type EnvironmentOptions = { readonly roomSize: number; readonly showGrid: boolean };

const SKY_TOP = new Color3(0.53, 0.68, 0.86);
const SKY_HORIZON = new Color3(0.86, 0.9, 0.94);
const FLOOR = new Color3(0.36, 0.38, 0.42);
const GRID = new Color3(0.62, 0.65, 0.7);
const WALL = new Color3(0.6, 0.75, 0.95);
const WALL_HEIGHT = 2.5;
const WALL_THICKNESS = 0.05;
const GRID_SPACING = 1;
const GRID_TEXTURE = 256;
const GRID_LINE_PX = 4;

/** Unlit gradient sky dome via vertex colors: one draw call, no texture. */
const createSky = (scene: Scene, radius: number) => {
  const sky = CreateSphere(
    'sky',
    { diameter: radius * 2, segments: 16, sideOrientation: Mesh.BACKSIDE },
    scene,
  );
  const positions = sky.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const colors: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const t = Math.max(0, positions[i + 1]! / radius);
    const c = Color3.Lerp(SKY_HORIZON, SKY_TOP, t);
    colors.push(c.r, c.g, c.b, 1);
  }
  sky.setVerticesData(VertexBuffer.ColorKind, colors);
  const mat = new StandardMaterial('sky', scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  mat.backFaceCulling = false;
  sky.material = mat;
  sky.isPickable = false;
  sky.infiniteDistance = true;
  return sky;
};

const createWalls = (scene: Scene, size: number) => {
  const half = size / 2;
  const walls = [
    { w: size, d: WALL_THICKNESS, x: 0, z: half },
    { w: size, d: WALL_THICKNESS, x: 0, z: -half },
    { w: WALL_THICKNESS, d: size, x: half, z: 0 },
    { w: WALL_THICKNESS, d: size, x: -half, z: 0 },
  ].map(({ w, d, x, z }, i) => {
    const box = CreateBox(`wall${i}`, { width: w, depth: d, height: WALL_HEIGHT }, scene);
    box.position.set(x, WALL_HEIGHT / 2, z);
    return box;
  });
  const merged = Mesh.MergeMeshes(walls, true)!;
  merged.name = 'walls';
  const mat = new StandardMaterial('walls', scene);
  mat.diffuseColor = WALL;
  mat.alpha = 0.12;
  mat.specularColor = Color3.Black();
  merged.material = mat;
  merged.isPickable = false;
  return merged;
};

/** Floor, grid, sky and soft boundary walls (SPEC.md section 11). No shadows. */
export const createEnvironment = (scene: Scene, { roomSize, showGrid }: EnvironmentOptions) => {
  scene.clearColor = new Color4(SKY_HORIZON.r, SKY_HORIZON.g, SKY_HORIZON.b, 1);

  const floor = CreateGround('floor', { width: roomSize, height: roomSize }, scene);
  const floorMat = new StandardMaterial('floor', scene);
  floorMat.specularColor = Color3.Black();
  if (showGrid) {
    // One grid cell per texel tile, repeated across the floor: one draw call, mipmapped.
    const tex = new DynamicTexture(
      'grid',
      { width: GRID_TEXTURE, height: GRID_TEXTURE },
      scene,
      true,
    );
    const ctx = tex.getContext();
    ctx.fillStyle = FLOOR.toHexString();
    ctx.fillRect(0, 0, GRID_TEXTURE, GRID_TEXTURE);
    ctx.fillStyle = GRID.toHexString();
    ctx.fillRect(0, 0, GRID_TEXTURE, GRID_LINE_PX);
    ctx.fillRect(0, 0, GRID_LINE_PX, GRID_TEXTURE);
    tex.update(true);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = roomSize / GRID_SPACING;
    tex.vScale = roomSize / GRID_SPACING;
    tex.anisotropicFilteringLevel = 8;
    floorMat.diffuseTexture = tex;
  } else {
    floorMat.diffuseColor = FLOOR;
  }
  floor.material = floorMat;

  const sky = createSky(scene, Math.max(200, roomSize * 4));
  const walls = createWalls(scene, roomSize);

  for (const m of [floor, sky, walls]) m.freezeWorldMatrix();

  return {
    floor,
    dispose: () => [floor, sky, walls].forEach((m) => m.dispose(false, true)),
  };
};
