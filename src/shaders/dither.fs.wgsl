@group(3) @binding(0) var u_DitherTex: texture_3d<f32>;
@group(3) @binding(1) var u_DitherSampler: sampler;
@group(3) @binding(2) var<uniform> params: Params;

struct FragmentInput {
    @location(0) fs_Nor: vec3f,
    @location(1) fs_LightVec: vec3f,
    @location(2) fs_Pos: vec3f,
    @location(3) fs_ObjNor: vec3f
}

override isPlane: bool = false;

@fragment
fn main(input: FragmentInput) -> @location(0) vec4f
{
    // tunable parameters
    let u_DotScale = params.mesh.dotScale;
    let u_ColorHighlight = select(params.mesh.highlightColor.rgb, params.plane.highlightColor.rgb, isPlane);
    let u_ColorShadow = select(params.mesh.shadowColor.rgb, params.plane.shadowColor.rgb, isPlane);

    // lighting
    let lightVec = normalize(params.mesh.lightDir.xyz);
    let diffuseTerm = dot(normalize(input.fs_Nor), lightVec);
    let ambientTerm = 0.1;
    let lightIntensity = mix(ambientTerm, 1.0, max(diffuseTerm, 0.0));
    // lightIntensity = 0.5;

    // get uv
    let pos = input.fs_Pos;
    let nor = abs(normalize(input.fs_ObjNor));
    var uv0: vec2f;
    if (nor.x > nor.y && nor.x > nor.z) {
        uv0 = pos.yz;
    } else if (nor.y > nor.z) {
        uv0 = pos.xz;
    } else {
        uv0 = pos.xy;
    }

    // screen space uv derivatives
    let dx = dpdx(uv0);
    let dy = dpdy(uv0);

    // SVD uv freq - from Rune's implementation
    let Q = dot(dx, dx) + dot(dy, dy);
    let R = dx.x * dy.y - dx.y * dy.x;
    let discriminant = sqrt(max(0.0, Q * Q - 4.0 * R * R));
    let freq = sqrt(max(vec2f(Q + discriminant, Q - discriminant) * 0.5, vec2f(0.0)));
    var spacing = freq.y; // dot spacing
    spacing *= u_DotScale;
    spacing /= max(sqrt(lightIntensity), 0.001);

    // get fractal level
    let spacingLog = log2(max(spacing, 1e-5));
    let level = floor(spacingLog);
    let frac = fract(spacingLog); // percent to next level

    // get sub-layer
    let subLayer = mix(1.0, 4.0, 1.0 - frac); // blend between 1 and 4 dots
    let layer = (subLayer - 1.0) * 8.0;
    let w = (layer + 0.5) / 25.0;

    // supersample antialiasing
    const N: i32 = 4;
    var dither = 0.0;
    for (var j = 0; j < N; j++) {
        for (var i = 0; i < N; i++) {
            // sub-pixel offset
            let offset = (vec2f(f32(i), f32(j)) + 0.5) / f32(N) - 0.5;

            // scale uv for current fractal level
            let uvSample = (uv0 + dx * offset.x + dy * offset.y) / exp2(level);

            // get threshold from 3D Bayer matrix texture
            let threshold = textureSampleLevel(u_DitherTex, u_DitherSampler, vec3f(uvSample, w), 0.0).r;
            dither += select(0.0, 1.0, lightIntensity > threshold);
        }
    }
    dither /= f32(N * N);

    let finalColor = mix(u_ColorShadow, u_ColorHighlight, dither);
    return vec4f(finalColor, 1.0);
}