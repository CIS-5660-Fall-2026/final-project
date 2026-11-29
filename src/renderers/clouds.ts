import * as renderer from '../renderer';
import * as shaders from '../shaders/shaders';
import { Stage } from '../stage/stage';
import { generateDitherTextureData } from '../textures/ditherTexture';
import { hexToRgb, sceneParams, PARAMS_BYTES, writeParams } from './parameters';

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

    pipeline: GPURenderPipeline;     // clouds (fullscreen triangle)
    meshPipeline: GPURenderPipeline; // gltf mesh with dither shader

    paramsBuffer: GPUBuffer;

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
        // Mesh pipeline (gltf scene with the dither shader)
        //
        // TODO: the shader names and bind group indices below are
        // guesses. Match them to your DitherRenderer / dither shaders.
        // ------------------------------------------------

        this.meshPipeline = renderer.device.createRenderPipeline({
            label: "mesh dither pipeline",

            layout: renderer.device.createPipelineLayout({
                label: "mesh pipeline layout",
                bindGroupLayouts: [
                    this.sceneUniformsBindGroupLayout,   // group 0: camera
                    renderer.modelBindGroupLayout,       // group 1: model matrix
                    renderer.materialBindGroupLayout,    // group 2: diffuse tex + sampler
                    this.ditherBindGroupLayout           // group 3: dither texture
                ]
            }),

            vertex: {
                module: renderer.device.createShaderModule({
                    label: "mesh vertex shader",
                    code: shaders.ditherVertSrc          // TODO: your name
                }),
                entryPoint: "main",                   // TODO: your entry point
                buffers: [renderer.vertexBufferLayout]
            },

            fragment: {
                module: renderer.device.createShaderModule({
                    label: "mesh dither fragment shader",
                    code: shaders.ditherFragSrc          // TODO: your name
                }),
                entryPoint: "main",                   // TODO: your entry point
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
        writeParams(this.paramsBuffer);
        const encoder = renderer.device.createCommandEncoder();

        const canvasTextureView =
            renderer.context.getCurrentTexture().createView();

        // ------------------------------------------------
        // Pass 1: mesh. Clears color to the sky and writes depth.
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

        meshPass.end();

        // ------------------------------------------------
        // Pass 2: clouds, raymarched up to the mesh depth and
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

        // Group 1: Dither texture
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