import type { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { gridLines } from '../core/environment';

export type EnvironmentOptions = { readonly roomSize: number; readonly showGrid: boolean };

const SKY_TOP = new Color3(0.53, 0.68, 0.86);
const SKY_HORIZON = new Color3(0.86, 0.9, 0.94);
const FLOOR = new Color3(0.36, 0.38, 0.42);
const GRID = new Color4(0.75, 0.78, 0.82, 1);
const WALL = new Color3(0.6, 0.75, 0.95);
const WALL_HEIGHT = 2.5;
const WALL_THICKNESS = 0.05;
const GRID_SPACING = 1;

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
  floorMat.diffuseColor = FLOOR;
  floorMat.specularColor = Color3.Black();
  floor.material = floorMat;

  const grid = CreateLineSystem(
    'grid',
    {
      lines: gridLines(roomSize, GRID_SPACING).map(([a, b]) => [
        new Vector3(a[0], 0.005, a[2]),
        new Vector3(b[0], 0.005, b[2]),
      ]),
    },
    scene,
  );
  grid.color = new Color3(GRID.r, GRID.g, GRID.b);
  grid.isPickable = false;
  grid.isVisible = showGrid;

  const sky = createSky(scene, Math.max(200, roomSize * 4));
  const walls = createWalls(scene, roomSize);

  for (const m of [floor, grid, sky, walls]) m.freezeWorldMatrix();

  return {
    floor,
    dispose: () => [floor, grid, sky, walls].forEach((m) => m.dispose(false, true)),
  };
};
