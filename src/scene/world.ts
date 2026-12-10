import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { createEnvironment } from './environment';
import { createAvatar, type Avatar } from './avatar';
import { IDLE_WEIGHTS, blendToward, type Weights } from '../core/animBlend';
import { thirdPersonEye } from '../core/environment';
import {
  INTERP_DELAY_MS,
  createSample,
  pushSnapshot,
  sampleInto,
  type SnapshotBuffer,
} from '../core/interpolate';
import { clampToRoom, intentFromKeys, look, step, type Body } from '../core/movement';
import type { Profile } from '../core/avatarLook';
import type { Locomotion, Pose } from '../core/pose';
import type { Settings } from '../core/settings';
import type { Indicator } from '../core/voiceView';

/** Holds an avatar that may be (re)loading; a newer load wins. */
type AvatarSlot = {
  avatar: Avatar | null;
  profile: Profile | null;
  generation: number;
  weights: Weights;
};

type Remote = AvatarSlot & {
  readonly name: string;
  indicator: Indicator;
  snapshots: SnapshotBuffer;
  readonly sample: ReturnType<typeof createSample>;
};

export type WorldDebug = {
  readonly local: {
    readonly pos: readonly number[];
    readonly yaw: number;
    readonly camera: string;
  };
  readonly remotes: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly loaded: boolean;
    readonly avatar: string | null;
    readonly pos: readonly number[] | null;
    readonly indicator: Indicator;
  }>;
};

export type World = {
  readonly scene: Scene;
  readonly camera: UniversalCamera;
  readonly canvas: HTMLCanvasElement;
  addRemote(id: string, name: string): void;
  removeRemote(id: string): void;
  setRemoteProfile(id: string, profile: Profile): void;
  pushRemotePose(id: string, pose: Pose): void;
  /** Current local pose; `seq` is supplied by the sender. */
  localPose(seq: number): Pose;
  /** Runs after movement and interpolation each frame. Returns an unsubscribe function. */
  onFrame(cb: (dt: number) => void): () => void;
  /** Local head position (meters, Babylon coordinates) and view yaw: the audio listener. */
  listener(): { readonly pos: readonly [number, number, number]; readonly yaw: number };
  /** Visits each remote with an interpolated head position and speaking level. No allocation. */
  forEachRemote(
    cb: (id: string, name: string, head: readonly [number, number, number], level: number) => void,
  ): void;
  setIndicator(id: string, state: Indicator): void;
  /** 0..1, sent in pose packets. */
  setLocalSpeaking(level: number): void;
  /** CSS-pixel position of a world point on the canvas. */
  project(x: number, y: number, z: number): { x: number; y: number };
  /** Sets view yaw and pitch (radians); for tests. */
  setView(yaw: number, pitch: number): void;
  /** Moves the local body; used by tests and later by teleport locomotion. */
  teleport(x: number, z: number): void;
  debug(): WorldDebug;
  dispose(): void;
};

export type WorldOptions = {
  readonly canvas: HTMLCanvasElement;
  readonly settings: Settings;
  readonly profile: Profile;
  readonly name: string;
};

const MAX_FRAME_SECONDS = 0.1;
const SPAWN_RADIUS = 2;

const isTyping = (e: KeyboardEvent) =>
  e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

export const createWorld = ({ canvas, settings, profile, name }: WorldOptions): World => {
  const engine = new Engine(canvas, true, { stencil: false, antialias: true });
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;

  const env = createEnvironment(scene, {
    roomSize: settings.roomSize,
    showGrid: settings.showGrid,
  });
  new HemisphericLight('ambient', new Vector3(0, 1, 0), scene).intensity = 0.8;
  new DirectionalLight('sun', new Vector3(-0.4, -1, 0.3), scene).intensity = 0.6;

  const camera = new UniversalCamera('camera', Vector3.Zero(), scene);
  camera.minZ = 0.05;
  // Tight far plane for depth precision; the sky dome is drawn at infinite distance.
  camera.maxZ = 1000;
  camera.inputs.clear();
  const cameraRot = new Quaternion();
  camera.rotationQuaternion = cameraRot;

  // Spawn on a ring around the center so people do not overlap.
  const spawnAngle = Math.random() * Math.PI * 2;
  let body: Body = {
    pos: [Math.sin(spawnAngle) * SPAWN_RADIUS, 0, Math.cos(spawnAngle) * SPAWN_RADIUS],
    yaw: spawnAngle + Math.PI,
    pitch: 0,
  };
  let locomotion: Locomotion = 'idle';
  let cameraMode = settings.cameraMode;
  let localSpeaking = 0;
  const frameListeners = new Set<(dt: number) => void>();
  const listenerPos: [number, number, number] = [0, 0, 0];
  const listenerView = { pos: listenerPos as readonly [number, number, number], yaw: 0 };

  const loadInto = (
    slot: AvatarSlot,
    p: Profile,
    label: string,
    onLoaded?: (a: Avatar) => void,
  ) => {
    const gen = ++slot.generation;
    slot.profile = p;
    void createAvatar(scene, p, label, settings.eyeHeight).then((a) => {
      if (gen !== slot.generation || scene.isDisposed) return a.dispose();
      slot.avatar?.dispose();
      slot.avatar = a;
      a.setWeights(slot.weights);
      onLoaded?.(a);
    });
  };

  const local: AvatarSlot = { avatar: null, profile: null, generation: 0, weights: IDLE_WEIGHTS };
  loadInto(local, profile, name, (a) => a.setVisible(cameraMode === 'third'));

  const remotes = new Map<string, Remote>();

  // Input
  const keys = new Set<string>();
  let dragging = false;
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e)) return;
    if (e.code === 'KeyV' && !e.repeat) {
      cameraMode = cameraMode === 'first' ? 'third' : 'first';
      local.avatar?.setVisible(cameraMode === 'third');
    }
    keys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const onBlur = () => keys.clear();
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 2) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (e.button !== 2) return;
    dragging = false;
    canvas.releasePointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (dragging)
      body = look(body, e.movementX, e.movementY, settings.mouseSensitivity, settings.invertY);
  };
  const onContextMenu = (e: Event) => e.preventDefault();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('contextmenu', onContextMenu);

  const moveParams = {
    walkSpeed: settings.walkSpeed,
    runSpeed: settings.runSpeed,
    roomSize: settings.roomSize,
  };
  const headRot = new Quaternion();
  const eye = new Vector3();

  const blend = (slot: AvatarSlot, target: Locomotion, dt: number) => {
    if (slot.weights[target] === 1) return;
    slot.weights = blendToward(slot.weights, target, dt);
    slot.avatar?.setWeights(slot.weights);
  };

  const placeAvatar = (a: Avatar, x: number, y: number, z: number, yaw: number) => {
    a.root.position.set(x, y, z);
    a.root.rotation.y = yaw;
  };

  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(MAX_FRAME_SECONDS, engine.getDeltaTime() / 1000);

    const moved = step(body, intentFromKeys(keys), dt, moveParams);
    body = moved.body;
    locomotion = moved.locomotion;

    Quaternion.RotationYawPitchRollToRef(body.yaw, body.pitch, 0, headRot);
    cameraRot.copyFrom(headRot);
    if (cameraMode === 'first') {
      camera.position.set(body.pos[0], body.pos[1] + settings.eyeHeight, body.pos[2]);
    } else {
      const [x, y, z] = thirdPersonEye(body, settings.eyeHeight);
      camera.position.set(x, y, z);
      eye.set(body.pos[0], body.pos[1] + settings.eyeHeight, body.pos[2]);
      camera.setTarget(eye);
    }

    blend(local, locomotion, dt);
    if (local.avatar) placeAvatar(local.avatar, body.pos[0], body.pos[1], body.pos[2], body.yaw);

    const renderTime = performance.now() - INTERP_DELAY_MS;
    for (const r of remotes.values()) {
      if (!sampleInto(r.sample, r.snapshots, renderTime)) continue;
      blend(r, r.sample.locomotion, dt);
      const [x, y, z] = r.sample.rootPos;
      if (r.avatar) placeAvatar(r.avatar, x, y, z, r.sample.rootYaw);
    }

    listenerPos[0] = body.pos[0];
    listenerPos[1] = body.pos[1] + settings.eyeHeight;
    listenerPos[2] = body.pos[2];
    listenerView.yaw = body.yaw;
    for (const cb of frameListeners) cb(dt);
  });

  const onResize = () => engine.resize();
  window.addEventListener('resize', onResize);
  engine.runRenderLoop(() => scene.render());

  const vec = (v: Vector3) => [v.x, v.y, v.z];

  return {
    scene,
    camera,
    canvas,
    addRemote: (id, remoteName) => {
      if (remotes.has(id)) return;
      remotes.set(id, {
        name: remoteName,
        avatar: null,
        profile: null,
        generation: 0,
        weights: IDLE_WEIGHTS,
        indicator: 'none',
        snapshots: [],
        sample: createSample(),
      });
    },
    removeRemote: (id) => {
      const r = remotes.get(id);
      if (!r) return;
      r.generation++;
      r.avatar?.dispose();
      remotes.delete(id);
    },
    setRemoteProfile: (id, p) => {
      const r = remotes.get(id);
      if (r && JSON.stringify(r.profile) !== JSON.stringify(p)) loadInto(r, p, r.name);
    },
    pushRemotePose: (id, pose) => {
      const r = remotes.get(id);
      if (r) r.snapshots = pushSnapshot(r.snapshots, { t: performance.now(), pose });
    },
    localPose: (seq) => ({
      seq,
      root: { pos: body.pos, yaw: body.yaw },
      head: {
        pos: [body.pos[0], body.pos[1] + settings.eyeHeight, body.pos[2]],
        rot: [headRot.x, headRot.y, headRot.z, headRot.w],
      },
      hands: null,
      locomotion,
      speaking: localSpeaking,
    }),
    onFrame: (cb) => {
      frameListeners.add(cb);
      return () => frameListeners.delete(cb);
    },
    listener: () => listenerView,
    forEachRemote: (cb) => {
      for (const [id, r] of remotes) {
        if (r.snapshots.length) cb(id, r.name, r.sample.headPos, r.sample.speaking);
      }
    },
    setIndicator: (id, state) => {
      const r = remotes.get(id);
      if (!r) return;
      r.indicator = state;
      r.avatar?.setIndicator(state, performance.now() / 1000);
    },
    setLocalSpeaking: (level) => {
      localSpeaking = level;
    },
    project: (x, y, z) => {
      const p = Vector3.Project(
        new Vector3(x, y, z),
        Matrix.Identity(),
        scene.getTransformMatrix(),
        camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()),
      );
      const scale = canvas.clientWidth / engine.getRenderWidth();
      return { x: p.x * scale, y: p.y * scale };
    },
    setView: (yaw, pitch) => {
      body = { ...body, yaw, pitch };
    },
    teleport: (x, z) => {
      body = { ...body, pos: clampToRoom([x, body.pos[1], z], settings.roomSize) };
    },
    debug: () => ({
      local: { pos: [...body.pos], yaw: body.yaw, camera: cameraMode },
      remotes: [...remotes].map(([id, r]) => ({
        id,
        name: r.name,
        loaded: r.avatar !== null,
        avatar: r.avatar?.profile.avatar ?? null,
        pos: r.avatar ? vec(r.avatar.root.position) : null,
        indicator: r.indicator,
      })),
    }),
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      env.dispose();
      engine.dispose();
    },
  };
};
