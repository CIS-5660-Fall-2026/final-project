using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

public sealed class SunShaftsFeature : ScriptableRendererFeature
{
    [SerializeField] private Shader shader;
    [SerializeField, Range(0f, 1f)] private float intensity = 0.25f;

    private Material material;
    private SunShaftsPass pass;

    public override void Create()
    {
        CoreUtils.Destroy(material);
        material = shader != null ? CoreUtils.CreateEngineMaterial(shader) : null;
        pass = material != null ? new SunShaftsPass(material) : null;
    }

    public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData renderingData)
    {
        CameraData cameraData = renderingData.cameraData;
        Camera camera = cameraData.camera;
        if (pass == null || intensity <= 0f || camera.orthographic || camera.stereoEnabled ||
            cameraData.renderType != CameraRenderType.Base ||
            (camera.cameraType != CameraType.Game && camera.cameraType != CameraType.SceneView))
        {
            return;
        }

        Light sun = RenderSettings.sun;
        int mainLightIndex = renderingData.lightData.mainLightIndex;
        if (sun == null && mainLightIndex >= 0)
        {
            sun = renderingData.lightData.visibleLights[mainLightIndex].light;
        }

        if (sun == null || sun.type != LightType.Directional || !sun.isActiveAndEnabled || sun.intensity <= 0f)
        {
            return;
        }

        Vector3 sunPosition = camera.transform.position - sun.transform.forward * camera.farClipPlane;
        Vector3 viewport = camera.WorldToViewportPoint(sunPosition);
        float edgeDistance = Mathf.Min(Mathf.Min(viewport.x, 1f - viewport.x), Mathf.Min(viewport.y, 1f - viewport.y));
        if (viewport.z <= 0f || edgeDistance <= 0f)
        {
            return;
        }

        pass.SunPositionAndIntensity = new Vector4(
            sunPosition.x, sunPosition.y, sunPosition.z,
            intensity * Mathf.SmoothStep(0f, 1f, edgeDistance / 0.08f)
        );
        pass.Tint = sun.color;
        renderer.EnqueuePass(pass);
    }

    protected override void Dispose(bool disposing)
    {
        CoreUtils.Destroy(material);
        material = null;
        pass = null;
    }

    private sealed class SunShaftsPass : ScriptableRenderPass
    {
        private static readonly int SunId = Shader.PropertyToID("_ShaftSun");
        private static readonly int TintId = Shader.PropertyToID("_ShaftTint");
        private static readonly int AspectId = Shader.PropertyToID("_ShaftAspect");
        private static readonly int InputId = Shader.PropertyToID("_ShaftInput");
        private static readonly MaterialPropertyBlock Properties = new MaterialPropertyBlock();

        private readonly Material material;
        internal Vector4 SunPositionAndIntensity;
        internal Color Tint;

        internal SunShaftsPass(Material material)
        {
            this.material = material;
            renderPassEvent = RenderPassEvent.BeforeRenderingPostProcessing;
            ConfigureInput(ScriptableRenderPassInput.Depth);
        }

        private sealed class PassData
        {
            internal Material Material;
            internal TextureHandle Source;
            internal Vector4 Sun;
            internal Color Tint;
            internal float Aspect;
            internal int ShaderPass;
        }

        public override void RecordRenderGraph(RenderGraph renderGraph, ContextContainer frameData)
        {
            UniversalResourceData resources = frameData.Get<UniversalResourceData>();
            if (!resources.cameraDepthTexture.IsValid() || !resources.activeColorTexture.IsValid())
            {
                return;
            }

            RenderTextureDescriptor cameraTarget = frameData.Get<UniversalCameraData>().cameraTargetDescriptor;
            TextureDesc lowResolution = new TextureDesc(
                Mathf.Max(1, (cameraTarget.width + 3) / 4),
                Mathf.Max(1, (cameraTarget.height + 3) / 4)
            )
            {
                colorFormat = GraphicsFormat.R8_UNorm,
                filterMode = FilterMode.Bilinear,
                wrapMode = TextureWrapMode.Clamp,
                name = "Sun Shafts Mask"
            };
            TextureHandle mask = renderGraph.CreateTexture(lowResolution);
            lowResolution.name = "Sun Shafts Blur";
            TextureHandle blur = renderGraph.CreateTexture(lowResolution);
            float aspect = (float)cameraTarget.width / Mathf.Max(1, cameraTarget.height);

            AddPass(renderGraph, "Sun Shafts Mask", resources.cameraDepthTexture, mask, 0, aspect);
            AddPass(renderGraph, "Sun Shafts Radial Blur", mask, blur, 1, aspect);
            AddPass(renderGraph, "Sun Shafts Composite", blur, resources.activeColorTexture, 2, aspect);
        }

        private void AddPass(
            RenderGraph graph, string name, TextureHandle source, TextureHandle target, int shaderPass, float aspect
        )
        {
            using (IRasterRenderGraphBuilder builder = graph.AddRasterRenderPass<PassData>(name, out PassData data))
            {
                data.Material = material;
                data.Source = source;
                data.Sun = SunPositionAndIntensity;
                data.Tint = Tint;
                data.Aspect = aspect;
                data.ShaderPass = shaderPass;

                builder.UseTexture(source, AccessFlags.Read);
                // Preserve the camera color for additive blending in the composite.
                builder.SetRenderAttachment(target, 0, shaderPass == 2 ? AccessFlags.ReadWrite : AccessFlags.WriteAll);
                builder.SetRenderFunc(static (PassData passData, RasterGraphContext context) =>
                {
                    Properties.Clear();
                    if (passData.ShaderPass != 0)
                    {
                        Properties.SetTexture(InputId, (RTHandle)passData.Source);
                    }
                    Properties.SetVector(SunId, passData.Sun);
                    Properties.SetColor(TintId, passData.Tint);
                    Properties.SetFloat(AspectId, passData.Aspect);
                    context.cmd.DrawProcedural(Matrix4x4.identity, passData.Material, passData.ShaderPass,
                        MeshTopology.Triangles, 3, 1, Properties);
                });
            }
        }
    }
}
