use noise_functions::*;
use bevy::math::FloatExt;
use bevy::math::Vec2;


fn remap(value: f32, from_min: f32, from_max: f32, to_min: f32, to_max: f32) -> f32 {
    let from_range = from_max - from_min;
    let to_range = to_max - to_min;
    let scaled_value = (value - from_min) / from_range;
    to_min + (scaled_value * to_range)
}

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let k = ((x - edge0) / (edge1 - edge0).max(0.00001)).clamp(0.0, 1.0);
    k * k * (3.0 - 2.0 * k)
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
    pub bias: f32,
    pub min_height: f32,
    pub max_height: f32,
    pub river_freq: f32,
    pub river_width: f32,
    pub river_edge: f32,
    pub river_level: f32,
    pub river_bed_var: f32,
}

impl Default for Mountain {
    fn default() -> Self {
        Mountain {
            seed: 2,
            scale: 0.02,
            octaves: 5,
            persistence: 0.5,
            warp: 0.25,
            bias: 0.2,
            min_height: 8.0,
            max_height: 45.0,
            river_freq: 0.5,
            river_width: 0.01,
            river_edge: 0.25,
            river_level: 0.02,
            river_bed_var: 0.02,
        }
    }
}

impl Mountain {
    pub fn height_range(&self) -> Vec2 {
        Vec2::new(self.min_height, self.max_height)
    }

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
        t = get_bias(t, self.bias);

        // Blend toward the river bed where the mask is 1
        let river_t = self.river_bed(u, v);
        t = t.lerp(river_t, self.river_mask(u, v));

        self.min_height.lerp(self.max_height, t)
    }

    pub fn river_mask(&self, u: f32, v: f32) -> f32 {
        let ridge = Perlin
            .seed(self.seed + 2)
            .sample2([u * self.river_freq, v * self.river_freq])
            .abs();
        1.0 - smoothstep(self.river_width, self.river_width + self.river_edge, ridge)
    }

    fn river_bed(&self, u: f32, v: f32) -> f32 {
        let n = Perlin.seed(self.seed + 3).sample2([u * 4.0, v * 3.0]);
        (self.river_level + n * self.river_bed_var).clamp(0.0, 1.0)
    }
}