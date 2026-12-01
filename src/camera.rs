use bevy::light::atmosphere::ScatteringMedium;
use bevy::light::{
    Atmosphere, AtmosphereEnvironmentMapLight, CascadeShadowConfigBuilder,
    DirectionalLightShadowMap, SunDisk,
};
use bevy::pbr::{AtmosphereSettings, ScreenSpaceAmbientOcclusion};
use bevy::post_process::dof::DepthOfField;
use bevy::prelude::*;
use bevy_panorbit_camera::*;

pub struct CameraPlugin;

impl Plugin for CameraPlugin {
    fn build(&self, app: &mut App) {
        app.add_plugins(PanOrbitCameraPlugin)
            .insert_resource(GlobalAmbientLight {
                brightness: 000.0,
                ..default()
            })
            .insert_resource(DirectionalLightShadowMap { size: 4096 })
            .add_systems(Startup, setup_camera);
    }
}

fn setup_camera(mut cmds: Commands, mut mediums: ResMut<Assets<ScatteringMedium>>) {
    cmds.spawn((
        Name::new("Atmosphere"),
        Atmosphere::earth(mediums.add(ScatteringMedium::default())),
    ));

    cmds.spawn((
        Name::new("Main Camera"),
        Camera3d::default(),
        AtmosphereSettings::default(),
        AtmosphereEnvironmentMapLight {
            intensity: 1.75,
            ..default()
        },
        ScreenSpaceAmbientOcclusion {
            radius: 2.0,
            constant_object_thickness: 1.0,
            ..default()
        },
        Msaa::Off,
        PanOrbitCamera {
            button_orbit: MouseButton::Right,
            button_pan: MouseButton::Middle,
            ..default()
        },
        Transform::from_xyz(0., 5., 10.).looking_at(Vec3::ZERO, Vec3::Y),
    ));

    cmds.spawn((
        Name::new("Light"),
        DirectionalLight {
            illuminance: 6000.0,
            shadow_maps_enabled: true,
            ..default()
        },
        SunDisk {
            angular_size: 0.1,
            intensity: 1.0,
        },
        CascadeShadowConfigBuilder {
            first_cascade_far_bound: 40.0,
            maximum_distance: 200.0,
            ..default()
        }
        .build(),
        Transform::from_xyz(4., 10., 4.).looking_at(Vec3::ZERO, Vec3::Y),
    ));
}
