struct StarLight {
    position: vec3<f32>,
    radius: f32,
    color: vec3<f32>,
    strength: f32,
}

fn isStar(body: Body, starMass: f32) -> bool {
    return body.mass >= starMass || body.collapseProgress > 0.0;
}

fn starAverageHeat(mass: f32, starMass: f32, explosionMass: f32) -> f32 {
    let progress = clamp(
        (mass - starMass) / (explosionMass - starMass),
        0.0,
        1.0
    );

    return mix(0.20, 0.85, smoothstep(0.35, 1.0, progress));
}

fn starIgnitionColor(seed: u32) -> vec3<f32> {
    let warm = random01(seed ^ 11u) < 0.5;
    let hueRandom = random01(seed ^ 12u);
    let saturationRandom = random01(seed ^ 13u);

    let hueDegrees = select(
        mix(190.0, 240.0, hueRandom),
        mix(5.0, 45.0, hueRandom),
        warm
    );
    let saturation = mix(0.65, 0.95, saturationRandom);

    let hue = hueDegrees / 360.0;
    let phase = fract(vec3<f32>(hue) + vec3<f32>(0.0, 2.0 / 3.0, 1.0 / 3.0));
    let channels = clamp(
        abs(phase * 6.0 - vec3<f32>(3.0)) - vec3<f32>(1.0),
        vec3<f32>(0.0),
        vec3<f32>(1.0)
    );
    let srgb = mix(vec3<f32>(1.0), channels, saturation);

    let low = srgb / 12.92;
    let high = pow(
        (srgb + vec3<f32>(0.055)) / 1.055,
        vec3<f32>(2.4)
    );
    return select(low, high, srgb > vec3<f32>(0.04045));
}

fn starColor(seed: u32, heat: f32) -> vec3<f32> {
    let whiteMix = 0.85 * smoothstep(0.4, 0.9, heat);
    return mix(starIgnitionColor(seed), vec3<f32>(1.0), whiteMix);
}

fn starCollapseGain(t: f32) -> f32 {
    let rise = smoothstep(0.0, 0.7, t);
    let fall = smoothstep(0.7, 1.0, t);
    return 1.0 + rise - 2.0 * fall;
}