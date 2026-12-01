// Skyward - volumetric cloud raymarching, shared by SkyAndClouds.shader (full-resolution path) and
// SkyLUT.compute (low-resolution path). Requires SkyCommon.hlsl.
//
// Optional keywords, same meaning as in SkyAndClouds.shader: _SKY_LUT, _BAKED_WEATHER, _BAKED_NOISE.
// The compute path always defines all three.
//
// Clouds: raymarched spherical shell, Perlin-Worley base + Worley detail (Schneider 2015), Beer-Lambert,
// dual-lobe HG phase, powder and energy-conserving multi-scattering octaves (Wrenninge 2013, Hillaire 2016).

#ifndef SKYWARD_SKY_CLOUDS_INCLUDED
#define SKYWARD_SKY_CLOUDS_INCLUDED

// Material properties (the compute path receives them from SkyLUTRenderer.cs)
float _CloudSteps;
float _LightSteps;
float _CloudExtinction;
float _BaseScale;
float _DetailScale;

// Baked noise (NoiseBaker.cs). The periods must match the baker: one texture repeat = N noise units.
TEXTURE3D(_BaseNoise);   SAMPLER(sampler_BaseNoise);
TEXTURE3D(_DetailNoise); SAMPLER(sampler_DetailNoise);
static const float kBaseNoisePeriod = 4.0;
static const float kDetailNoisePeriod = 2.0;

// 64x64 blue noise (NoiseBaker.cs), used to jitter the start of each ray
TEXTURE2D(_BlueNoise);
static const uint kBlueNoiseSize = 64;

// Baked weather map (SkyLUTRenderer.cs)
TEXTURE2D(_WeatherMapTex);
float4 _WeatherOrigin;      // xy = world xz of the map center, z = map size in meters

// Global properties set by SkyController.cs
float  _SkyTime;            // seconds, drives wind and weather evolution
float  _CloudCoverage;      // 0 = clear, 1 = overcast
float2 _CloudWind;          // m/s in world xz
float  _CloudBottom;        // m above ground
float  _CloudTop;           // m above ground
float  _CloudDensity;
float  _WeatherScale;       // m per weather noise unit
float  _CloudCurl;          // curl-noise warp strength of the weather map
float  _CloudTypeBias;      // shifts the weather map's cloud type: < 0 flatter stratus, > 0 taller cumulonimbus
float  _CloudEvolveTime;    // seconds scaled by the evolution speed: drives forming/dissolving and the detail drift
float  _CloudStylized;      // 1 = toon-shaded clouds (anime style), 0 = physically based
float  _RainAmount;         // 0 = no rain, 1 = heavy rain shafts under storm cells
float3 _SkyCloudLightDir;  // sun or moon, whichever lights the scene more
float3 _SkyCloudLightColor; // its color * intensity, before atmospheric transmittance
float3 _SkyCloudAmbient;

float BlueNoise(uint2 pixel)
{
    return LOAD_TEXTURE2D(_BlueNoise, pixel % kBlueNoiseSize).r;
}

// ---------------------------------------------------------------------------------
// Light transmittance through the atmosphere
// ---------------------------------------------------------------------------------
// Brute-force transmittance from point p (planet space) towards a light direction
float3 LightTransmittanceRaymarch(float3 p, float3 lightDir)
{
    if (RaySphere(p, lightDir, kPlanetRadius).x > 0.0)
        return 0.0;

    const int steps = 8;
    float tTop = RaySphere(p, lightDir, kAtmosphereRadius).y;
    float dt = tTop / steps;
    float3 opticalDepth = 0.0;
    for (int i = 0; i < steps; i++)
    {
        float3 pos = p + lightDir * ((i + 0.5) * dt);
        float3 rs; float ms; float3 ext;
        SampleAtmosphere(length(pos) - kPlanetRadius, rs, ms, ext);
        opticalDepth += ext * dt;
    }
    return exp(-opticalDepth);
}

float3 LightTransmittance(float3 p, float3 lightDir)
{
#if defined(_SKY_LUT)
    return TransmittanceToSun(p, lightDir);
#else
    return LightTransmittanceRaymarch(p, lightDir);
#endif
}

// ---------------------------------------------------------------------------------
// Weather map & cloud density
// ---------------------------------------------------------------------------------
// x = coverage, y = cloud type, z = density
float3 WeatherMap(float2 xz)
{
#if defined(_BAKED_WEATHER)
    float2 uv = (xz - _WeatherOrigin.xy) / _WeatherOrigin.z + 0.5;
    if (any(uv < 0.0) || any(uv > 1.0))
        return 0.0;
    return SAMPLE_TEXTURE2D_LOD(_WeatherMapTex, sampler_LinearClamp, uv, 0).rgb;
#else
    return WeatherMapProcedural(xz, _SkyTime, _CloudWind, _CloudCoverage, _WeatherScale, _CloudCurl, _CloudTypeBias, _CloudEvolveTime);
#endif
}

float HeightGradient(float h, float type)
{
    float top = lerp(0.35, 1.0, type);
    return smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(top * 0.55, top, h));
}

// wp: world position, height: meters above ground. detailWeight scales the detail erosion (1 = full, 0 = none).
float CloudDensity(float3 wp, float height, bool detail, float detailWeight)
{
    float h = saturate((height - _CloudBottom) / (_CloudTop - _CloudBottom));
    float3 weather = WeatherMap(wp.xz);
    float coverage = weather.x;

    // Anvil: a cumulonimbus updraft hits the top of the troposphere and spreads sideways, mostly downwind, into a
    // flat-topped sheet much wider than the cell below. In the top part of the layer, for tall (storm) types, a point
    // is covered if a cell lies upwind of it or close beside it. Four extra weather-map reads, only up there.
    // Baked weather map only: on the procedural path each read is the whole curl-noise weather function, and four
    // more inside the nested raymarch loops made the shader take minutes to compile.
    float anvil = 0.0;
#if defined(_BAKED_WEATHER)
    anvil = smoothstep(0.75, 0.95, weather.y) * smoothstep(0.7, 0.82, h) * (1.0 - smoothstep(0.96, 1.0, h));
    if (anvil > 0.001)
    {
        float spread = 6000.0 * smoothstep(0.7, 1.0, h);
        float2 downwind = normalize(_CloudWind + float2(1e-4, 0.0));
        float2 side = float2(-downwind.y, downwind.x);
        float spreadCoverage = max(max(WeatherMap(wp.xz - downwind * spread).x, WeatherMap(wp.xz - downwind * spread * 0.5).x),
                                   max(WeatherMap(wp.xz + side * spread * 0.4).x, WeatherMap(wp.xz - side * spread * 0.4).x));
        coverage = max(coverage, spreadCoverage * anvil);
    }
#endif
    if (coverage <= 0.001)
        return 0.0;

    float3 p = wp;
    p.xz -= _CloudWind * _SkyTime;
    p.y = height;

    float3 pb = p / _BaseScale;
#if defined(_BAKED_NOISE)
    // R = Perlin fBm, G/B/A = Worley at 4x/8x/16x (see NoiseBake.compute). Following Schneider 2015, the three
    // Worley octaves form an fBm that carves the Perlin noise into clusters of round billows (the "cauliflower"
    // look of cumulus tops). Using only the 4x octave left each cloud one smooth dome.
    float4 baseNoise = SAMPLE_TEXTURE3D_LOD(_BaseNoise, sampler_BaseNoise, pb / kBaseNoisePeriod, 0);
    float worleyFbm = dot(baseNoise.gba, float3(0.625, 0.25, 0.125));
    float perlinWorley = SkyRemap(baseNoise.r, worleyFbm - 1.0, 1.0, 0.0, 1.0);
    float cellNoise = baseNoise.b;
#else
    float worleyFbm = Worley(pb * 4.0) * 0.625 + Worley(pb * 8.0) * 0.25 + Worley(pb * 16.0) * 0.125;
    float perlinWorley = SkyRemap(PerlinFbm(pb, 3), worleyFbm - 1.0, 1.0, 0.0, 1.0);
    float cellNoise = Worley(pb * 8.0);
#endif
    // Cells inside the cloud mass (~1 km, the 8x Worley octave): real decks and big cumulus are not uniformly
    // thick. Seen from below, an overcast stratocumulus deck is a pattern of thick, darker cell centres and thin,
    // brighter seams that sometimes open into small holes. Worley is 1 at cell centres, 0 on the seams.
    float cells = smoothstep(0.15, 0.7, cellNoise);
    // 0.32 (was 0.45 before the carving): carving lowers the noise values by ~0.1-0.2, so the threshold drops with
    // it and every weather preset keeps roughly the cloud amount it was tuned for
    // The cells also thin the shape a little, so under high coverage some seams fall below the threshold: holes
    float base = saturate(SkyRemap(perlinWorley, 0.32, 1.0, 0.0, 1.0)) * lerp(0.7, 1.0, cells);

    // The threshold never drops below 0.1, so even full coverage keeps some gaps and billows
    float threshold = 1.0 - coverage * 0.9;
    float density = saturate(SkyRemap(base * max(HeightGradient(h, weather.y), anvil * 0.9), threshold, 1.0, 0.0, 1.0));
    if (density <= 0.0)
        return 0.0;

    if (detail)
    {
        // The detail drifts slowly through the cloud (billows churning). With strong erosion on the tops a fast drift
        // eats small clouds away within seconds, so it follows the evolution clock instead of real time.
        float3 pd = p / _DetailScale + _CloudEvolveTime * 0.02;
    #if defined(_BAKED_NOISE)
        // R/G/B = Worley at 1x/2x/4x, combined with the same weights as WorleyFbm
        float3 detailNoise = SAMPLE_TEXTURE3D_LOD(_DetailNoise, sampler_DetailNoise, pd / kDetailNoisePeriod, 0).rgb;
        float d = dot(detailNoise, float3(0.625, 0.25, 0.125));
    #else
        float d = WorleyFbm(pd);
    #endif
        // wispy at the bottom, billowy at the top; the top is eroded harder so its billows separate into lumps
        float erosion = lerp(d, 1.0 - d, saturate(h * 4.0)) * lerp(0.4, 0.65, h) * detailWeight;
        density = saturate(SkyRemap(density, erosion, 1.0, 0.0, 1.0));
    }
    // Thick cell centres, thin seams (light leaks through the seams and the centres go darker)
    density *= lerp(0.3, 1.0, cells);
    // Weather-map density channel: some regions thicker and darker, others thinner
    return density * _CloudDensity * lerp(0.7, 1.3, weather.z);
}

// Optical depth towards the light from planet-space point p
// steps may be fewer than _LightSteps (cheaper, shorter reach); the step sizes always follow _LightSteps
float LightOpticalDepth(float3 p, float3 planetCenter, int steps)
{
    float od = 0.0;
    float t = 0.0;
    float stepSize = (_CloudTop - _CloudBottom) / (_LightSteps * 2.0);
    for (int i = 0; i < steps; i++)
    {
        float dt = stepSize * (i + 1);
        t += dt;
        float3 pos = p + _SkyCloudLightDir * (t - 0.5 * dt);
        // The first, shortest step includes the detail noise: small billows then shadow their neighbours, so the
        // crevices on a cloud's top go darker instead of the whole top reading as one flat white surface
        od += CloudDensity(planetCenter + pos, length(pos) - kPlanetRadius, i == 0, 1.0) * dt;
    }
    return od * _CloudExtinction;
}

// ---------------------------------------------------------------------------------
// Raymarch
// ---------------------------------------------------------------------------------
// Distance from the camera to the bottom of the cloud layer along rd, 0 when the ray hits the ground
float CloudEntryDistance(float3 ro, float3 rd)
{
    if (RaySphere(ro, rd, kPlanetRadius).x > 0.0)
        return 0.0;
    return max(RaySphere(ro, rd, kPlanetRadius + _CloudBottom).y, 0.0);
}

// Returns scattered radiance (rgb) and transmittance (a) of the cloud layer alone. Assumes the camera is below it.
// jitter in [0, 1) offsets the samples along the ray, turning banding into noise.
float4 MarchCloudLayer(float3 ro, float3 rd, float3 planetCenter, float jitter)
{
    if (RaySphere(ro, rd, kPlanetRadius).x > 0.0)
        return float4(0, 0, 0, 1);

    float tStart = CloudEntryDistance(ro, rd);
    float tEnd = RaySphere(ro, rd, kPlanetRadius + _CloudTop).y;
    if (tEnd <= tStart)
        return float4(0, 0, 0, 1);
    tEnd = min(tEnd, tStart + 40000.0);

    // Two step sizes (Schneider 2015). Clouds are nearly opaque (a 250 m step through a dense storm cell has an
    // optical depth of ~10), so a pixel's color comes almost entirely from where its ray first meets the cloud.
    // With coarse jittered steps that point lands anywhere within hundreds of meters, much larger than the ~100 m
    // detail, so neighbouring pixels pick unrelated detail: visible grain, worst in thick storm layers. So: cheap
    // coarse steps (base shape only) through empty air; on hitting a cloud, back up one step and march it finely
    // with full detail; after ~0.5 km of empty fine steps, return to coarse steps. Opaque clouds end the ray within
    // a few fine steps, so the extra cost is small.
    int coarseSteps = (int)clamp(ceil((tEnd - tStart) / 250.0), _CloudSteps, 128.0);
    float dtCoarse = (tEnd - tStart) / coarseSteps;

    // Lit by the sun during the day and by the moon at night (chosen by SkyController)
    float3 sunRadiance = LightTransmittance(ro + rd * tStart, _SkyCloudLightDir) * _SkyCloudLightColor;
    float mu = dot(rd, _SkyCloudLightDir);

    float3 scattered = 0.0;
    float transmittance = 1.0;
    float litSum = 0.0, heightSum = 0.0, weightSum = 0.0;   // toon mode only

    // The coarse probe is NOT jittered: with a random start per pixel, whether a probe happened to land inside a
    // small, thin cloud near the horizon was random per pixel, so such clouds broke into flickering speckles.
    // Unjittered, neighbouring pixels probe the same distances and see a thin cloud together. The fine steps that
    // actually integrate the cloud stay jittered (below), so banding is still turned into fine noise there.
    float t = tStart;
    bool fine = false;
    int emptyFineSteps = 0;
    float lastSigma = 1.0;      // "dense" at cloud entry, so the surface is resolved with the smallest steps
    int litSamples = 0;
    [loop] for (int i = 0; i < 256 && t < tEnd; i++)
    {
        float3 pos = ro + rd * t;
        float height = length(pos) - kPlanetRadius;
        float3 wp = planetCenter + pos;
        // Fine steps cover ~0.4 optical depth at the last density: small in dense cores (where a coarse jittered
        // step showed as grain), long through thin cloud (where a tall storm layer spent most of its samples, the
        // pass grew from ~0.2 to ~2 ms). Never below 60 m, growing with distance where detail is faded out anyway.
        float dtMin = max(60.0, t * 0.004);
        float dtFine = clamp(0.4 / max(lastSigma, 1e-6), dtMin, dtCoarse);

        if (!fine)
        {
            // Base shape only: erosion only removes density, so this never misses a cloud
            if (CloudDensity(wp, height, false, 0.0) <= 0.001)
            {
                t += dtCoarse;
                continue;
            }
            fine = true;
            emptyFineSteps = 0;
            lastSigma = 1.0;
            dtFine = dtMin;
            t = max(t - dtCoarse, tStart) + jitter * dtFine;
            continue;
        }

        // The noise textures have no mipmaps, so beyond ~15 km one pixel covers many detail cells and the detail
        // aliases into sparkles. Fade it out with distance; far away only the base shape is visible anyway.
        // (6-20 km: from 15-35 km, the detail still ran at ~75% around 20 km, where its billows are already smaller
        // than a half-res pixel and showed as salt-and-pepper inside mid-distance clouds)
        float detailWeight = 1.0 - smoothstep(6000.0, 20000.0, t);
        float density = CloudDensity(wp, height, true, detailWeight);
        float dt = dtFine;
        t += dtFine;
        if (density <= 0.001)
        {
            if (++emptyFineSteps >= 8)
                fine = false;
            continue;
        }
        emptyFineSteps = 0;

        float sigma = density * _CloudExtinction;
        // Once most of the view is already blocked, later samples barely show: light them with half the steps
        int lightSteps = transmittance > 0.4 ? (int)_LightSteps : max(2, (int)(_LightSteps * 0.5));
        float lightOD = LightOpticalDepth(pos, planetCenter, lightSteps);
        lastSigma = sigma;

        // Multi-scattering octaves (Wrenninge 2013): attenuation, extinction and eccentricity decay
        float sunScatter = 0.0;
        float a = 1.0, b = 1.0, c = 1.0;
        [unroll] for (int o = 0; o < 3; o++)
        {
            float phase = lerp(HenyeyGreenstein(mu, 0.75 * c), HenyeyGreenstein(mu, -0.2 * c), 0.35);
            sunScatter += a * exp(-lightOD * b) * phase;
            // a <= b keeps the octave sum energy conserving (Hillaire 2016)
            a *= 0.5; b *= 0.5; c *= 0.5;
        }
        float powder = 1.0 - exp(-density * 2.0);
        float hNorm = saturate((height - _CloudBottom) / (_CloudTop - _CloudBottom));
        // Sky light reaches the outer, thin parts of a cloud more easily than its dense core (cheap ambient occlusion)
        float3 ambient = _SkyCloudAmbient * lerp(0.5, 1.0, hNorm) * lerp(1.0, 0.6, saturate(density * 2.0));

        float3 lighting = sunRadiance * sunScatter * lerp(0.5, 1.0, powder) + ambient;
        float3 source = lighting * sigma;
        float stepTransmittance = exp(-sigma * dt);
        float weight = transmittance * (1.0 - stepTransmittance);
        scattered += transmittance * (source - source * stepTransmittance) / sigma;
        // Toon mode: average light reaching the visible part of the cloud along this ray
        litSum += weight * exp(-lightOD * 2.5);
        heightSum += weight * hNorm;
        weightSum += weight;
        transmittance *= stepTransmittance;

        // 2% left is invisible after compositing; 64 lit samples bound the worst case (long paths through thin cloud)
        if (transmittance < 0.02 || ++litSamples >= 64)
            break;
    }

    if (_CloudStylized > 0.5 && weightSum > 1e-4)
    {
        // Toon shading (anime style), same density field. Quantizing each jittered sample turned the noise into
        // speckles, so the bands are applied once per pixel to the ray's average light instead: flat tones between
        // a cool shadow color and the sun color, a bright rim on thin edges facing the light, and a sharpened
        // opacity for crisp silhouettes.
        // Anime clouds read mostly by height (white tops, blue-grey undersides), so the light reaching the cloud
        // is combined with the height of the visible part before it is snapped to three tones
        float lit = litSum / weightSum;
        float heightCue = heightSum / weightSum;
        float shade = saturate(lit * 0.5 + heightCue * 1.1 - 0.15);
        float tone = smoothstep(0.30, 0.36, shade) * 0.5 + smoothstep(0.58, 0.64, shade) * 0.5;
        float3 litColor = sunRadiance * 0.085;
        float3 shadowColor = _SkyCloudAmbient + litColor * 0.3;
        float opacity = 1.0 - transmittance;
        float rim = (1.0 - smoothstep(0.35, 0.8, opacity)) * saturate(mu * 0.5 + 0.5);
        float alpha = smoothstep(0.08, 0.35, opacity);
        float3 color = lerp(shadowColor, litColor, tone) + litColor * rim * 0.6;
        return float4(color * alpha, 1.0 - alpha);
    }
    return float4(scattered, transmittance);
}

// ---------------------------------------------------------------------------------
// Rain shafts
// ---------------------------------------------------------------------------------
// Grey curtains between the ground and the cloud base, under cells that are covered, of a tall (storm) type and
// thick. Real storms are recognised by these as much as by the clouds. Vertically stretched noise that slowly falls
// gives the streaks. Only the part of the ray below the cloud base is marched (12 samples, up to 30 km).
float4 MarchRain(float3 ro, float3 rd, float3 planetCenter, float jitter, float tCloud)
{
    if (_RainAmount <= 0.001 || tCloud <= 0.0)
        return float4(0, 0, 0, 1);

    const int steps = 12;
    float tEnd = min(tCloud, 30000.0);
    float dt = tEnd / steps;
    // Rain is lit mostly by the grey light under the deck, plus a little sun
    float3 light = _SkyCloudAmbient * 0.7 + LightTransmittance(ro, _SkyCloudLightDir) * _SkyCloudLightColor * 0.01;

    float3 scattered = 0.0;
    float transmittance = 1.0;
    [loop] for (int i = 0; i < steps; i++)
    {
        float t = (i + jitter) * dt;
        float3 pos = ro + rd * t;
        float height = length(pos) - kPlanetRadius;
        float3 wp = planetCenter + pos;

        float3 weather = WeatherMap(wp.xz);
        float cell = weather.x * smoothstep(0.55, 0.9, weather.y) * lerp(0.5, 1.0, weather.z);
        if (cell <= 0.001)
            continue;

        // Streaks: 1.8 km wide and 9 km tall noise features, drifting with the wind and falling slowly
        float3 q = float3((wp.x - _CloudWind.x * _SkyTime) / 1800.0, height / 9000.0 + _SkyTime * 0.03,
                          (wp.z - _CloudWind.y * _SkyTime) / 1800.0);
    #if defined(_BAKED_NOISE)
        float streak = SAMPLE_TEXTURE3D_LOD(_BaseNoise, sampler_BaseNoise, q / kBaseNoisePeriod, 0).r;
    #else
        float streak = PerlinFbm(q, 2);
    #endif
        float shaft = smoothstep(0.4, 0.75, streak);
        // Thins out over the lowest 150 m, where the rain meets the ground haze
        float sigma = _RainAmount * cell * shaft * 1.5e-4 * smoothstep(0.0, 150.0, height);
        if (sigma <= 1e-8)
            continue;

        float3 source = light * sigma;
        float stepTransmittance = exp(-sigma * dt);
        scattered += transmittance * (source - source * stepTransmittance) / sigma;
        transmittance *= stepTransmittance;
    }
    return float4(scattered, transmittance);
}

// Clouds plus the rain in front of them (the rain hangs below the cloud base, so it is always nearer)
float4 MarchClouds(float3 ro, float3 rd, float3 planetCenter, float jitter)
{
    float4 clouds = MarchCloudLayer(ro, rd, planetCenter, jitter);
    float4 rain = MarchRain(ro, rd, planetCenter, jitter, CloudEntryDistance(ro, rd));
    return float4(rain.rgb + rain.a * clouds.rgb, rain.a * clouds.a);
}

#endif // SKYWARD_SKY_CLOUDS_INCLUDED
