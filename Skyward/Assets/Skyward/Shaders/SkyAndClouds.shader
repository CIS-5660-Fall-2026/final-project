// Skyward - procedural sky + volumetric clouds, drawn by a URP Full Screen Pass Renderer Feature.
//
// Every optimization has a material toggle, so it can be compared against the Milestone 1 brute-force path:
//   _SKY_LUT         sky from the sky-view LUT (single + multiple scattering, Hillaire 2020) and sun transmittance
//                    from the transmittance LUT, instead of a per-pixel single-scattering raymarch
//   _BAKED_WEATHER   weather map sampled from the per-frame baked texture instead of 5 noise octaves per sample
//   _BAKED_NOISE     cloud shape / detail noise sampled from baked tileable 3D textures
//   _CLOUDS_LOWRES   clouds marched at reduced resolution by SkyLUT.compute and upsampled here; requires the three
//                    toggles above, since the compute path always uses them
// LUTs, the weather map and the low-resolution clouds are produced by SkyLUTRenderer.cs + SkyLUT.compute,
// the 3D noise and the blue noise by NoiseBaker.cs. The cloud raymarcher itself lives in SkyClouds.hlsl.
// Per-scene parameters (sun, coverage, wind, time...) are global shader properties set by SkyController.cs.

Shader "Skyward/SkyAndClouds"
{
    Properties
    {
        _SkySteps ("Sky Steps (no LUT)", Range(8, 32)) = 16
        _CloudSteps ("Cloud Steps", Range(16, 128)) = 64
        _LightSteps ("Cloud Light Steps", Range(2, 8)) = 6
        _CloudExtinction ("Cloud Extinction (1/m)", Range(0.001, 0.1)) = 0.02
        _BaseScale ("Cloud Base Noise Scale (m)", Float) = 9000
        _DetailScale ("Cloud Detail Noise Scale (m)", Float) = 1000

        [Header(Optimizations)]
        [Toggle(_SKY_LUT)] _SkyLut ("Use Atmosphere LUTs", Float) = 0
        [Toggle(_BAKED_WEATHER)] _BakedWeather ("Use Baked Weather Map", Float) = 0
        [Toggle(_BAKED_NOISE)] _BakedNoise ("Use Baked Noise", Float) = 0
        [Toggle(_CLOUDS_LOWRES)] _LowResClouds ("Low-Resolution Clouds", Float) = 0
        [NoScaleOffset] _BaseNoise ("Base Noise (3D)", 3D) = "white" {}
        [NoScaleOffset] _DetailNoise ("Detail Noise (3D)", 3D) = "white" {}
        [NoScaleOffset] _BlueNoise ("Blue Noise", 2D) = "gray" {}
    }

    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" }
        ZWrite Off ZTest Always Cull Off Blend Off

        Pass
        {
            Name "SkyAndClouds"

            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma target 4.5
            #pragma shader_feature_local _BAKED_NOISE
            #pragma shader_feature_local _SKY_LUT
            #pragma shader_feature_local _BAKED_WEATHER
            #pragma shader_feature_local _CLOUDS_LOWRES

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "SkyCommon.hlsl"
            #include "SkyClouds.hlsl"

            // Material properties
            float _SkySteps;

            // Low-resolution clouds (SkyLUTRenderer.cs): rgb = scattered light, a = transmittance
            TEXTURE2D(_CloudLowResTex);

            // Global properties set by SkyController.cs
            float3 _SkySunDir;          // unit vector pointing towards the sun
            float  _SkySunIntensity;
            float  _DebugWeather;
            float  _DebugLUTs;
            float  _AerialDistance;     // meters for scene geometry to lose ~63% of its own color to haze, 0 = off
            float  _SkyOvercast;        // 0 = clear sky, 1 = storm: the sky and haze turn darker and grey
            float3 _SkyMoonDir;        // unit vector pointing towards the moon
            float3 _SkyMoonRadiance;    // moon tint * intensity
            float  _SkyStarIntensity;   // already faded out during the day
            float4x4 _SkyStarMatrix;    // world -> rotating star frame

            // ---------------------------------------------------------------------------------
            // Atmosphere
            // ---------------------------------------------------------------------------------
            // Brute-force single-scattering sky radiance along a view ray (Milestone 1 path)
            float3 SkyRadianceRaymarch(float3 ro, float3 rd, out float3 transmittance)
            {
                float tMax = RaySphere(ro, rd, kAtmosphereRadius).y;
                float tGround = RaySphere(ro, rd, kPlanetRadius).x;
                if (tGround > 0.0)
                    tMax = tGround;

                float mu = dot(rd, _SkySunDir);
                float phaseR = RayleighPhase(mu);
                float phaseM = CornetteShanksPhase(mu, kMieG);

                int steps = (int)_SkySteps;
                float dt = tMax / steps;
                float3 radiance = 0.0;
                float3 throughput = 1.0;

                [loop] for (int i = 0; i < steps; i++)
                {
                    float3 pos = ro + rd * ((i + 0.5) * dt);
                    float3 rayleighScat; float mieScat; float3 extinction;
                    SampleAtmosphere(length(pos) - kPlanetRadius, rayleighScat, mieScat, extinction);

                    float3 scattering = (rayleighScat * phaseR + mieScat * phaseM) * LightTransmittanceRaymarch(pos, _SkySunDir);
                    float3 stepTransmittance = exp(-extinction * dt);
                    // Energy-conserving integration over the step (Hillaire 2016)
                    radiance += throughput * (scattering - scattering * stepTransmittance) / max(extinction, 1e-10);
                    throughput *= stepTransmittance;
                }

                transmittance = throughput;
                return radiance * _SkySunIntensity;
            }

            // ro: camera in planet space (at the north pole), rd: view direction above the horizon
            float3 SkyRadiance(float3 ro, float3 rd, out float3 transmittance)
            {
            #if defined(_SKY_LUT)
                transmittance = SampleTransmittanceLUT(ro.y, rd.y);
                float3 sunSky = SAMPLE_TEXTURE2D_LOD(_SkyViewLUT, sampler_LinearClamp, SkyViewDirToUv(rd, _SkySunDir), 0).rgb;
                float3 moonSky = SAMPLE_TEXTURE2D_LOD(_SkyViewMoonLUT, sampler_LinearClamp, SkyViewDirToUv(rd, _SkyMoonDir), 0).rgb;
                return sunSky * _SkySunIntensity + moonSky * _SkyMoonRadiance;
            #else
                return SkyRadianceRaymarch(ro, rd, transmittance);
            #endif
            }

            // Procedural stars: one candidate star per cell of a 3D grid around the unit sphere. The grid lives in a
            // star frame that SkyController rotates with the time of day, so the stars turn with the sky.
            float3 StarField(float3 dir)
            {
                if (_SkyStarIntensity <= 0.0)
                    return 0.0;

                float3 p = mul((float3x3)_SkyStarMatrix, dir) * 250.0;
                float3 cell = floor(p);
                float3 h = SkyHash33(cell + 71.0);
                if (h.x < 0.97)
                    return 0.0;

                // Star position inside the cell, a small soft dot around it
                float3 offset = frac(p) - (0.25 + 0.5 * SkyHash33(cell + 13.0));
                float dot2 = dot(offset, offset);
                float brightness = pow(h.y, 6.0) * 0.6 + 0.02;
                float3 color = lerp(float3(1.0, 0.8, 0.6), float3(0.7, 0.8, 1.0), h.z);
                // ~1-2 pixels wide at 1080p, so stars do not flicker as sub-pixel points
                return color * brightness * exp(-dot2 * 25.0) * _SkyStarIntensity;
            }

            // Full moon: a disk with procedural maria (dark patches) and limb darkening. Unlike the sun disk it is not
            // pushed far into HDR, so it reads as a lit surface instead of a glowing light source.
            float3 MoonDisk(float3 rd)
            {
                const float radius = 0.0085;     // ~0.5 degree, larger than the real moon for readability
                float cosAngle = dot(rd, _SkyMoonDir);
                if (cosAngle < cos(radius * 1.2))
                    return 0.0;

                // 2D coordinates on the disk, in units of the disk radius
                float3 right = normalize(cross(abs(_SkyMoonDir.y) < 0.999 ? float3(0, 1, 0) : float3(1, 0, 0), _SkyMoonDir));
                float3 up = cross(_SkyMoonDir, right);
                float2 uv = float2(dot(rd, right), dot(rd, up)) / radius;
                float r2 = dot(uv, uv);

                float edge = 1.0 - smoothstep(0.9, 1.0, r2);   // antialiased rim
                float limb = 0.6 + 0.4 * sqrt(saturate(1.0 - r2));
                float maria = PerlinFbm(float3(uv * 2.5, 3.7), 4);
                float albedo = lerp(0.55, 1.0, smoothstep(0.4, 0.62, maria));
                return _SkyMoonRadiance * 3.0 * albedo * limb * edge;
            }

            // Heavy weather: a clear-sky LUT stays bright blue/white under a storm deck, so darken and desaturate
            // it (also the haze and the sky that distant clouds fade into, so the horizon doesn't glow white)
            float3 OvercastSky(float3 c)
            {
                float luminance = dot(c, float3(0.2126, 0.7152, 0.0722));
                return lerp(luminance.xxx, c, lerp(1.0, 0.25, _SkyOvercast)) * lerp(1.0, 0.45, _SkyOvercast);
            }

            // Maps a screen uv inside rect (xy = min, zw = max) to [0, 1]
            float2 PanelUv(float2 uv, float4 rect)
            {
                return (uv - rect.xy) / (rect.zw - rect.xy);
            }

            // ---------------------------------------------------------------------------------
            // Fragment
            // ---------------------------------------------------------------------------------
            half4 Frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                float2 uv = input.texcoord;
                float3 color = SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_PointClamp, uv, _BlitMipLevel).rgb;

                float depth = SampleSceneDepth(uv);
            #if UNITY_REVERSED_Z
                bool isSky = depth <= 1e-6;
            #else
                bool isSky = depth >= 1.0 - 1e-6;
            #endif

                // Planet centered below the camera, so the camera always sits at the "north pole"
                float3 planetCenter = float3(_WorldSpaceCameraPos.x, -kPlanetRadius, _WorldSpaceCameraPos.z);
                float3 ro = float3(0.0, kPlanetRadius + max(_WorldSpaceCameraPos.y, 1.0), 0.0);

                if (isSky)
                {
                    float3 worldPos = ComputeWorldSpacePosition(uv, 0.5, UNITY_MATRIX_I_VP);
                    float3 rd = normalize(worldPos - _WorldSpaceCameraPos);

                    // Rays slightly below the horizon (past the ground plane's edge) reuse the horizon color
                    float3 skyDir = normalize(float3(rd.x, max(rd.y, 0.0), rd.z));
                    float3 skyTransmittance;
                    float3 sky = OvercastSky(SkyRadiance(ro, skyDir, skyTransmittance));

                    // Objects beyond the atmosphere: sun and moon disks (~0.5 degree radius) and stars,
                    // dimmed near the horizon by the atmosphere
                    float sunDisk = smoothstep(0.99994, 0.99997, dot(rd, _SkySunDir));
                    float3 space = sunDisk * _SkySunIntensity * 20.0 + MoonDisk(rd) + StarField(skyDir);
                    space *= skyTransmittance;

                #if defined(_CLOUDS_LOWRES)
                    // Marched at reduced resolution without depth, so bilinear upsampling is safe (see SkyLUT.compute)
                    // Small tent filter: four bilinear taps half a low-res texel apart, so a single noisy low-res
                    // pixel no longer upscales into a hard 2x2 dot
                    float2 lowResSize;
                    _CloudLowResTex.GetDimensions(lowResSize.x, lowResSize.y);
                    float2 o = 0.5 / lowResSize;
                    float4 clouds = 0.25 * (SAMPLE_TEXTURE2D_LOD(_CloudLowResTex, sampler_LinearClamp, uv + float2(-o.x, -o.y), 0)
                                          + SAMPLE_TEXTURE2D_LOD(_CloudLowResTex, sampler_LinearClamp, uv + float2( o.x, -o.y), 0)
                                          + SAMPLE_TEXTURE2D_LOD(_CloudLowResTex, sampler_LinearClamp, uv + float2(-o.x,  o.y), 0)
                                          + SAMPLE_TEXTURE2D_LOD(_CloudLowResTex, sampler_LinearClamp, uv + float2( o.x,  o.y), 0));
                #else
                    float4 clouds = MarchClouds(ro, rd, planetCenter, BlueNoise((uint2)input.positionCS.xy));
                #endif
                    // Fade distant clouds into the sky as a cheap stand-in for aerial perspective.
                    // The fade only applies to the atmosphere in front of the clouds: anything beyond the atmosphere
                    // is always behind the clouds, so it is blocked by their full transmittance (no stars through
                    // distant clouds).
                    // The fade follows the weather's haze distance (clouds stay visible ~3x farther than the ground,
                    // being above most of the haze): in a storm (4 km visibility) distant clouds dissolve into the
                    // murk as they would in reality, which also hides the sparse sampling of thin clouds near the
                    // horizon that showed as flickering speckles. Clear weather keeps the original 33 km fade.
                    float fadeRate = _AerialDistance > 0.0 ? max(3e-5, 1.0 / (3.0 * _AerialDistance)) : 3e-5;
                    float fade = exp(-CloudEntryDistance(ro, rd) * fadeRate);
                    color = sky * lerp(1.0, clouds.a, fade) + clouds.rgb * fade + space * clouds.a;
                }
            #if defined(_SKY_LUT)
                else if (_AerialDistance > 0.0)
                {
                    // Cheap aerial perspective on scene geometry: blend towards the sky color seen in the same
                    // direction (at or above the horizon) as the distance grows, so far mountains fade into haze.
                    float3 worldPos = ComputeWorldSpacePosition(uv, depth, UNITY_MATRIX_I_VP);
                    float3 toPoint = worldPos - _WorldSpaceCameraPos;
                    float dist = length(toPoint);
                    float3 hazeDir = normalize(float3(toPoint.x, max(toPoint.y, 0.0), toPoint.z));
                    float3 unusedTransmittance;
                    // Under a storm deck the air near the ground is in the clouds' shadow: darker than the open sky
                    float3 hazeColor = OvercastSky(SkyRadiance(ro, hazeDir, unusedTransmittance)) * lerp(1.0, 0.55, _SkyOvercast);
                    float visibility = exp(-dist / _AerialDistance);
                    color = color * visibility + hazeColor * (1.0 - visibility);
                }
            #endif

                // Debug: weather map around the camera (+-30 km) in the bottom-right corner, clear of the HUD panel
                const float4 weatherRect = float4(0.72, 0.02, 0.98, 0.26);
                if (_DebugWeather > 0.5 && all(uv >= weatherRect.xy) && all(uv <= weatherRect.zw))
                {
                    float2 xz = _WorldSpaceCameraPos.xz + (PanelUv(uv, weatherRect) - 0.5) * 60000.0;
                    // red = coverage, green = cloud type, blue = density
                    float3 weather = WeatherMap(xz);
                    color = float3(weather.x, weather.y * 0.6, weather.z * 0.6);
                }

                // Debug: atmosphere LUTs in the top-right corner (sky-view and multi-scattering are scaled by the
                // sun intensity so they show at the same brightness as the sky; transmittance is shown as is)
                if (_DebugLUTs > 0.5)
                {
                    const float4 skyViewRect = float4(0.68, 0.70, 0.98, 0.96);
                    const float4 transmittanceRect = float4(0.68, 0.53, 0.98, 0.66);
                    const float4 multiScatRect = float4(0.68, 0.28, 0.78, 0.49);
                    if (all(uv >= skyViewRect.xy) && all(uv <= skyViewRect.zw))
                        color = SAMPLE_TEXTURE2D_LOD(_SkyViewLUT, sampler_LinearClamp, PanelUv(uv, skyViewRect), 0).rgb * _SkySunIntensity;
                    else if (all(uv >= transmittanceRect.xy) && all(uv <= transmittanceRect.zw))
                        color = SAMPLE_TEXTURE2D_LOD(_TransmittanceLUT, sampler_LinearClamp, PanelUv(uv, transmittanceRect), 0).rgb;
                    else if (all(uv >= multiScatRect.xy) && all(uv <= multiScatRect.zw))
                        color = SAMPLE_TEXTURE2D_LOD(_MultiScatteringLUT, sampler_LinearClamp, PanelUv(uv, multiScatRect), 0).rgb * _SkySunIntensity;
                }

                return half4(color, 1.0);
            }
            ENDHLSL
        }
    }
}
