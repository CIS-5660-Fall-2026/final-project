Shader "CIS5660/Block Water"
{
    Properties
    {
        [MainTexture] _MainTex ("Block Atlas", 2D) = "white" {}
        _DeepColor ("Deep Color", Color) = (0.02, 0.18, 0.35, 1.0)
        _ShallowColor ("Shallow Color", Color) = (0.05, 0.55, 0.75, 1.0)
        _SkyTint ("Sky Tint", Color) = (0.55, 0.72, 0.86, 1.0)
        _Opacity ("Overhead Opacity", Range(0.0, 1.0)) = 0.22
        _GrazingOpacity ("Grazing Opacity", Range(0.0, 1.0)) = 0.68
        _WaveScale ("Wave Scale", Float) = 0.18
        _WaveSpeed ("Wave Speed", Float) = 1.2
        _WaveStrength ("Wave Strength", Range(0.0, 1.0)) = 0.18
    }

    SubShader
    {
        Tags
        {
            "RenderPipeline" = "UniversalPipeline"
            "Queue" = "Transparent"
            "RenderType" = "Transparent"
        }

        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Back

        Pass
        {
            Name "WaterForward"
            Tags { "LightMode" = "UniversalForwardOnly" }

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex VertexProgram
            #pragma fragment FragmentProgram
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Assets/Shaders/BlockAtlasMip.hlsl"

            struct VertexInput
            {
                float4 position : POSITION;
                float3 normal : NORMAL;
            };

            struct FragmentInput
            {
                float4 position : SV_POSITION;
                float3 worldPosition : TEXCOORD0;
                float3 worldNormal : TEXCOORD1;
            };

            TEXTURE2D(_MainTex);
            SAMPLER(sampler_MainTex);

            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_TexelSize;
                float4 _DeepColor;
                float4 _ShallowColor;
                float4 _SkyTint;
                float _Opacity;
                float _GrazingOpacity;
                float _WaveScale;
                float _WaveSpeed;
                float _WaveStrength;
            CBUFFER_END

            FragmentInput VertexProgram(VertexInput input)
            {
                FragmentInput output;
                output.worldPosition = TransformObjectToWorld(input.position.xyz);
                output.position = TransformWorldToHClip(output.worldPosition);
                output.worldNormal = TransformObjectToWorldNormal(input.normal);
                return output;
            }

            half4 FragmentProgram(FragmentInput input) : SV_Target
            {
                float firstPhase =
                    (input.worldPosition.x + input.worldPosition.z) * _WaveScale +
                    _Time.y * _WaveSpeed;
                float secondPhase =
                    (input.worldPosition.x - input.worldPosition.z) * _WaveScale * 0.73 -
                    _Time.y * _WaveSpeed * 0.81;
                float wave = (sin(firstPhase) + sin(secondPhase)) * 0.25 + 0.5;
                float3 faceNormal = normalize(input.worldNormal);
                float3 rippleNormal = faceNormal;
                if (faceNormal.y > 0.5)
                {
                    float firstSlope = cos(firstPhase);
                    float secondSlope = cos(secondPhase) * 0.73;
                    rippleNormal = normalize(faceNormal + _WaveStrength * float3(
                        firstSlope + secondSlope, 0.0, firstSlope - secondSlope
                    ));
                }

                float3 viewDirection = GetWorldSpaceNormalizeViewDir(input.worldPosition);
                float fresnel = pow(1.0 - saturate(dot(rippleNormal, viewDirection)), 3.0);
                float3 waterColor = lerp(
                    _DeepColor.rgb,
                    _ShallowColor.rgb,
                    lerp(0.5, wave, _WaveStrength)
                );

                float3 normalAxis = abs(faceNormal);
                float2 plane = input.worldPosition.xz;
                if (normalAxis.y < 0.5)
                {
                    plane = normalAxis.x > normalAxis.z ?
                        input.worldPosition.zy : input.worldPosition.xy;
                }

                // Row 3 from the top, column 4 from the left (both one-based).
                float2 atlasGrid = float2(5.0, 4.0);
                float2 atlasUv = (float2(3.0, 1.0) +
                    lerp(0.001, 0.999, frac(plane))) / atlasGrid;
                float mip = GetBlockAtlasMip(plane / atlasGrid, _MainTex_TexelSize.zw);
                waterColor = lerp(waterColor, SAMPLE_TEXTURE2D_LOD(_MainTex, sampler_MainTex, atlasUv, mip).rgb, 0.22);
                waterColor = lerp(waterColor, _SkyTint.rgb, fresnel);
                float fog = InitializeInputDataFog(float4(input.worldPosition, 1.0), 0.0);
                return half4(MixFog(waterColor, fog), lerp(_Opacity, _GrazingOpacity, fresnel));
            }
            ENDHLSL
        }
    }

}
