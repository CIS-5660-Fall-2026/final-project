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
// Height planning, in seconds of path. Each "safe height" is the highest ground
// from SAFE_BEHIND_SECONDS behind to SAFE_AHEAD_SECONDS ahead; the camera flies at
// a triangle-weighted average of the safe heights within SMOOTHING_SECONDS. Every
// one of them covers the ground right under the camera (SMOOTHING_SECONDS is no
// larger than either window side), so the average never dips below it, and the
// averaging removes the corners of the max that show up as jolts.
// 高度规划（单位：沿路径的秒数）。每个“安全高度”是从身后 SAFE_BEHIND_SECONDS 到
// 前方 SAFE_AHEAD_SECONDS 内的最高地面；相机高度是 SMOOTHING_SECONDS 内这些安全高度的
// 三角加权平均。每个安全高度都覆盖相机正下方的地面（SMOOTHING_SECONDS 不超过窗口
// 任何一侧），所以平均值不会低于它；平均去掉了 max 的拐点，也就去掉了顿挫。
const SAFE_BEHIND_SECONDS = 2.5;
const SAFE_AHEAD_SECONDS = 3.0;
const SMOOTHING_SECONDS = 2.5;
// Fine sampling: the ground samples slide over sharp peaks as the camera moves,
// and a coarse step turns that into a visible ripple in the height.
// 采样要细：相机移动时采样点会滑过尖峰，步长太大会让高度出现可见的抖动。
const HEIGHT_STEP_SECONDS = 0.01;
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
 * Smoothed safe height above the terrain around the camera's place on the path,
 * plus clearance: the camera never clips a hill and moves up and down without jolts.
 */
export function cameraHeight(timeSeconds: number): number {
  const steps = (seconds: number) => Math.round(seconds / HEIGHT_STEP_SECONDS);
  const behind = steps(SAFE_BEHIND_SECONDS);
  const ahead = steps(SAFE_AHEAD_SECONDS);
  const half = steps(SMOOTHING_SECONDS);
  // Ground heights at path offsets k * step for k in [-half - behind, half + ahead].
  const first = -half - behind;
  const ground: number[] = [];
  for (let k = first; k <= half + ahead; k++) {
    const [x, , z] = pathPoint(timeSeconds + k * HEIGHT_STEP_SECONDS);
    ground.push(terrainHeight(x, z));
  }
  const safe = slidingMax(ground, behind + ahead + 1);
  let weightedSum = 0;
  let weightTotal = 0;
  for (let j = -half; j <= half; j++) {
    // safe[i] covers ground[i .. i + behind + ahead], i.e. offsets [j - behind, j + ahead].
    const weight = half + 1 - Math.abs(j);
    weightedSum += weight * safe[j + half];
    weightTotal += weight;
  }
  return weightedSum / weightTotal + CLEARANCE;
}

/** result[i] = max(values[i .. i + width - 1]), in linear time (monotonic deque). */
export function slidingMax(values: readonly number[], width: number): number[] {
  const result: number[] = [];
  const deque: number[] = []; // Indices whose values decrease from front to back.
  let head = 0;
  for (let i = 0; i < values.length; i++) {
    while (
      deque.length > head &&
      values[deque[deque.length - 1]] <= values[i]
    ) {
      deque.pop();
    }
    deque.push(i);
    if (deque[head] <= i - width) head++;
    if (i >= width - 1) result.push(values[deque[head]]);
  }
  return result;
}
