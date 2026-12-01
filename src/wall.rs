use bevy::asset::RenderAssetUsages;
use bevy::mesh::{Indices, PrimitiveTopology};
use bevy::prelude::*;
use bevy_inspector_egui::bevy_egui::{EguiContexts, EguiPrimaryContextPass, egui};
use noise_functions::{Noise, Value};

use crate::spline::build_curve;

#[derive(Resource, Reflect, Clone)]
pub struct WallSettings {
    pub wall_height: f32,
    pub column_density: usize,
    pub row_height: f32,
    pub thickness: f32,
    pub random_thickness: f32,
    pub brick_offset: f32,
    pub brick_rotation: f32,
    pub brick_gap: f32,
    pub brick_bevel: f32,
    pub brick_color: [u8; 3], // sRGB
    pub merlons: bool,
    pub merlon_ratio: usize,
    pub world_height_rows: bool
}

impl Default for WallSettings {
    fn default() -> Self {
        Self {
            wall_height: 4.,
            column_density: 2,
            row_height: 0.5,
            thickness: 0.4,
            random_thickness: 0.8,
            brick_offset: 0.4,
            brick_rotation: 0.02,
            brick_gap: 0.02,
            brick_bevel: 0.05,
            brick_color: [140, 140, 128],
            merlons: true,
            merlon_ratio: 2,
            world_height_rows: true,
        }
    }
}

#[derive(Component, Reflect)]
#[reflect(Component)]
pub struct Wall {
    pub id: u32,
    pub seed: u32,
    pub control_points: Vec<Vec3>,
    pub settings: WallSettings,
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
            .init_resource::<WallSettings>()
            .register_type::<Wall>()
            .add_systems(Update, build_wall_bricks)
            .add_systems(EguiPrimaryContextPass, wall_settings_ui);
    }
}

fn random_brick_offset(seed: u32, k: usize, row: i32, amount: f32) -> f32 {
    0.5 + Value.seed(seed as i32).sample2([k as f32, row as f32]) * amount
}

fn get_brick_points(wall: &Wall) -> Vec<Transform> {
    let s = &wall.settings;
    let Some(curve) = build_curve(&wall.control_points) else {
        return Vec::new();
    };
    let dots: Vec<Vec3> = curve
        .iter_positions(wall.control_points.len() * s.column_density)
        .collect();

    let dh = s.row_height;
    let last = dots.len() - 1;

    // new noise seed when a new point is drawn
    let seed = wall.seed ^ (wall.control_points.len() as u32).wrapping_mul(0x9E37_79B9);

    let mut out = Vec::new();
    for i in 0..dots.len() {
        let merlon = (s.merlons && i % (s.merlon_ratio + 1) != s.merlon_ratio) as i32;

        let (base, first_row, last_row) = if s.world_height_rows {
            // brick rows at fixed world space heights
            let ground = dots[i.max(1) - 1].y.min(dots[i].y).min(dots[(i + 1).min(last)].y);
            let first_row = (ground / dh).floor() as i32;
            let last_row = ((((dots[i].y + s.wall_height) / dh).round() as i32) + merlon).max(first_row + 1);
            (0., first_row, last_row)
        } else {
            // rows stack on top of terrain per point
            let rows = ((s.wall_height / dh).round() as i32).max(1) + merlon;
            (dots[i].y, 0, rows)
        };

        for row in first_row..last_row {
            let start = if i == 0 { dots[i] } else { dots[i - 1].lerp(dots[i], random_brick_offset(seed, i - 1, row, s.brick_offset)) };
            let end = if i == last { dots[i] } else { dots[i].lerp(dots[i + 1], random_brick_offset(seed, i, row, s.brick_offset)) };

            let span = end - start;
            let flat = Vec3::new(span.x, 0., span.z);
            let length = flat.length();
            let center = start.midpoint(end);

            let y = base + (row as f32 + 0.5) * dh;
            let thick_scale = s.thickness * (1.0 + s.random_thickness * (random_brick_offset(seed, i, row, s.brick_offset) - 0.5));
            let yaw = Value.seed((seed as i32).wrapping_add(1)).sample2([i as f32, row as f32]) * s.brick_rotation;
            out.push(
                Transform::from_translation(Vec3::new(center.x, y, center.z))
                    .looking_to(Quat::from_rotation_y(yaw) * flat, Vec3::Y)
                    .with_scale(Vec3::new(
                        thick_scale,
                        dh,
                        (length - s.brick_gap).max(0.01),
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

const BRICK_COLORS: usize = 5;
const BRICK_LIGHTNESS_VARIATION: f32 = 0.08;
const BRICK_HUE_VARIATION: f32 = 4.0;

fn brick_palette(seed: u32, [r, g, b]: [u8; 3]) -> Vec<Color> {
    let base = Oklcha::from(Color::srgb_u8(r, g, b));
    (0..BRICK_COLORS)
        .map(|k| {
            let random = |axis: f32| Value.seed(seed as i32).sample2([k as f32, axis]);
            let mut color = base;
            color.lightness = (color.lightness + random(0.) * BRICK_LIGHTNESS_VARIATION).clamp(0., 1.);
            color.hue = (color.hue + random(1.) * BRICK_HUE_VARIATION).rem_euclid(360.);
            color.into()
        })
        .collect()
}

#[derive(Component)]
struct BrickAssets {
    mesh: Handle<Mesh>,
    materials: Vec<Handle<StandardMaterial>>,
}

fn build_wall_bricks(
    mut cmds: Commands,
    walls: Query<(Entity, &Wall, Option<&BrickAssets>), Changed<Wall>>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
) {
    for (wall_entity, wall, assets) in &walls {
        let (mesh, palette) = match assets {
            Some(a) => (a.mesh.clone(), a.materials.clone()),
            None => {
                let mesh = meshes.add(beveled_cube(wall.settings.brick_bevel));
                let palette: Vec<_> = brick_palette(wall.seed, wall.settings.brick_color)
                    .into_iter()
                    .map(|color| materials.add(StandardMaterial { base_color: color, ..default() }))
                    .collect();
                cmds.entity(wall_entity).insert(BrickAssets {
                    mesh: mesh.clone(),
                    materials: palette.clone(),
                });
                (mesh, palette)
            }
        };

        cmds.entity(wall_entity)
            .despawn_related::<Children>() // remove the old bricks
            .insert_if_new((Transform::default(), Visibility::default())); // lets it act as a parent

        for (j, transform) in get_brick_points(wall).into_iter().enumerate() {
            // random shade per brick
            let pick = Value.seed(wall.seed as i32).sample2([j as f32, 2.]) * 0.5 + 0.5; // 0..1
            let material = &palette[((pick * palette.len() as f32) as usize).min(palette.len() - 1)];
            cmds.spawn((
                Mesh3d(mesh.clone()),
                MeshMaterial3d(material.clone()),
                transform,
                ChildOf(wall_entity),
            ));
        }
    }
}

fn wall_settings_ui(mut contexts: EguiContexts, mut settings: ResMut<WallSettings>) -> Result {
    let s = &mut *settings;
    egui::Window::new("Tinier Glade").show(contexts.ctx_mut()?, |ui| {
        ui.add(egui::Slider::new(&mut s.wall_height, 0.5..=20.0).text("Height"));
        ui.add(egui::Slider::new(&mut s.column_density, 1..=8).text("Column Density"));
        ui.add(egui::Slider::new(&mut s.row_height, 0.1..=2.0).text("Row Height"));
        ui.add(egui::Slider::new(&mut s.thickness, 0.1..=2.0).text("Thickness"));
        ui.add(egui::Slider::new(&mut s.random_thickness, 0.0..=2.0).text("Thickness Variation"));
        ui.add(egui::Slider::new(&mut s.brick_offset, 0.0..=0.5).text("Brick Offset"));
        ui.add(egui::Slider::new(&mut s.brick_rotation, 0.0..=0.3).text("Brick Rotation"));
        ui.add(egui::Slider::new(&mut s.brick_gap, 0.0..=0.2).text("Brick Gap"));
        ui.add(egui::Slider::new(&mut s.brick_bevel, 0.01..=0.2).text("Brick Bevel"));
        ui.horizontal(|ui| {
            ui.color_edit_button_srgb(&mut s.brick_color);
            ui.label("Wall Color");
        });
        ui.checkbox(&mut s.merlons, "Merlons");
        ui.add(egui::Slider::new(&mut s.merlon_ratio, 1..=6).text("Merlon Ratio"));
        ui.checkbox(&mut s.world_height_rows, "World Row Height");
    });
    Ok(())
}
