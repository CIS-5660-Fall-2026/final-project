import { mat4 } from 'wgpu-matrix';
import * as renderer from '../renderer';
import * as shaders from '../shaders/shaders';
import { Stage } from '../stage/stage';
import { generateDitherTextureData } from '../textures/ditherTexture';
import { hexToRgb, sceneParams, planeParams, PARAMS_BYTES, writeParams } from './parameters';

export class CloudsRenderer extends renderer.Renderer {
    sceneUniformsBindGroupLayout: GPUBindGroupLayout;
    sceneUniformsBindGroup: GPUBindGroup;

    ditherBindGroupLayout: GPUBindGroupLayout;
    ditherBindGroup: GPUBindGroup;

    ditherTexture: GPUTexture;
    ditherSampler: GPUSampler;

    // Scene depth written by the mesh pass, read by the cloud pass
    depthTexture: GPUTexture;
    depthView: GPUTextureView;
    depthBindGroupLayout: GPUBindGroupLayout;
    depthBindGroup: GPUBindGroup;

    pipeline: GPURenderPipeline;      // clouds (fullscreen triangle)
    meshPipeline: GPURenderPipeline;  // gltf mesh with dither shader
    planePipeline: GPURenderPipeline; // same shader, isPlane = true (own colors)

    paramsBuffer: GPUBuffer;

    // ground plane under the ship
    planeVertexBuffer: GPUBuffer;
    planeIndexBuffer: GPUBuffer;
    planeModelBuffer: GPUBuffer;
    planeModelData = new Float32Array(16);
    planeModelBindGroup: GPUBindGroup;
    planeMaterialBindGroup: GPUBindGroup;

    constructor(stage: Stage) {
        super(stage);

        // ------------------------------------------------
        // Group 0: Scene uniforms (camera only)
        // ------------------------------------------------

        this.sceneUniformsBindGroupLayout =
            renderer.device.createBindGroupLayout({
                label: "cloud scene bind group layout",
                entries: [
                    {
                        binding: 0,
                        visibility:
                            GPUShaderStage.VERTEX |
                            GPUShaderStage.FRAGMENT,
                        buffer: { type: "uniform" }
                    }
                ]
            });

        this.sceneUniformsBindGroup =
            renderer.device.createBindGroup({
                label: "cloud scene bind group",
                layout: this.sceneUniformsBindGroupLayout,
                entries: [
                    {
                        binding: 0,
                        resource: {
                            buffer: this.camera.uniformsBuffer
                        }
                    }
                ]
            });

        // ------------------------------------------------
        // GUI parameters uniform buffer
        // ------------------------------------------------

        this.paramsBuffer = renderer.device.createBuffer({
            label: "params uniform",
            size: PARAMS_BYTES,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });

        // ------------------------------------------------
        // Dither texture and sampler
        // ------------------------------------------------

        const ditherData = generateDitherTextureData(32, 8);

        this.ditherTexture = renderer.device.createTexture({
            label: "cloud 3D Bayer dither texture",
            size: {
                width: ditherData.size,
                height: ditherData.size,
                depthOrArrayLayers: ditherData.layers
            },
            dimension: "3d",
            format: "r8unorm",
            usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_DST
        });

        // Pad rows to WebGPU's 256-byte copy alignment.
        const bytesPerRow = Math.ceil(ditherData.size / 256) * 256;

        const paddedData = new Uint8Array(
            bytesPerRow * ditherData.size * ditherData.layers
        );

        for (let z = 0; z < ditherData.layers; ++z) {
            for (let y = 0; y < ditherData.size; ++y) {
                const srcOffset =
                    (z * ditherData.size + y) * ditherData.size;

                const dstOffset =
                    (z * ditherData.size + y) * bytesPerRow;

                paddedData.set(
                    ditherData.data.subarray(
                        srcOffset,
                        srcOffset + ditherData.size
                    ),
                    dstOffset
                );
            }
        }

        renderer.device.queue.writeTexture(
            { texture: this.ditherTexture },
            paddedData,
            {
                offset: 0,
                bytesPerRow,
                rowsPerImage: ditherData.size
            },
            {
                width: ditherData.size,
                height: ditherData.size,
                depthOrArrayLayers: ditherData.layers
            }
        );

        this.ditherSampler = renderer.device.createSampler({
            label: "cloud dither texture sampler",
            addressModeU: "repeat",
            addressModeV: "repeat",
            addressModeW: "clamp-to-edge",
            magFilter: "linear",
            minFilter: "linear",
            mipmapFilter: "nearest"
        });

        this.ditherBindGroupLayout =
            renderer.device.createBindGroupLayout({
                label: "cloud dither texture bind group layout",
                entries: [
                    {
                        binding: 0,
                        visibility: GPUShaderStage.FRAGMENT,
                        texture: {
                            sampleType: "float",
                            viewDimension: "3d",
                            multisampled: false
                        }
                    },
                    {
                        binding: 1,
                        visibility: GPUShaderStage.FRAGMENT,
                        sampler: {
                            type: "filtering"
                        }
                    },
                    {
                        binding: 2,
                        visibility: GPUShaderStage.FRAGMENT,
                        buffer: { type: "uniform" }
                    }
                ]
            });

        this.ditherBindGroup = renderer.device.createBindGroup({
            label: "cloud dither texture bind group",
            layout: this.ditherBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: this.ditherTexture.createView({
                        dimension: "3d"
                    })
                },
                {
                    binding: 1,
                    resource: this.ditherSampler
                },
                {
                    binding: 2,
                    resource: { buffer: this.paramsBuffer }
                }
            ]
        });

        // ------------------------------------------------
        // Scene depth texture (mesh pass writes, cloud pass reads)
        // ------------------------------------------------

        this.depthTexture = renderer.device.createTexture({
            label: "scene depth texture",
            size: [renderer.canvas.width, renderer.canvas.height],
            format: "depth32float",
            usage:
                GPUTextureUsage.RENDER_ATTACHMENT |
                GPUTextureUsage.TEXTURE_BINDING
        });
        this.depthView = this.depthTexture.createView();

        this.depthBindGroupLayout = renderer.device.createBindGroupLayout({
            label: "cloud depth bind group layout",
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: {
                        sampleType: "depth",
                        viewDimension: "2d",
                        multisampled: false
                    }
                }
            ]
        });

        this.depthBindGroup = renderer.device.createBindGroup({
            label: "cloud depth bind group",
            layout: this.depthBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: this.depthView
                }
            ]
        });

        // ------------------------------------------------
        // Cloud pipeline (fullscreen triangle, blended over the mesh)
        // ------------------------------------------------

        this.pipeline = renderer.device.createRenderPipeline({
            label: "cloud ray marching pipeline",

            layout: renderer.device.createPipelineLayout({
                label: "cloud pipeline layout",
                bindGroupLayouts: [
                    this.sceneUniformsBindGroupLayout, // group 0
                    this.ditherBindGroupLayout,        // group 1
                    this.depthBindGroupLayout          // group 2
                ]
            }),

            vertex: {
                module: renderer.device.createShaderModule({
                    label: "cloud vertex shader",
                    code: shaders.cloudsVertSrc
                }),
                entryPoint: "vs_main",
                buffers: []
            },

            fragment: {
                module: renderer.device.createShaderModule({
                    label: "cloud fragment shader",
                    code: shaders.cloudsFragSrc
                }),
                entryPoint: "fs_main",
                targets: [
                    {
                        format: renderer.canvasFormat,
                        // Expects premultiplied output: vec4(color * a, a)
                        blend: {
                            color: {
                                srcFactor: "one",
                                dstFactor: "one-minus-src-alpha",
                                operation: "add"
                            },
                            alpha: {
                                srcFactor: "one",
                                dstFactor: "one-minus-src-alpha",
                                operation: "add"
                            }
                        }
                    }
                ]
            },

            primitive: {
                topology: "triangle-list"
            }
        });

        // ------------------------------------------------
        // Mesh + plane pipelines (same shaders, different override)
        // ------------------------------------------------

        this.meshPipeline = this.createMeshPipeline(false);
        this.planePipeline = this.createMeshPipeline(true);

        // ------------------------------------------------
        // Ground plane geometry (vertex layout: pos, normal, uv)
        // ------------------------------------------------

        const half = 500;
        const planeVerts = new Float32Array([
            // pos              normal     uv
            -half, 0, -half,    0, 1, 0,   0, 0,
             half, 0, -half,    0, 1, 0,   1, 0,
             half, 0,  half,    0, 1, 0,   1, 1,
            -half, 0,  half,    0, 1, 0,   0, 1,
        ]);
        const planeIndices = new Uint32Array([0, 2, 1, 0, 3, 2]);

        this.planeVertexBuffer = renderer.device.createBuffer({
            label: "plane vertex buffer",
            size: planeVerts.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
        });
        renderer.device.queue.writeBuffer(this.planeVertexBuffer, 0, planeVerts);

        this.planeIndexBuffer = renderer.device.createBuffer({
            label: "plane index buffer",
            size: planeIndices.byteLength,
            usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
        });
        renderer.device.queue.writeBuffer(this.planeIndexBuffer, 0, planeIndices);

        this.planeModelBuffer = renderer.device.createBuffer({
            label: "plane model matrix",
            size: 16 * 4,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });

        this.planeModelBindGroup = renderer.device.createBindGroup({
            label: "plane model bind group",
            layout: renderer.modelBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: { buffer: this.planeModelBuffer }
                }
            ]
        });

        // The dither shader never reads the material, but the pipeline layout
        // still needs a bind group in slot 2, so give the plane a 1x1 white one.
        const whiteTexture = renderer.device.createTexture({
            label: "plane dummy texture",
            size: [1, 1],
            format: "rgba8unorm",
            usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_DST
        });
        renderer.device.queue.writeTexture(
            { texture: whiteTexture },
            new Uint8Array([255, 255, 255, 255]),
            { bytesPerRow: 4 },
            [1, 1]
        );

        this.planeMaterialBindGroup = renderer.device.createBindGroup({
            label: "plane material bind group",
            layout: renderer.materialBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: whiteTexture.createView()
                },
                {
                    binding: 1,
                    resource: renderer.device.createSampler()
                }
            ]
        });
    }

    // Builds the mesh dither pipeline. The plane uses the exact same shaders;
    // the `isPlane` override in the fragment shader switches it to the plane colors.
    private createMeshPipeline(isPlane: boolean): GPURenderPipeline {
        return renderer.device.createRenderPipeline({
            label: isPlane ? "plane dither pipeline" : "mesh dither pipeline",

            layout: renderer.device.createPipelineLayout({
                label: "mesh pipeline layout",
                bindGroupLayouts: [
                    this.sceneUniformsBindGroupLayout,   // group 0: camera
                    renderer.modelBindGroupLayout,       // group 1: model matrix
                    renderer.materialBindGroupLayout,    // group 2: diffuse tex + sampler
                    this.ditherBindGroupLayout           // group 3: dither texture + params
                ]
            }),

            vertex: {
                module: renderer.device.createShaderModule({
                    label: "mesh vertex shader",
                    code: shaders.ditherVertSrc
                }),
                entryPoint: "main",
                buffers: [renderer.vertexBufferLayout]
            },

            fragment: {
                module: renderer.device.createShaderModule({
                    label: "mesh dither fragment shader",
                    code: shaders.ditherFragSrc
                }),
                entryPoint: "main",
                constants: { isPlane: isPlane ? 1 : 0 },
                targets: [
                    {
                        format: renderer.canvasFormat
                    }
                ]
            },

            primitive: {
                topology: "triangle-list"
            },

            depthStencil: {
                format: "depth32float",
                depthWriteEnabled: true,
                depthCompare: "less"
            }
        });
    }

    override draw() {
        const bg = hexToRgb(sceneParams.backgroundColor);

        // upload GUI parameters, and move the plane to its current height
        writeParams(this.paramsBuffer);
        const m = this.planeModelData;
        m.set([1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, planeParams.height, 0, 1]);
        renderer.device.queue.writeBuffer(this.planeModelBuffer, 0, m);
        const encoder = renderer.device.createCommandEncoder();

        const canvasTextureView =
            renderer.context.getCurrentTexture().createView();

        // ------------------------------------------------
        // Pass 1: ship + plane. Clears color to the background
        // and writes depth.
        // ------------------------------------------------

        const meshPass = encoder.beginRenderPass({
            label: "mesh render pass",

            colorAttachments: [
                {
                    view: canvasTextureView,
                    clearValue: [bg[0], bg[1], bg[2], 1],
                    loadOp: "clear",
                    storeOp: "store"
                }
            ],

            depthStencilAttachment: {
                view: this.depthView,
                depthClearValue: 1.0,
                depthLoadOp: "clear",
                depthStoreOp: "store"
            }
        });

        // ship
        meshPass.setPipeline(this.meshPipeline);

        meshPass.setBindGroup(
            shaders.constants.bindGroup_scene,
            this.sceneUniformsBindGroup
        );
        meshPass.setBindGroup(3, this.ditherBindGroup);

        this.scene.iterate(
            node => {
                meshPass.setBindGroup(1, node.modelBindGroup);
            },
            material => {
                meshPass.setBindGroup(2, material.materialBindGroup);
            },
            primitive => {
                meshPass.setVertexBuffer(0, primitive.vertexBuffer);
                meshPass.setIndexBuffer(primitive.indexBuffer, "uint32");
                meshPass.drawIndexed(primitive.numIndices);
            }
        );

        // plane
        if (planeParams.visible) {
            meshPass.setPipeline(this.planePipeline);

            meshPass.setBindGroup(
                shaders.constants.bindGroup_scene,
                this.sceneUniformsBindGroup
            );
            meshPass.setBindGroup(1, this.planeModelBindGroup);
            meshPass.setBindGroup(2, this.planeMaterialBindGroup);
            meshPass.setBindGroup(3, this.ditherBindGroup);

            meshPass.setVertexBuffer(0, this.planeVertexBuffer);
            meshPass.setIndexBuffer(this.planeIndexBuffer, "uint32");
            meshPass.drawIndexed(6);
        }

        meshPass.end();

        // ------------------------------------------------
        // Pass 2: clouds, raymarched up to the scene depth and
        // blended over the mesh color.
        // ------------------------------------------------

        const cloudPass = encoder.beginRenderPass({
            label: "cloud render pass",

            colorAttachments: [
                {
                    view: canvasTextureView,
                    loadOp: "load",
                    storeOp: "store"
                }
            ]
        });

        cloudPass.setPipeline(this.pipeline);

        // Group 0: Camera
        cloudPass.setBindGroup(
            shaders.constants.bindGroup_scene,
            this.sceneUniformsBindGroup
        );

        // Group 1: Dither texture + params
        cloudPass.setBindGroup(1, this.ditherBindGroup);

        // Group 2: Scene depth
        cloudPass.setBindGroup(2, this.depthBindGroup);

        // Fullscreen triangle; the vertex shader uses vertex_index.
        cloudPass.draw(3);

        cloudPass.end();

        renderer.device.queue.submit([
            encoder.finish()
        ]);
    }
}