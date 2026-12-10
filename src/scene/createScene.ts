import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';

/** Placeholder scene; the real environment arrives in slice 2. Returns a disposer. */
export const createScene = (canvas: HTMLCanvasElement): (() => void) => {
  const engine = new Engine(canvas, true, { stencil: false });
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.08, 0.09, 0.11, 1);

  const camera = new UniversalCamera('camera', new Vector3(0, 1.65, -5), scene);
  camera.setTarget(new Vector3(0, 1, 0));
  new HemisphericLight('light', new Vector3(0, 1, 0), scene);
  CreateGround('ground', { width: 30, height: 30 }, scene);

  const resize = () => engine.resize();
  window.addEventListener('resize', resize);
  engine.runRenderLoop(() => scene.render());

  return () => {
    window.removeEventListener('resize', resize);
    engine.dispose();
  };
};
