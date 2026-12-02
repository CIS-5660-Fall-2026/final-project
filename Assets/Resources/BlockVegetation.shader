Shader "CIS5660/Block Vegetation"
{
    Properties
    {
        [MainTexture] _MainTex ("Block Atlas", 2D) = "white" {}
        [MainColor] _Color ("Tint", Color) = (1, 1, 1, 1)
        _Cutoff ("Shadow Alpha Cutoff", Range(0, 1)) = 0.5
        [HideInInspector] _Surface ("Surface", Float) = 1
    }

    SubShader
    {
        Tags
        {
            "RenderPipeline" = "UniversalPipeline"
            "Queue" = "Transparent-10"
            "RenderType" = "Transparent"
        }
        Cull Off

        HLSLINCLUDE
        #define _BaseMap _MainTex
        #define sampler_BaseMap sampler_MainTex
        #define _BaseMap_ST _MainTex_ST
        #define _BaseMap_TexelSize _MainTex_TexelSize
        #define _BaseColor _Color
        #define BUMP_SCALE_NOT_SUPPORTED 1
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/SurfaceInput.hlsl"
        #include "Assets/Shaders/BlockAtlasMip.hlsl"
        #define SampleAlbedoAlpha(uv, textureAndSampler) SampleBlockAtlas(uv, _MainTex_TexelSize.zw, textureAndSampler)

        float2 VegetationHash(float2 cell)
        {
            float3 p = frac(cell.xyx * float3(0.1031, 0.1030, 0.0973));
            p += dot(p, p.yzx + 33.33);
            return frac((p.xx + p.yz) * p.zy);
        }

        float2 VegetationNoise(float2 position)
        {
            float2 cell = floor(position);
            float2 blend = frac(position);
            blend = blend * blend * (3.0 - 2.0 * blend);
            return lerp(
                lerp(VegetationHash(cell), VegetationHash(cell + float2(1.0, 0.0)), blend.x),
                lerp(VegetationHash(cell + float2(0.0, 1.0)), VegetationHash(cell + 1.0), blend.x),
                blend.y
            );
        }

        void BendVegetation(inout float3 positionOS, inout float3 normalOS, float atlasV)
        {
            // Both crossed planes sample the field at the center of their voxel.
            float2 rootOS = floor(positionOS.xz) + 0.5;
            float2 rootWS = TransformObjectToWorld(float3(rootOS.x, 0.0, rootOS.y)).xz;
            // Both plants use the bottom atlas row for their root-to-tip height.
            float height = saturate((atlasV * 4.0 - 0.001) / 0.998);
            float2 gust = VegetationNoise(rootWS * 0.16 - _Time.y * float2(0.65, 0.29));
            float2 sway = float2(0.035 + gust.x * 0.19, (gust.y * 2.0 - 1.0) * 0.06);

            positionOS.xz += sway * height;
            normalOS.y -= dot(normalOS.xz, sway);
            normalOS = normalize(normalOS);
        }
        ENDHLSL

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode" = "UniversalForwardOnly" }
            Blend SrcAlpha OneMinusSrcAlpha, One OneMinusSrcAlpha
            ZWrite Off

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex VegetationVertex
            #pragma fragment VegetationFragment
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX _ADDITIONAL_LIGHTS
            #pragma multi_compile _ _CLUSTER_LIGHT_LOOP
            #pragma multi_compile_fragment _ _ADDITIONAL_LIGHT_SHADOWS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #pragma multi_compile_fragment _ _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #define _SURFACE_TYPE_TRANSPARENT 1
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLitInput.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLitForwardPass.hlsl"

            Varyings VegetationVertex(Attributes input)
            {
                BendVegetation(input.positionOS.xyz, input.normalOS, input.texcoord.y);
                return LitPassVertexSimple(input);
            }

            half4 VegetationFragment(Varyings input, FRONT_FACE_TYPE frontFace : FRONT_FACE_SEMANTIC) : SV_Target
            {
                input.normalWS *= IS_FRONT_VFACE(frontFace, 1.0, -1.0);
                half4 color;
                LitPassFragmentSimple(input, color);
                return color;
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode" = "ShadowCaster" }
            ZWrite On
            ZTest LEqual
            ColorMask 0

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex VegetationShadowVertex
            #pragma fragment ShadowPassFragment
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW
            #define _ALPHATEST_ON 1
            #include "Packages/com.unity.render-pipelines.universal/Shaders/SimpleLitInput.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/Shaders/ShadowCasterPass.hlsl"

            Varyings VegetationShadowVertex(Attributes input)
            {
                BendVegetation(input.positionOS.xyz, input.normalOS, input.texcoord.y);
                return ShadowPassVertex(input);
            }
            ENDHLSL
        }
    }
}
