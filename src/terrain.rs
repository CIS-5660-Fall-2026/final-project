use bevy::mesh::VertexAttributeValues;
use bevy::prelude::*;
use bevy::pbr::{ExtendedMaterial, MaterialExtension, MaterialPlugin};
use bevy::render::render_resource::{AsBindGroup, ShaderType};
use bevy::shader::ShaderRef;

use crate::biome::Mountain;

use std::f32::consts::PI;

#[derive(Component)]
pub struct Ground;

#[derive(Resource)]
pub struct Terrain {
    noise: Mountain,
    scale: f32,
    subdivisions: u32
}

impl Default for Terrain {
    fn default() -> Self {
        Terrain {
            noise: Mountain::default(),
            scale: 100.0,
            subdivisions: 1024,
        }
    }
}

impl Terrain {
    pub fn height_at(&self, x: f32, z: f32) -> f32 {
        self.noise.height(x, z)
    }

    pub fn height_range(&self) -> Vec2 {
        self.noise.height_range()
    }
}

pub struct TerrainPlugin;

impl Plugin for TerrainPlugin {
    fn build(&self, app: &mut App) {
        app.init_resource::<Terrain>()
            .add_systems(Startup, generate_terrain)
            .add_systems(Update, draw_grid)
            .add_plugins(MaterialPlugin::<TerrainMaterial>::default());
    }
}

fn generate_terrain(
    mut cmds: Commands,
    mut meshes: ResMut<Assets<Mesh>>,
    mut materials: ResMut<Assets<TerrainMaterial>>,
    terrain: Res<Terrain>,
) {
    // Generate ground mesh
    let mut ground = Plane3d::default()
        .mesh()
        .size(terrain.scale, terrain.scale)
        .subdivisions(terrain.subdivisions)
        .build();
    if let Some(VertexAttributeValues::Float32x3(positions)) =
        ground.attribute_mut(Mesh::ATTRIBUTE_POSITION)
    {
        for pos in positions.iter_mut() {
            pos[1] = terrain.height_at(pos[0], pos[2]);
        }

        // DEBUG
        let ys: Vec<f32> = positions.iter().map(|p| p[1]).collect();
        println!("TERRAIN min {:?} max {:?}",
         ys.iter().cloned().fold(f32::INFINITY, f32::min),
         ys.iter().cloned().fold(f32::NEG_INFINITY, f32::max));
    }
    ground.compute_normals();

    // Spawn ground
    cmds.spawn((
        Name::new("Ground"),
        Ground, // Tag
        Mesh3d(meshes.add(ground)),
        MeshMaterial3d(materials.add(TerrainMaterial {
            base: StandardMaterial {
                base_color: Color::srgba(1.0, 0.0, 1.0, 1.0),
                perceptual_roughness: 0.5,
                metallic: 0.0,
                reflectance: 0.0,
                ..default()
            }, 
            extension: TerrainExtMaterial {
                params: TerrainParams {
                    line_freq: 4.0,
                    line_width_px: 2.5,
                    height_range: terrain.height_range(),
                },
            }
        })),
    ));
}

fn draw_grid(mut gizmos: Gizmos) {
    gizmos.grid(
        Isometry3d::new(Vec3::new(0., 0.1, 0.), Quat::from_rotation_x(PI / 2.)),
        UVec2::new(32, 32),
        Vec2::splat(1.),
        Color::srgba(1., 0.5, 0., 0.5),
    );
}

pub fn ground_hit(ray: Ray3d, ray_cast: &mut MeshRayCast, ground: Entity) -> Option<Vec3> {
    let filter = &|e: Entity| e == ground;
    let settings = MeshRayCastSettings::default().with_filter(filter);
    ray_cast
        .cast_ray(ray, &settings)
        .first()
        .map(|(_, hit)| hit.point)
}

// ===============================
// SHADER SETUP
// ===============================
#[derive(Asset, AsBindGroup, TypePath, Debug, Clone)]
pub struct TerrainExtMaterial {
    #[uniform(100)]
    pub params: TerrainParams,
}

#[derive(ShaderType, Debug, Clone)]
pub struct TerrainParams {
    pub line_freq: f32,
    pub line_width_px: f32,
    pub height_range: Vec2,
}

impl MaterialExtension for TerrainExtMaterial {
    fn fragment_shader() -> ShaderRef {
        "shaders/terrain_frag.wesl".into()
    }
}

pub type TerrainMaterial = ExtendedMaterial<StandardMaterial, TerrainExtMaterial>;