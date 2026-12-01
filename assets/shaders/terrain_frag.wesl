import bevy_pbr::render::forward_io::{VertexOutput, FragmentOutput};
import bevy_pbr::render::pbr_fragment::pbr_input_from_standard_material;
import bevy_pbr::render::pbr_functions::{apply_pbr_lighting, main_pass_post_lighting_processing};

struct TerrainParams {
    line_freq: f32,
    line_width_px: f32,
    height_range: vec2<f32>,
}

@group(3) @binding(100) var<uniform> params: TerrainParams;

fn remap(v: f32, from_min: f32, from_max: f32, to_min: f32, to_max: f32) -> f32 {
    return to_min + (v - from_min) / (from_max - from_min) * (to_max - to_min);
}



// WGSL has no maps, so each stop pairs a color (0-255) with its threshold
struct GradientItem {
    rgb: vec3<f32>,
    edge: f32,
}


// true = eased smoothstep bands, false = linear blend
const SMOOTH_GRADIENT: bool = true;

// every Nth elevation line is a major line
const MAJOR_EVERY: f32 = 5.0;
// major line width as a multiple of the minor width
const MAJOR_WIDTH_MULT: f32 = 2.0;

const color_cnt: i32 = 6;
fn gradient(t: f32) -> vec3<f32> {
    var g_items = array<GradientItem, color_cnt>(
        GradientItem(vec3(0.13, 0.42, 0.71), 0.02),
        GradientItem(vec3(0.26, 0.74, 0.74), 0.04), // WATER ^
        GradientItem(vec3(0.12, 0.47, 0.06), 0.05), // grass
        GradientItem(vec3(0.49, 0.88, 0.16), 0.25),
        GradientItem(vec3(0.95, 0.69, 0.25), 0.4), // SNOW v
        GradientItem(vec3(0.94, 0.82, 0.60), 0.6),
    );

    var c = g_items[0].rgb;
    for (var i = 1; i < color_cnt; i++) {
        let a = g_items[i - 1].edge;
        let b = g_items[i].edge;
        var k = clamp((t - a) / max(b - a, 0.00001), 0.0, 1.0);
        if (SMOOTH_GRADIENT) {
            k = k * k * (3.0 - 2.0 * k);
        }
        c = mix(c, g_items[i].rgb, k);
    }
    return c;
}

fn elevation(pos: vec3<f32>, freq: f32, width_px: f32) -> f32 {
    // Elevation
    let h = pos.y * freq;
    
    // Distance to nearest elevation line
    let dist_to_h = abs(fract(h + 0.5) - 0.5);

    // Screen space gradient (dist / pix)
    let dist_per_px = max(length(vec2(dpdx(h), dpdy(h))), 0.0001); 

    // dist / (dist / pix) = pixels to nearest elevation line!
    let px_to_h = dist_to_h / dist_per_px;

    let line = 1.0 - smoothstep(
        width_px * 0.5 - 0.5, 
        width_px * 0.5 + 0.5,
        px_to_h
    );

    let px_per_dist = 1.0 / dist_per_px; 
    let fade = smoothstep(2.0, 12.0, px_per_dist);

    return line * fade;

    // DEBUG
    // return 1.0 / gradient;
}

@fragment
fn fragment(in: VertexOutput, @builtin(front_facing) is_front: bool) -> FragmentOutput {
    // StandardMaterial inputs (normals, roughness, etc.)
    
    let pos: vec4<f32> = in.world_position;
    
    // Color based on height
    let t = remap(pos.y, params.height_range.x, params.height_range.y, 0.0, 1.0);
    // var color = mix(vec3(0.0, 0.5, 0.0), vec3(0.5, 0.25, 0.0), t);
    var albedo = gradient(t);

    // Add elevation lines
    // Every MAJOR_EVERY-th line is thicker, and lines align because freq divides evenly
    let minor_line = elevation(pos.xyz, params.line_freq, params.line_width_px);
    let major_line = elevation(pos.xyz, params.line_freq / MAJOR_EVERY, params.line_width_px * MAJOR_WIDTH_MULT);
    let elevation_line = max(minor_line, major_line);
    let line_darken_factor = .7;
    albedo = mix(albedo, albedo * line_darken_factor, elevation_line);

    // APPLY PBR LIGHTING
    var pbr_input = pbr_input_from_standard_material(in, is_front);
    // Swap in our custom albedo
    pbr_input.material.base_color = vec4(albedo, 1.0);

    var out: FragmentOutput;
    out.color = apply_pbr_lighting(pbr_input);
    out.color = main_pass_post_lighting_processing(pbr_input, out.color);
    return out;
}