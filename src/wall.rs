use bevy::asset::RenderAssetUsages;
use bevy::mesh::{Indices, PrimitiveTopology};
use bevy::prelude::*;
use noise_functions::{Noise, Value};

use crate::spline::build_curve;

pub const DEFAULT_WALL_HEIGHT: f32 = 4.;
const COLUMNS_PER_POINT: usize = 2;
const ROW_HEIGHT: f32 = 0.5;
const WALL_THICKNESS: f32 = 0.4;
const RANDOM_THICKNESS: f32 = 0.8;
const BRICK_RANDOM_OFFSET: f32 = 0.4;
const BRICK_RANDOM_ROTATION: f32 = 0.02;
const BRICK_GAP: f32 = 0.02;
const BEVEL: f32 = 0.04;
const MERLONS: bool = true;
const MERLON_RATIO: usize = 2;
const WORLD_HEIGHT_ROWS: bool = true;

#[derive(Component, Reflect)]
#[reflect(Component)]
pub struct Wall {
    pub id: u32,
    pub seed: u32,
    pub control_points: Vec<Vec3>,
    pub height: f32,
}

#[derive(Resource, Default)]
pub struct ActiveWall {
    pub id: Option<Entity>,
}

#[derive(Resource, Default)]
pub struct NextWallId {
    pub id: u32,
}

pub struct WallPlugin;

impl Plugin for WallPlugin {
    fn build(&self, app: &mut App) {
        app.init_resource::<ActiveWall>()
            .init_resource::<NextWallId>()
            .register_type::<Wall>()
            .add_systems(Update, build_wall_bricks);
    }
}

fn random_brick_offset(seed: u32, k: usize, row: i32) -> f32 {
    0.5 + Value.seed(seed as i32).sample2([k as f32, row as f32]) * BRICK_RANDOM_OFFSET
}

fn get_brick_points(wall: &Wall) -> Vec<Transform> {
    let Some(curve) = build_curve(&wall.control_points) else {
        return Vec::new();
    };
    let dots: Vec<Vec3> = curve
        .iter_positions(wall.control_points.len() * COLUMNS_PER_POINT)
        .collect();

    let dh = ROW_HEIGHT;
    let last = dots.len() - 1;

    // new noise seed when a new point is drawn
    let seed = wall.seed ^ (wall.control_points.len() as u32).wrapping_mul(0x9E37_79B9);

    let mut out = Vec::new();
    for i in 0..dots.len() {
        let merlon = (MERLONS && i % (MERLON_RATIO + 1) != MERLON_RATIO) as i32;

        let (base, first_row, last_row) = if WORLD_HEIGHT_ROWS {
            // brick rows at fixed world space heights
            let ground = dots[i.max(1) - 1].y.min(dots[i].y).min(dots[(i + 1).min(last)].y);
            let first_row = (ground / dh).floor() as i32;
            let last_row = ((((dots[i].y + wall.height) / dh).round() as i32) + merlon).max(first_row + 1);
            (0., first_row, last_row)
        } else {
            // rows stack on top of terrain per point
            let rows = ((wall.height / dh).round() as i32).max(1) + merlon;
            (dots[i].y, 0, rows)
        };

        for row in first_row..last_row {
            let start = if i == 0 { dots[i] } else { dots[i - 1].lerp(dots[i], random_brick_offset(seed, i - 1, row)) };
            let end = if i == last { dots[i] } else { dots[i].lerp(dots[i + 1], random_brick_offset(seed, i, row)) };

            let span = end - start;
            let flat = Vec3::new(span.x, 0., span.z);
            let length = flat.length();
            let center = start.midpoint(end);

            let y = base + (row as f32 + 0.5) * dh;
            let thick_scale = WALL_THICKNESS * (1.0 + RANDOM_THICKNESS * (random_brick_offset(seed, i, row) - 0.5));
            let yaw = Value.seed((seed as i32).wrapping_add(1)).sample2([i as f32, row as f32]) * BRICK_RANDOM_ROTATION;
            out.push(
                Transform::from_translation(Vec3::new(center.x, y, center.z))
                    .looking_to(Quat::from_rotation_y(yaw) * flat, Vec3::Y)
                    .with_scale(Vec3::new(
                        thick_scale,
                        dh,
                        (length - BRICK_GAP).max(0.01),
                    )),
            );
        }
    }
    out
}

fn beveled_cube(bevel: f32) -> Mesh {
    let half = 0.5;
    let inset = half - bevel;
    let point = |s: Vec3, axis: usize| {
        let mut p = s * inset;
        p[axis] = s[axis] * half;
        p
    };
    let signs = [-1., 1.];

    let mut polys: Vec<Vec<Vec3>> = Vec::new();
    for axis in 0..3 {
        let (u, v) = ((axis + 1) % 3, (axis + 2) % 3);
        for sa in signs {
            let corner = |su: f32, sv: f32| {
                let mut s = Vec3::ZERO;
                s[axis] = sa;
                s[u] = su;
                s[v] = sv;
                point(s, axis)
            };
            polys.push(vec![corner(-1., -1.), corner(1., -1.), corner(1., 1.), corner(-1., 1.)]);

            for su in signs {
                let s = |sv: f32| {
                    let mut s = Vec3::ZERO;
                    s[axis] = sa;
                    s[u] = su;
                    s[v] = sv;
                    s
                };
                polys.push(vec![point(s(-1.), axis), point(s(1.), axis), point(s(1.), u), point(s(-1.), u)]);
            }
        }
    }

    for sx in signs {
        for sy in signs {
            for sz in signs {
                let s = Vec3::new(sx, sy, sz);
                polys.push(vec![point(s, 0), point(s, 1), point(s, 2)]);
            }
        }
    }

    let mut positions: Vec<[f32; 3]> = Vec::new();
    let mut indices: Vec<u32> = Vec::new();
    for mut poly in polys {
        let normal = (poly[1] - poly[0]).cross(poly[2] - poly[0]);
        let center = poly.iter().sum::<Vec3>() / poly.len() as f32;
        if normal.dot(center) < 0. {
            poly.reverse();
        }
        let start = positions.len() as u32;
        positions.extend(poly.iter().map(|p| p.to_array()));
        for k in 1..poly.len() as u32 - 1 {
            indices.extend([start, start + k, start + k + 1]);
        }
    }

    let mut mesh = Mesh::new(PrimitiveTopology::TriangleList, RenderAssetUsages::default());
    mesh.insert_attribute(Mesh::ATTRIBUTE_POSITION, positions);
    mesh.insert_indices(Indices::U32(indices));
    mesh.compute_normals();
    mesh
}

fn build_wall_bricks(
    mut cmds: Commands,
    walls: Query<(Entity, &Wall), Changed<Wall>>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
    mut brick: Local<Option<(Handle<Mesh>, Handle<StandardMaterial>)>>,
) {
    // mesh and material shared by all bricks
    let (cube, material) = brick
        .get_or_insert_with(|| {
            (
                meshes.add(beveled_cube(BEVEL)),
                materials.add(StandardMaterial {
                    base_color: Color::srgb(0.55, 0.55, 0.5),
                    ..default()
                }),
            )
        })
        .clone();

    for (wall_entity, wall) in &walls {
        cmds.entity(wall_entity)
            .despawn_related::<Children>() // remove the old bricks
            .insert_if_new((Transform::default(), Visibility::default())); // lets it act as a parent

        for transform in get_brick_points(wall) {
            cmds.spawn((
                Mesh3d(cube.clone()),
                MeshMaterial3d(material.clone()),
                transform,
                ChildOf(wall_entity),
            ));
        }
    }
}
