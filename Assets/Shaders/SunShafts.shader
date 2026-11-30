Shader "Hidden/CIS5660/Sun Shafts"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" }
        Cull Off
        ZWrite Off
        ZTest Always

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"

        TEXTURE2D(_ShaftInput);
        float4 _ShaftSun;
        half4 _ShaftTint;
        float _ShaftAspect;

        struct Varyings
        {
            float4 positionCS : SV_POSITION;
            float2 uv : TEXCOORD0;
            float2 sunUv : TEXCOORD1;
        };

        Varyings Vert(uint vertexId : SV_VertexID)
        {
            Varyings output;
            output.positionCS = GetFullScreenTriangleVertexPosition(vertexId);
            output.uv = GetFullScreenTriangleTexCoord(vertexId);
            float4 sunCS = TransformWorldToHClip(_ShaftSun.xyz);
            output.sunUv = sunCS.xy / sunCS.w * 0.5 + 0.5;
            #if UNITY_UV_STARTS_AT_TOP
                output.sunUv.y = 1.0 - output.sunUv.y;
            #endif
            return output;
        }
        ENDHLSL

        Pass
        {
            Name "Sky Mask"
            ColorMask R

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Mask
            half Mask(Varyings input) : SV_Target
            {
                float2 offset = (input.uv - input.sunUv) * float2(_ShaftAspect, 1.0);
                half halo = 1.0 - smoothstep(0.025, 0.17, length(offset));
                float depth = SampleSceneDepth(input.uv);
                #if UNITY_REVERSED_Z
                    return depth <= 0.0 ? halo : 0.0;
                #else
                    return depth >= 1.0 ? halo : 0.0;
                #endif
            }
            ENDHLSL
        }

        Pass
        {
            Name "Radial Blur"
            ColorMask R

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Blur
            half Blur(Varyings input) : SV_Target
            {
                const int sampleCount = 20;
                float2 stepUv = (input.sunUv - input.uv) * (0.9 / sampleCount);
                float2 uv = input.uv + stepUv * 0.5;
                half sum = 0.0;
                UNITY_UNROLL
                for (int sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++)
                {
                    sum += SAMPLE_TEXTURE2D(_ShaftInput, sampler_LinearClamp, uv).r;
                    uv += stepUv;
                }
                return sum / sampleCount;
            }
            ENDHLSL
        }

        Pass
        {
            Name "Additive Composite"
            Blend One One
            ColorMask RGB

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Composite
            half4 Composite(Varyings input) : SV_Target
            {
                half shafts = SAMPLE_TEXTURE2D(_ShaftInput, sampler_LinearClamp, input.uv).r;
                return half4(_ShaftTint.rgb * (shafts * _ShaftSun.w), 0.0);
            }
            ENDHLSL
        }
    }
}
