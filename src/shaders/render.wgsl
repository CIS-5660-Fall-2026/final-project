// Draws the cloud-top height field: infrared brightness, lit as relief by a low sun.
//  - vs / fs:         top-down fullscreen pass, like a satellite looking straight down; also
//                     draws the wind-field debug view.
//  - vsMesh / fsMesh: tilted 3D relief view, a grid mesh displaced by the height field.

@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var heightTex: texture_2d<f32>;
@group(0) @binding(2) var heightSampler: sampler;

struct VSOut {
    @builtin(position) pos: vec4f,
    @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VSOut {
    var corners = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    var o: VSOut;
    o.pos = vec4f(corners[i], 0.0, 1.0);
    o.uv = corners[i] * 0.5 + 0.5;
    return o;
}

fn heightAt(uv: vec2f) -> f32 {
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
        return 0.0;
    }
    return textureSampleLevel(heightTex, heightSampler, uv, 0.0).r;
}

// Wind debug view: speed as color, direction as a grid of arrows, white ring at Rmax.
fn windDebug(pKm: vec2f) -> vec3f {
    let speed = length(windAt(pKm));
    let t = clamp(speed / 60.0, 0.0, 1.0);
    var col = mix(vec3f(0.02, 0.03, 0.12), vec3f(0.05, 0.35, 0.75), smoothstep(0.0, 0.3, t));
    col = mix(col, vec3f(0.95, 0.85, 0.25), smoothstep(0.3, 0.65, t));
    col = mix(col, vec3f(0.85, 0.12, 0.1), smoothstep(0.65, 1.0, t));

    let cell = U.viewHalfKm / 13.0;
    let c = (floor(pKm / cell) + 0.5) * cell;
    let wc = windAt(c);
    let sc = length(wc);
    let d = wc / max(sc, 1e-3);
    let rel = pKm - c;
    let along = dot(rel, d);
    let across = abs(dot(rel, vec2f(-d.y, d.x)));
    let len = cell * 0.44 * clamp(sc / 35.0, 0.12, 1.0);
    let headLen = 0.4 * len;
    let shaft = across < 0.025 * cell && along > -len && along < len - headLen;
    let head = along >= len - headLen && along < len && across < 0.55 * (len - along);
    if (sc > 0.3 && (shaft || head)) {
        col = vec3f(1.0);
    }

    let px = U.viewHalfKm * 2.0 / U.texSize;
    if (abs(length(pKm) - U.rmaxKm) < 0.8 * px) {
        col = vec3f(1.0);
    }
    return col;
}

const OCEAN_COLOR: vec3f = vec3f(0.02, 0.11, 0.26);
// In infrared the cleared eye is the warmest, darkest spot of the storm (Dvorak's warm eye): its
// floor of low cloud and sea shows as dark warm grey rather than as open ocean.
const EYE_COLOR: vec3f = vec3f(0.13, 0.125, 0.115);

// Color of the cloud field at a point of the storm frame (km). Shading is per pixel from the full
// height texture in both views, so in the tilted view a steep wall takes many pixels on screen
// while its shading barely changes: the streaked cliffs of the reference.
fn cloudColor(pKm: vec2f) -> vec3f {
    let uv = pKm / U.domainKm + 0.5;
    let texelUV = 1.0 / U.texSize;
    let texelKm = U.domainKm / U.texSize;
    let h = heightAt(uv);
    let hx = (heightAt(uv + vec2f(texelUV, 0.0)) - heightAt(uv - vec2f(texelUV, 0.0))) / (2.0 * texelKm);
    let hy = (heightAt(uv + vec2f(0.0, texelUV)) - heightAt(uv - vec2f(0.0, texelUV))) / (2.0 * texelKm);
    let n = normalize(vec3f(-U.exaggeration * hx, -U.exaggeration * hy, 1.0));

    // Sun direction: azimuth measured clockwise from screen-up.
    let el = radians(clamp(U.sunElevDeg, 1.0, 89.0));
    let az = radians(U.sunAzimDeg);
    let L = vec3f(sin(az) * cos(el), cos(az) * cos(el), sin(el));
    let lambert = max(dot(n, L), 0.0);
    let shade = 0.55 + 0.25 * clamp(lambert / max(sin(el), 0.05), 0.0, 1.8);

    // Height-field shadows: march toward the sun with growing steps.
    var vis = 1.0;
    if (U.shadows > 0.5) {
        let dir = normalize(L.xy);
        let rise = tan(el) / U.exaggeration;
        var dist = 1.5 * texelKm;
        for (var i = 0; i < 24; i++) {
            let hq = heightAt((pKm + dir * dist) / U.domainKm + 0.5);
            vis = min(vis, clamp(1.0 - (hq - (h + dist * rise)) * 1.5, 0.0, 1.0));
            dist *= 1.3;
        }
    }

    // Brightness temperature from height, inverting Algodon et al. (2025) eq. 1:
    // height_km = -0.1933 * BT + 57.405. Displayed like enhanced infrared imagery: cold (high) =
    // white, with a curve that keeps the whole high-cloud shield bright.
    let bt = (57.405 - h) / 0.1933;
    let cold = clamp((298.0 - bt) / 95.0, 0.0, 1.0);
    let ir = 1.0 - exp(-pow(2.6 * cold, 1.5));
    let shadow = mix(1.0, vis, 0.45);
    let light = mix(1.0, shade * shadow, U.reliefMix);

    // The infrared brightness doubles as cloud cover: white lit cloud over a blue ocean, which
    // shows through where the cloud is low and thin and is darkened by cloud shadows. Inside
    // the eye (g = eyewall mask from the compose pass) the floor is warm grey instead.
    let wall = textureSampleLevel(heightTex, heightSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).g;
    let floorColor = mix(OCEAN_COLOR, EYE_COLOR, (1.0 - wall) * U.eyeClear);
    let surface = floorColor * mix(1.0, shadow, U.reliefMix);
    var c = mix(surface, vec3f(light), ir);

    // Debug views: orange where convective activity drives the cell texture; cyan where the
    // cirrus is fresh and drawn smooth.
    if (U.viewMode > 1.5) {
        let fields = textureSampleLevel(heightTex, heightSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0);
        if (U.viewMode > 2.5) {
            c = mix(c, vec3f(0.1, 0.8, 1.0), 0.75 * fields.a);
        } else {
            c = mix(c, vec3f(1.0, 0.45, 0.1), 0.75 * fields.b);
        }
    }
    return clamp(c, vec3f(0.0), vec3f(1.0));
}

@fragment
fn fs(in: VSOut) -> @location(0) vec4f {
    // Screen -> km in the storm frame (+y is up on screen).
    let ndc = in.uv * 2.0 - 1.0;
    let pKm = vec2f(ndc.x * U.aspect, ndc.y) * U.viewHalfKm + vec2f(U.viewCenterX, U.viewCenterY);
    if (U.viewMode > 0.5 && U.viewMode < 1.5) {
        return vec4f(windDebug(pKm), 1.0);
    }
    return vec4f(cloudColor(pKm), 1.0);
}

// ---------------------------------------------------------------- tilted 3D relief view

const FOV_DEG: f32 = 30.0;      // vertical field of view
const LOOK_AT_KM: f32 = 12.0;   // the camera aims at this cloud-top height above the view center

struct MeshOut {
    @builtin(position) pos: vec4f,
    @location(0) pKm: vec2f,
};

// Perspective camera orbiting the view center (the storm center unless panned). It looks toward U.viewHeadingDeg (clockwise from
// screen-up, i.e. the top of the screen in the top-down view), tilted U.tiltDeg away from straight
// down, and sits far enough away that the view is U.viewHalfKm tall at the aim point, like the
// top-down view. World frame: x, y in km as in the storm frame, z = height x exaggeration (km).
fn projectToClip(world: vec3f) -> vec4f {
    let tilt = radians(U.tiltDeg);
    let heading = radians(U.viewHeadingDeg);
    let ahead = vec2f(sin(heading), cos(heading));
    let right = vec3f(cos(heading), -sin(heading), 0.0);
    let fwd = vec3f(sin(tilt) * ahead, -cos(tilt));
    let up = vec3f(cos(tilt) * ahead, sin(tilt));
    let tanHalf = tan(radians(0.5 * FOV_DEG));
    let dist = U.viewHalfKm / tanHalf;
    let eye = vec3f(U.viewCenterX, U.viewCenterY, LOOK_AT_KM * U.exaggeration) - dist * fwd;

    let rel = world - eye;
    let depth = dot(rel, fwd);
    let near = 0.05 * dist;
    let far = 3.0 * dist + 2.0 * U.domainKm;
    return vec4f(
        dot(rel, right) / (tanHalf * U.aspect),
        dot(rel, up) / tanHalf,
        (depth - near) * far / (far - near),
        depth);
}

// A grid of U.meshSize^2 vertices over the whole simulated domain, two triangles per cell, made
// from the vertex index alone (no vertex buffers), and displaced by the height field.
@vertex
fn vsMesh(@builtin(vertex_index) vi: u32) -> MeshOut {
    let n = u32(U.meshSize);
    let cell = vi / 6u;
    var corners = array<vec2u, 6>(vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u),
                                  vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u));
    let ij = vec2u(cell % (n - 1u), cell / (n - 1u)) + corners[vi % 6u];
    let uv = vec2f(ij) / f32(n - 1u);
    let pKm = (uv - 0.5) * U.domainKm;
    var o: MeshOut;
    o.pos = projectToClip(vec3f(pKm, heightAt(uv) * U.exaggeration));
    o.pKm = pKm;
    return o;
}

@fragment
fn fsMesh(in: MeshOut) -> @location(0) vec4f {
    return vec4f(cloudColor(in.pKm), 1.0);
}
