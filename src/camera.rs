use bevy::light::atmosphere::ScatteringMedium;
use bevy::light::{
    Atmosphere, AtmosphereEnvironmentMapLight, CascadeShadowConfigBuilder,
    DirectionalLightShadowMap, SunDisk,
};
use bevy::pbr::{AtmosphereSettings, ScreenSpaceAmbientOcclusion};
use bevy::post_process::dof::{DepthOfField, DepthOfFieldMode};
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
            .add_systems(Startup, setup_camera)
            .add_systems(PostUpdate, focus_on_target.after(PanOrbitCameraSystemSet));
    }
}

fn focus_on_target(mut cams: Query<(&PanOrbitCamera, &mut DepthOfField)>) {
    for (orbit, mut dof) in &mut cams {
        if let Some(radius) = orbit.radius {
            dof.focal_distance = radius;
        }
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
        Projection::from(PerspectiveProjection {
            fov: 30f32.to_radians(),
            ..default()
        }),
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
        DepthOfField {
            focal_distance: 11.0,
            aperture_f_stops: 0.04,
            mode: DepthOfFieldMode::Bokeh,
            ..default()
        },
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
