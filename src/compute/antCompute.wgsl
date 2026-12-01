const COLONY_RADIUS: f32 = 1.5;

struct SimParams {
  dt: f32,
  time: f32,
  antCount: u32,
  foodCount: u32,

  colonyPos: vec3<f32>,
  pheromoneStrength: f32,

  gridX: u32,
  gridY: u32,
  gridZ: u32,
  cellSize: f32,

  worldHalfX: f32,
  worldHalfZ: f32,
  maxPheromones: u32,
  maxLifetime: f32,

  moveSpeed: f32,
  gridMax: f32,
  obstacleCount: u32,
  pheromoneDropDuration: f32,

  wanderStrength: f32,
  steerStrength: f32,
  obstacleAvoidStrength: f32,
  _pad0: f32,
};

struct Ant {
  pos: vec3<f32>,
  rotationY: f32,

  vel: vec3<f32>,
  state: u32, // 0 = Searching, 1 = Returning

  randomSteer: vec3<f32>,
  wanderTimer: f32,

  pheromoneSteer: vec3<f32>,
  nextDirUpdateTime: f32,

  lastPheromonePos: vec3<f32>,
  timeSinceSource: f32,

  currentLifetime: f32,
  rngState: u32,
  isGrounded: u32,
  carriedFood: u32,
};

struct AntInstance {
  model: mat4x4<f32>,
  color: vec4<f32>,
};

struct Food {
  pos: vec3<f32>,
  activated: atomic<u32>,
};

struct Obstacle {
  pos: vec3<f32>,
  activated: u32,
  extents: vec3<f32>,
  pad2: f32,
}

struct PheromoneInstance {
  posScale: vec4<f32>, // xyz = pos, w = scale
  color: vec4<f32>,    // rgb = color, w = alpha
};

@group(0) @binding(0) var<uniform> params: SimParams;
@group(0) @binding(1) var<storage, read_write> ants: array<Ant>;
@group(0) @binding(2) var<storage, read_write> instances: array<AntInstance>;
@group(0) @binding(3) var<storage, read_write> pheromoneGrid: array<vec2<f32>>;
@group(0) @binding(4) var<storage, read_write> foods: array<Food>;
// @group(0) @binding(5) var<storage, read_write> foodActive: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> pheromoneInstances: array<PheromoneInstance>;
@group(0) @binding(7) var<storage, read_write> pheromoneHead: atomic<u32>;
@group(0) @binding(8) var<storage, read> obstacles: array<Obstacle>;
//@group(0) @binding(9) var<storage, read> obstacleActive: array<u32>;

// Randomness Helpers
fn nextRand(state: ptr<function, u32>) -> f32 {
  let prev = *state;
  *state = prev * 747796405u + 2891336453u;
  let word = ((prev >> ((prev >> 28u) + 4u)) ^ prev) * 277803737u;
  let result = (word >> 22u) ^ word;
  return f32(result) / 4294967295.0;
}

fn randRange(state: ptr<function, u32>, minVal: f32, maxVal: f32) -> f32 {
  return minVal + nextRand(state) * (maxVal - minVal);
}

// Ray Helpers
struct RayHit {
  hit: bool,
  t: f32,
  normal: vec2<f32>,
};

fn rayIntersectAABB2D(
  origin: vec2<f32>,
  dir: vec2<f32>,
  boxMin: vec2<f32>,
  boxMax: vec2<f32>,
  maxDist: f32
) -> RayHit {

  // if origin inside box
  if (all(origin >= boxMin) && all(origin <= boxMax)) {
    let toMin = origin - boxMin;
    let toMax = boxMax - origin;

    var distance = toMin.x;
    var normal = vec2<f32>(-1.0, 0.0);

    if (toMax.x < distance) {
      distance = toMax.x;
      normal = vec2<f32>(1.0, 0.0);
    }
    if (toMin.y < distance) {
      distance = toMin.y;
      normal = vec2<f32>(0.0, -1.0);
    }
    if (toMax.y < distance) {
      normal = vec2<f32>(0.0, 1.0);
    }

    return RayHit(true, 0.0, normal);
  }

  var res = RayHit(false, maxDist, vec2<f32>(0.0));

  let invDir = vec2<f32>(
    select(1.0 / dir.x, 1e30, abs(dir.x) < 1e-6),
    select(1.0 / dir.y, 1e30, abs(dir.y) < 1e-6)
  );

  let t1 = (boxMin - origin) * invDir;
  let t2 = (boxMax - origin) * invDir;

  let tMinVec = min(t1, t2);
  let tMaxVec = max(t1, t2);

  let tNear = max(tMinVec.x, tMinVec.y);
  let tFar = min(tMaxVec.x, tMaxVec.y);

  if (tFar < 0.0 || tNear > tFar || tNear > maxDist) {
    return res;
  }

  let tHit = select(tNear, tFar, tNear < 0.0);
  if (tHit < 0.0 || tHit > maxDist) {
    return res;
  }

  res.hit = true;
  res.t = tHit;
  if (tMinVec.x > tMinVec.y) {
    res.normal = vec2<f32>(-sign(dir.x), 0.0);
  } else {
    res.normal = vec2<f32>(0.0, -sign(dir.y));
  }
  return res;
}

fn segmentIntersectsBox(
  start: vec2<f32>,
  end: vec2<f32>,
  boxMin: vec2<f32>,
  boxMax: vec2<f32>
) -> bool {
  let delta = end - start;
  var tEnter = 0.0;
  var tExit = 1.0;

  for (var axis = 0u; axis < 2u; axis++) {
    if (abs(delta[axis]) < 1e-6) {
      if (start[axis] < boxMin[axis] ||
          start[axis] > boxMax[axis]) {
        return false;
      }
    } else {
      let a = (boxMin[axis] - start[axis]) / delta[axis];
      let b = (boxMax[axis] - start[axis]) / delta[axis];

      tEnter = max(tEnter, min(a, b));
      tExit = min(tExit, max(a, b));

      if (tEnter > tExit) {
        return false;
      }
    }
  }

  return true;
}

fn blockedByWall(antPos: vec3<f32>, pos: vec3<f32>) -> bool {
  let count = min(params.obstacleCount, arrayLength(&obstacles));

  for (var i = 0u; i < count; i++) {
    let obs = obstacles[i];
    if (obs.activated == 0u) {
      continue;
    }

    if (segmentIntersectsBox(
      antPos.xz,
      pos.xz,
      obs.pos.xz - obs.extents.xz,
      obs.pos.xz + obs.extents.xz
    )) {
      return true;
    }
  }

  return false;
}

// Grid Helpers
fn worldToGridIndex(pos: vec3<f32>) -> i32 {
  let gx = i32(floor((pos.x + params.worldHalfX) / params.cellSize));
  let gy = i32(floor(pos.y / params.cellSize));
  let gz = i32(floor((pos.z + params.worldHalfZ) / params.cellSize));
  if (gx < 0 || gy < 0 || gz < 0 ||
      gx >= i32(params.gridX) || gy >= i32(params.gridY) || gz >= i32(params.gridZ)) {
    return -1;
  }
  return (gy * i32(params.gridZ) + gz) * i32(params.gridX) + gx;
}

fn samplePheromone(pos: vec3<f32>, channel: u32) -> f32 {
  let cx = i32(floor((pos.x + params.worldHalfX) / params.cellSize));
  let cy = i32(floor(pos.y / params.cellSize));
  let cz = i32(floor((pos.z + params.worldHalfZ) / params.cellSize));
  var sum = 0.0;

  for (var dy = -1; dy <= 1; dy++) {
    let y = cy + dy;
    if (y < 0 || y >= i32(params.gridY)) { continue; }
    for (var dz = -1; dz <= 1; dz++) {
      let z = cz + dz;
      if (z < 0 || z >= i32(params.gridZ)) { continue; }
      for (var dx = -1; dx <= 1; dx++) {
        let x = cx + dx;
        if (x < 0 || x >= i32(params.gridX)) { continue; }
        let idx = (y * i32(params.gridZ) + z) * i32(params.gridX) + x;
        let cell = pheromoneGrid[idx];
        let val = select(cell.x, cell.y, channel == 1u);
        sum += max(val, 0.0);
      }
    }
  }
  return sum;
}

// OBSTACLE AVOIDANCE
fn getObstacleAvoidance(antPos: vec3<f32>, forward: vec3<f32>) -> vec3<f32> {
  let lookAhead = 3.0;
  let antRadius = 0.4;
  let origin = antPos.xz;
  let dir = forward.xz;

  var closestHit = RayHit(false, lookAhead, vec2<f32>(0.0));

  for (var i = 0u; i < params.obstacleCount; i++) {
    if (obstacles[i].activated == 0u) { continue; }

    let obs = obstacles[i];
    let halfExt = obs.extents.xz + vec2<f32>(antRadius);

    // Fast proximity check before ray math
    let delta = abs(origin - obs.pos.xz);
    if (delta.x > halfExt.x + lookAhead || delta.y > halfExt.y + lookAhead) {
      continue;
    }

    let boxMin = obs.pos.xz - halfExt;
    let boxMax = obs.pos.xz + halfExt;
    let hit = rayIntersectAABB2D(origin, dir, boxMin, boxMax, closestHit.t);

    if (hit.hit) {
      closestHit = hit;
    }
  }

  if (!closestHit.hit) {
    return vec3<f32>(0.0);
  }

  // Stronger push the closer the ant is to the wall
  let urgency = 1.0 - (closestHit.t / lookAhead);
  let n = closestHit.normal;

  // Slide tangent so ants hitting dead-on pick a side and go around
  let tangent = vec2<f32>(-n.y, n.x);
  let slideSign = select(-1.0, 1.0, dot(dir, tangent) >= 0.0);
  let avoidDir = normalize(n * 0.2 + tangent * slideSign);

  let avoidWeight = params.obstacleAvoidStrength; // Outweighs pheromoneSteer and randomSteer
  return vec3<f32>(avoidDir.x, 0.0, avoidDir.y) * (urgency * avoidWeight);
}

// STEERING
fn flipAround(ant: ptr<function, Ant>) {
  (*ant).rotationY += 3.14159265;
  (*ant).vel.x = -(*ant).vel.x;
  (*ant).vel.z = -(*ant).vel.z;
  (*ant).randomSteer = vec3<f32>(0.0);
  (*ant).pheromoneSteer = vec3<f32>(0.0);
  (*ant).wanderTimer = 0.0;
  (*ant).nextDirUpdateTime = 0.0;
  (*ant).timeSinceSource = 0.0;
  (*ant).currentLifetime = 0.0;
}

fn handlePheromoneSteering(ant: ptr<function, Ant>, forward: vec3<f32>, right: vec3<f32>) {
  if (params.time <= (*ant).nextDirUpdateTime) {
    return;
  }

  (*ant).nextDirUpdateTime = params.time + 0.08;
  let pheromoneWeight = params.pheromoneStrength;

  // Sensors at ±60 degrees.
  let leftDir = forward * 0.5 - right * 0.8660254;
  let rightDir = forward * 0.5 + right * 0.8660254;

  let targetChannel = select(0u, 1u, (*ant).state == 0u);

  // Near samples help acquire a trail; far samples anticipate its direction.
  let nearDistance = 0.75;
  let farDistance = 1.5;

  let c =
    samplePheromone((*ant).pos + forward * nearDistance, targetChannel) +
    samplePheromone((*ant).pos + forward * farDistance, targetChannel);

  let l =
    samplePheromone((*ant).pos + leftDir * nearDistance, targetChannel) +
    samplePheromone((*ant).pos + leftDir * farDistance, targetChannel);

  let r =
    samplePheromone((*ant).pos + rightDir * nearDistance, targetChannel) +
    samplePheromone((*ant).pos + rightDir * farDistance, targetChannel);
  let total = c + l + r;
  let detectionThreshold = 0.01;
  (*ant).pheromoneSteer = vec3<f32>(0.0);

  if (total <= detectionThreshold) {
    return;
  }

  let weights = vec3<f32>(c, l, r) / total;
  let steer =
    forward * weights.x +
    leftDir * weights.y +
    rightDir * weights.z;

  if (dot(steer, steer) > 1e-6) {
    (*ant).pheromoneSteer = normalize(steer) * pheromoneWeight;
  }
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let idx = id.x;
  if (idx >= params.antCount) { return; }

  var ant = ants[idx];
  let dt = params.dt;
  ant.currentLifetime += dt;

  let forward = vec3<f32>(sin(ant.rotationY), 0.0, cos(ant.rotationY));
  let right = vec3<f32>(cos(ant.rotationY), 0.0, -sin(ant.rotationY));

  // PHEROMONE DROPPING
  ant.timeSinceSource += dt;
  if (ant.timeSinceSource < params.pheromoneDropDuration && ant.isGrounded == 1u) {
    let diff = ant.pos - ant.lastPheromonePos;
    if (dot(diff, diff) >= 0.81) { // 0.9^2
      ant.lastPheromonePos = ant.pos;

      // Write to 3D grid for sensing
      let cellIdx = worldToGridIndex(ant.pos);
      if (cellIdx >= 0) {
        var cell = pheromoneGrid[cellIdx];
        if (ant.state == 0u) {
          let freshness = clamp(1.0 - (ant.timeSinceSource / params.pheromoneDropDuration), 0.05, 1.0);
          cell.x = min(cell.x + 1.0, params.gridMax);
        } else {
          cell.y = min(cell.y + 1.0, params.gridMax); // y is the red pheromone (returning to colony)
        }
        pheromoneGrid[cellIdx] = cell;
      }

      // Write to instanced sphere ring buffer for rendering
      let slot = atomicAdd(&pheromoneHead, 1u) % params.maxPheromones;
      pheromoneInstances[slot].posScale = vec4<f32>(ant.pos, 1.0);
      pheromoneInstances[slot].color = select(
        vec4<f32>(0.0, 0.0, 1.0, 1.0), // LeavingHome (blue)
        vec4<f32>(1.0, 0.0, 0.0, 1.0), // Returning (red)
        ant.state == 1u // if state is returning, use red, else use blue
      );
    }
  }

  // RANDOM STEERING
  ant.wanderTimer -= dt;
  if (ant.wanderTimer <= 0.0) {
    ant.wanderTimer = randRange(&ant.rngState, 0.3, 1.0);
    var bestDir = forward;
    var bestDot = -1.0;
    for (var i = 0; i < 4; i++) {
      let angle = randRange(&ant.rngState, 0.0, 6.2831853);
      let cand = vec3<f32>(sin(angle), 0.0, cos(angle));
      let d = dot(forward, cand);
      if (d > bestDot) {
        bestDot = d;
        bestDir = cand;
      }
    }
    ant.randomSteer = bestDir * params.wanderStrength;
  }

  // SEARCHING FOR FOOD STEERING
  if (ant.state == 0u) {
    // Searching: check food
    var foundFood = false;
    var closestDistSq = 100.0; // 10.0^2
    var closestFoodPos = vec3<f32>(0.0);
    let cosHalfAngle = cos(55.0 * 3.14159265 / 180.0);

    // Loop through all food items to find the closest one within a certain range or cone
    for (var f = 0u; f < params.foodCount; f++) {
      if (atomicLoad(&foods[f].activated) != 1u) {
        continue;
      }

      let foodPos = foods[f].pos;
      let toFood = vec3<f32>(
        foodPos.x - ant.pos.x,
        0.0,
        foodPos.z - ant.pos.z
      );
      let distSq = dot(toFood, toFood);
      let canPickUp = distSq < 0.25;

      // Reject irrelevant candidates before checking obstacles.
      if (!canPickUp && distSq >= closestDistSq) {
        continue;
      }

      let inCloseRange = distSq <= 16.0;
      if (!inCloseRange) {
        let foodDirection = toFood / sqrt(distSq);
        if (dot(forward, foodDirection) < cosHalfAngle) {
          continue;
        }
      }

      // Neither target nor pick up food through a wall.
      if (blockedByWall(ant.pos, foodPos)) {
        continue;
      }

      if (canPickUp) {
        let res = atomicCompareExchangeWeak(&foods[f].activated, 1u, 2u);        
        if (res.exchanged) {
          ant.state = 1u;
          ant.carriedFood = f;
          flipAround(&ant);
          foundFood = false;
          break;
        }
      }

      if (distSq < closestDistSq) {
        closestDistSq = distSq;
        closestFoodPos = foodPos;
        foundFood = true;
      }
    }

    if (foundFood) {
      let dir = vec3<f32>(closestFoodPos.x - ant.pos.x, 0.0, closestFoodPos.z - ant.pos.z);
      if (dot(dir, dir) > 1e-6) {
        ant.pheromoneSteer = normalize(dir);
      }
      ant.nextDirUpdateTime = 0.0;
      ant.randomSteer = vec3<f32>(0.0);
    } else if (ant.state == 0u) {
      handlePheromoneSteering(&ant, forward, right);
    }
  } 
  // RETURNING TO COLONY STEERING
  else {
    // Returning to colony
    let toHome = vec3<f32>(params.colonyPos.x - ant.pos.x, 0.0, params.colonyPos.z - ant.pos.z);
    let distToHome = length(toHome);

    if (distToHome < COLONY_RADIUS) {
      atomicStore(&foods[ant.carriedFood].activated, 0u); // delivered -> hide it
      ant.state = 0u;
      flipAround(&ant);
    } else if (!blockedByWall(ant.pos, params.colonyPos) && distToHome < 10.0) {
      ant.pheromoneSteer =
        (toHome / max(distToHome, 1e-6)) * params.pheromoneStrength;

      ant.randomSteer = vec3<f32>(0.0);

      ant.nextDirUpdateTime = 0.0;
    } else {
      handlePheromoneSteering(&ant, forward, right);
    }
  }

  // MOVEMENT & PHYSICS
  var steerForce = ant.randomSteer + ant.pheromoneSteer;

  var desiredDirection = vec3<f32>(
    sin(ant.rotationY), 0.0, cos(ant.rotationY)
  );
  if (dot(steerForce, steerForce) > 1e-6) {
    desiredDirection = normalize(steerForce);
  }

  let obstacleSteer = getObstacleAvoidance(ant.pos, desiredDirection);
  if (dot(obstacleSteer, obstacleSteer) > 1e-6) {
    steerForce = obstacleSteer;
  }

  if (dot(steerForce, steerForce) > 1e-6) {
    let desiredVel = normalize(steerForce) * params.moveSpeed;
    var horizVel = vec3<f32>(ant.vel.x, 0.0, ant.vel.z);
    var accel = (desiredVel - horizVel) * params.steerStrength;
    let accelMag = length(accel);
    if (accelMag > params.steerStrength) {
      accel = accel * (params.steerStrength / accelMag);
    }

    horizVel += accel * dt;
    let speed = length(horizVel);
    if (speed > params.moveSpeed) {
      horizVel = horizVel * (params.moveSpeed / speed);
    }
    ant.vel.x = horizVel.x;
    ant.vel.z = horizVel.z;
  }

  ant.vel.y -= 9.81 * dt; // gravity
  ant.pos += ant.vel * dt;

  // COLLISION RESOLVING
  let antRadius = 0.35;
  for (var i = 0u; i < params.obstacleCount; i++) {
    if (obstacles[i].activated == 0u) { continue; }

    let obs = obstacles[i];
    let halfExt = obs.extents.xz + vec2<f32>(antRadius);
    let rel = ant.pos.xz - obs.pos.xz;
    let overlap = halfExt - abs(rel);

    if (overlap.x > 0.0 && overlap.y > 0.0) {
      let skin = 0.002;

      if (overlap.x < overlap.y) {
        let s = select(-1.0, 1.0, rel.x >= 0.0);
        ant.pos.x = obs.pos.x + s * (halfExt.x + skin);

        // Only remove velocity directed into the obstacle.
        if (ant.vel.x * s < 0.0) {
          ant.vel.x = 0.0;
        }
      } else {
        let s = select(-1.0, 1.0, rel.y >= 0.0);
        ant.pos.z = obs.pos.z + s * (halfExt.y + skin);

        if (ant.vel.z * s < 0.0) {
          ant.vel.z = 0.0;
        }
      }
    }
  }
  
  if (ant.vel.x * ant.vel.x + ant.vel.z * ant.vel.z > 1e-6) {
    ant.rotationY = atan2(ant.vel.x, ant.vel.z);
  }

  if (ant.pos.y <= 0.0) {
    ant.pos.y = 0.0;
    ant.vel.y = 0.0;
    ant.isGrounded = 1u;
  } else {
    ant.isGrounded = 0u;
  }

  // RESPAWN
  if (ant.currentLifetime >= params.maxLifetime) {
    if (ant.state == 1u) {
      // Drop the food on the ground where the ant died
      foods[ant.carriedFood].pos.y = 0.0;
      atomicStore(&foods[ant.carriedFood].activated, 1u);
    }

    ant.pos = params.colonyPos;
    ant.state = 0u;
    ant.currentLifetime = 0.0;
    ant.timeSinceSource = 0.0;
    ant.nextDirUpdateTime = 0.0;
    ant.randomSteer = vec3<f32>(0.0);
    ant.pheromoneSteer = vec3<f32>(0.0);
    ant.lastPheromonePos = params.colonyPos;
    ant.rotationY = randRange(&ant.rngState, 0.0, 6.2831853);
    ant.vel = vec3<f32>(sin(ant.rotationY) * params.moveSpeed, 0.0, cos(ant.rotationY) * params.moveSpeed);
  }

  ants[idx] = ant;

  // write to instanced buffer for rendering
  let c = cos(ant.rotationY);
  let s = sin(ant.rotationY);

  if (ant.state == 1u) {
    let headForward = vec3<f32>(s, 0.0, c);
    foods[ant.carriedFood].pos = ant.pos + headForward * 0.67 + vec3<f32>(0.0, 0.3, 0.0);
  }

  let remaining = clamp(1.0 - ant.currentLifetime / params.maxLifetime, 0.0, 1.0);

  instances[idx].model = mat4x4<f32>(
    vec4<f32>(c,  0.0, -s,  0.0),
    vec4<f32>(0.0, 1.0, 0.0, 0.0),
    vec4<f32>(s,  0.0,  c,  0.0),
    vec4<f32>(ant.pos.x, ant.pos.y, ant.pos.z, 1.0)
  );

  // if the ant is returning to the colony, make it yellowish, else keep it same color
  if (ant.state == 1u) {
    instances[idx].color = vec4<f32>(remaining, remaining, 0.0, remaining);
  } else {
    instances[idx].color = vec4<f32>(remaining, remaining, remaining, remaining);
  }
}

