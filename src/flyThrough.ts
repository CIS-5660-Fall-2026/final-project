/**
 * A looping, terrain-following camera path for demos and repeatable recordings.
 */

import type {CameraPose} from './camera';
import type {Vec3} from './math';
import {terrainHeight} from './terrainHeight';

const LOOP_SECONDS = 60;
const PATH_RADIUS = 70;
// A wobble on top of the circle so the view is not a constant turn.
// 在圆上叠加一点起伏，避免镜头一直匀速转弯。
const WOBBLE_RADIUS = 18;
const WOBBLE_FREQUENCY = 3;
// Clearance above the highest ground just ahead; rocks are at most ~6 m tall.
// 在前方最高地面之上留出的高度；石头最高约 6 米。
const CLEARANCE = 7;
const LOOKAHEAD_SECONDS = 2;
const LOOKAHEAD_SAMPLES = 8;
const CAMERA_PITCH = -0.18;
// Time step for the numerical tangent of the path.
const TANGENT_STEP_SECONDS = 0.01;

/** Camera pose at `timeSeconds`; the path repeats every LOOP_SECONDS. */
export function flyThroughPose(timeSeconds: number): CameraPose {
  const [x, , z] = pathPoint(timeSeconds);
  const [nextX, , nextZ] = pathPoint(timeSeconds + TANGENT_STEP_SECONDS);
  return {
    position: [x, cameraHeight(timeSeconds), z],
    // forward = (sin(yaw), ., cos(yaw)) in FlyCamera.
    yaw: Math.atan2(nextX - x, nextZ - z),
    pitch: CAMERA_PITCH,
  };
}

function pathPoint(timeSeconds: number): Vec3 {
  const angle = (2 * Math.PI * timeSeconds) / LOOP_SECONDS;
  const radius =
    PATH_RADIUS + WOBBLE_RADIUS * Math.sin(WOBBLE_FREQUENCY * angle);
  return [radius * Math.cos(angle), 0, radius * Math.sin(angle)];
}

/**
 * Highest terrain over the next few seconds plus clearance, so the camera
 * rises before a hill instead of clipping into it.
 */
function cameraHeight(timeSeconds: number): number {
  let highest = -Infinity;
  for (let i = 0; i <= LOOKAHEAD_SAMPLES; i++) {
    const t = timeSeconds + (LOOKAHEAD_SECONDS * i) / LOOKAHEAD_SAMPLES;
    const [x, , z] = pathPoint(t);
    highest = Math.max(highest, terrainHeight(x, z));
  }
  return highest + CLEARANCE;
}
