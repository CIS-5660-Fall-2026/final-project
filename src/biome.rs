use noise_functions::*;
use bevy::math::FloatExt;


fn remap(value: f32, from_min: f32, from_max: f32, to_min: f32, to_max: f32) -> f32 {
    let from_range = from_max - from_min;
    let to_range = to_max - to_min;
    let scaled_value = (value - from_min) / from_range;
    to_min + (scaled_value * to_range)
}

fn get_bias(t: f32, bias: f32) -> f32 {
    t / (((1.0 / bias) - 2.0) * (1.0 - t) + 1.0)
}

pub struct Mountain {
    pub seed: i32,
    pub scale: f32,
    pub octaves: u32,
    pub persistence: f32,
    pub warp: f32,
    pub min_height: f32,
    pub max_height: f32,
}

impl Default for Mountain {
    fn default() -> Self {
        Mountain {
            seed: 1,
            scale: 0.015,
            octaves: 4,
            persistence: 0.5,
            warp: 0.25,
            min_height: 0.0,
            max_height: 48.0,
        }
    }
}

impl Mountain {
    pub fn height(&self, x: f32, z: f32) -> f32 {
        let (u, v) = (x * self.scale, z * self.scale);

        // Domain warping offset
        let off = Perlin.seed(self.seed + 1).sample2([u, v]) * self.warp;

        // FBM
        let h = Perlin.seed(self.seed)
            .fbm(self.octaves, 0.5, 2.0)
            .sample2([u + off, v - off]);

        // Normalize to [0, 1]
        let mut t = remap(h, -0.6, 0.6, 0.0, 1.0).clamp(0.0, 1.0);

        // Bias peaks up
        t = get_bias(t, 0.2);

        self.min_height.lerp(self.max_height, t)
    }
}