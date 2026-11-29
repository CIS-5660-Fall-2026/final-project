import { registerLoaders, load } from '@loaders.gl/core';
import { GLTFLoader, GLTFWithBuffers, GLTFMesh, GLTFMeshPrimitive, GLTFMaterial, GLTFSampler } from '@loaders.gl/gltf';
import { ImageLoader } from '@loaders.gl/images';
import { Mat4, mat4 } from 'wgpu-matrix';
import { device, materialBindGroupLayout, modelBindGroupLayout } from '../renderer';

export function setupLoaders() {
    registerLoaders([GLTFLoader, ImageLoader]);
}

// -------------------------------------------------------------------
// Accessor reading
// -------------------------------------------------------------------

const NUM_COMPONENTS: Record<string, number> = {
    SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16
};

// hardcoding webgl constants, very silly
const BYTE = 0x1400;
const UNSIGNED_BYTE = 0x1401;
const SHORT = 0x1402;
const UNSIGNED_SHORT = 0x1403;
const UNSIGNED_INT = 0x1405;
const FLOAT = 0x1406;

function componentByteSize(componentType: number): number {
    switch (componentType) {
        case BYTE:
        case UNSIGNED_BYTE:
            return 1;
        case SHORT:
        case UNSIGNED_SHORT:
            return 2;
        case UNSIGNED_INT:
        case FLOAT:
            return 4;
        default:
            throw new Error(`unsupported accessor component type: 0x${componentType.toString(16)}`);
    }
}

function readComponent(view: DataView, offset: number, componentType: number, normalized: boolean): number {
    switch (componentType) {
        case BYTE: {
            const v = view.getInt8(offset);
            return normalized ? Math.max(v / 127, -1) : v;
        }
        case UNSIGNED_BYTE: {
            const v = view.getUint8(offset);
            return normalized ? v / 255 : v;
        }
        case SHORT: {
            const v = view.getInt16(offset, true);
            return normalized ? Math.max(v / 32767, -1) : v;
        }
        case UNSIGNED_SHORT: {
            const v = view.getUint16(offset, true);
            return normalized ? v / 65535 : v;
        }
        case UNSIGNED_INT:
            return view.getUint32(offset, true);
        case FLOAT:
            return view.getFloat32(offset, true);
        default:
            throw new Error(`unsupported accessor component type: 0x${componentType.toString(16)}`);
    }
}

// Reads an accessor into a tightly packed Float32Array, regardless of stride,
// component type, or whether the bufferView is shared with other accessors.
function readAccessorAsFloat(gltfWithBuffers: GLTFWithBuffers, accessorIdx: number): Float32Array {
    const gltf = gltfWithBuffers.json;
    const accessor = gltf.accessors![accessorIdx];
    const numComps = NUM_COMPONENTS[accessor.type];
    const out = new Float32Array(accessor.count * numComps);

    if (accessor.bufferView == undefined) {
        return out; // spec says zeros (sparse accessors unsupported)
    }

    const bufferView = gltf.bufferViews![accessor.bufferView];
    const buffer = gltfWithBuffers.buffers[bufferView.buffer];
    const base = buffer.byteOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const compSize = componentByteSize(accessor.componentType);
    const stride = bufferView.byteStride ?? compSize * numComps;
    const normalized = (accessor as { normalized?: boolean }).normalized ?? false;

    // fast path: tightly packed, aligned floats
    if (accessor.componentType === FLOAT && stride === compSize * numComps && base % 4 === 0) {
        return new Float32Array(buffer.arrayBuffer, base, accessor.count * numComps);
    }

    const view = new DataView(buffer.arrayBuffer);
    for (let i = 0; i < accessor.count; ++i) {
        for (let c = 0; c < numComps; ++c) {
            out[i * numComps + c] = readComponent(
                view, base + i * stride + c * compSize, accessor.componentType, normalized);
        }
    }
    return out;
}

function readIndices(gltfWithBuffers: GLTFWithBuffers, indicesAccessorIdx: number | undefined, numVerts: number): Uint32Array {
    // non-indexed geometry: every 3 vertices form a triangle
    if (indicesAccessorIdx == undefined) {
        const indices = new Uint32Array(numVerts);
        for (let i = 0; i < numVerts; ++i) {
            indices[i] = i;
        }
        return indices;
    }

    const gltf = gltfWithBuffers.json;
    const accessor = gltf.accessors![indicesAccessorIdx];
    const bufferView = gltf.bufferViews![accessor.bufferView!];
    const buffer = gltfWithBuffers.buffers[bufferView.buffer];
    const base = buffer.byteOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const compSize = componentByteSize(accessor.componentType);
    const stride = bufferView.byteStride ?? compSize;

    if (accessor.componentType !== UNSIGNED_BYTE &&
        accessor.componentType !== UNSIGNED_SHORT &&
        accessor.componentType !== UNSIGNED_INT) {
        throw new Error(`unsupported index buffer element component type: 0x${accessor.componentType.toString(16)}`);
    }

    const view = new DataView(buffer.arrayBuffer);
    const indices = new Uint32Array(accessor.count);
    for (let i = 0; i < accessor.count; ++i) {
        indices[i] = readComponent(view, base + i * stride, accessor.componentType, false);
    }
    return indices;
}

// smooth per-vertex normals for meshes that don't ship with any
function computeNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
    const normals = new Float32Array(positions.length);

    for (let i = 0; i + 2 < indices.length; i += 3) {
        const i0 = indices[i] * 3;
        const i1 = indices[i + 1] * 3;
        const i2 = indices[i + 2] * 3;

        const e1x = positions[i1] - positions[i0];
        const e1y = positions[i1 + 1] - positions[i0 + 1];
        const e1z = positions[i1 + 2] - positions[i0 + 2];
        const e2x = positions[i2] - positions[i0];
        const e2y = positions[i2 + 1] - positions[i0 + 1];
        const e2z = positions[i2 + 2] - positions[i0 + 2];

        // area-weighted face normal (cross product not normalized)
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;

        for (const idx of [i0, i1, i2]) {
            normals[idx] += nx;
            normals[idx + 1] += ny;
            normals[idx + 2] += nz;
        }
    }

    for (let v = 0; v < normals.length; v += 3) {
        const len = Math.hypot(normals[v], normals[v + 1], normals[v + 2]);
        if (len > 1e-12) {
            normals[v] /= len;
            normals[v + 1] /= len;
            normals[v + 2] /= len;
        } else {
            normals[v + 1] = 1; // degenerate: point up
        }
    }
    return normals;
}

// -------------------------------------------------------------------
// Textures, samplers, materials
// -------------------------------------------------------------------

class Texture {
    image: GPUTexture;
    sampler: GPUSampler;

    constructor(image: GPUTexture, sampler: GPUSampler) {
        this.image = image;
        this.sampler = sampler;
    }
}

function createTexture(imageBitmap: ImageBitmap): GPUTexture {
    let texture = device.createTexture({
        size: [imageBitmap.width, imageBitmap.height],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });

    device.queue.copyExternalImageToTexture(
        { source: imageBitmap },
        { texture: texture },
        { width: imageBitmap.width, height: imageBitmap.height }
    );

    return texture;
}

// 1x1 texture of a single color (components in 0..1)
function createSolidTexture(color: number[]): GPUTexture {
    const texture = device.createTexture({
        size: [1, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });

    const data = new Uint8Array([
        Math.round(Math.min(Math.max(color[0] ?? 1, 0), 1) * 255),
        Math.round(Math.min(Math.max(color[1] ?? 1, 0), 1) * 255),
        Math.round(Math.min(Math.max(color[2] ?? 1, 0), 1) * 255),
        Math.round(Math.min(Math.max(color[3] ?? 1, 0), 1) * 255),
    ]);
    device.queue.writeTexture({ texture: texture }, data, { bytesPerRow: 4 }, [1, 1]);

    return texture;
}

function convertWrapModeEnum(wrapMode: number | undefined): GPUAddressMode {
    switch (wrapMode) {
        case 0x812F: // CLAMP_TO_EDGE
            return 'clamp-to-edge';
        case 0x8370: // MIRRORED_REPEAT
            return 'mirror-repeat';
        case 0x2901: // REPEAT
        default:     // glTF default is REPEAT
            return 'repeat';
    }
}

function createDefaultSampler(): GPUSampler {
    return device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat'
    });
}

function createSampler(gltfSampler: GLTFSampler): GPUSampler {
    let samplerDescriptor: GPUSamplerDescriptor = {};

    // magFilter / minFilter are optional in glTF; default to linear
    samplerDescriptor.magFilter = gltfSampler.magFilter === 0x2600 ? 'nearest' : 'linear';

    switch (gltfSampler.minFilter) {
        case 0x2600: // NEAREST
            samplerDescriptor.minFilter = 'nearest';
            break;
        case 0x2700: // NEAREST_MIPMAP_NEAREST
            samplerDescriptor.minFilter = 'nearest';
            samplerDescriptor.mipmapFilter = 'nearest';
            break;
        case 0x2701: // LINEAR_MIPMAP_NEAREST
            samplerDescriptor.minFilter = 'linear';
            samplerDescriptor.mipmapFilter = 'nearest';
            break;
        case 0x2702: // NEAREST_MIPMAP_LINEAR
            samplerDescriptor.minFilter = 'nearest';
            samplerDescriptor.mipmapFilter = 'linear';
            break;
        case 0x2703: // LINEAR_MIPMAP_LINEAR
            samplerDescriptor.minFilter = 'linear';
            samplerDescriptor.mipmapFilter = 'linear';
            break;
        case 0x2601: // LINEAR
        default:
            samplerDescriptor.minFilter = 'linear';
            break;
    }

    samplerDescriptor.addressModeU = convertWrapModeEnum(gltfSampler.wrapS);
    samplerDescriptor.addressModeV = convertWrapModeEnum(gltfSampler.wrapT);

    return device.createSampler(samplerDescriptor);
}

export class Material {
    private static nextId = 0;
    readonly id: number;

    materialBindGroup: GPUBindGroup;

    // gltfMaterial is undefined for the default material used by primitives with no material
    constructor(gltfMaterial: GLTFMaterial | undefined, textures: Texture[], fallbackTexture: Texture) {
        this.id = Material.nextId++;

        const pbr = gltfMaterial?.pbrMetallicRoughness;
        const baseColorTexIdx = pbr?.baseColorTexture?.index;

        let diffuseTexture: Texture;
        if (baseColorTexIdx != undefined && textures[baseColorTexIdx] != undefined) {
            diffuseTexture = textures[baseColorTexIdx];
        } else if (pbr?.baseColorFactor != undefined) {
            diffuseTexture = new Texture(createSolidTexture(pbr.baseColorFactor), fallbackTexture.sampler);
        } else {
            diffuseTexture = fallbackTexture;
        }

        this.materialBindGroup = device.createBindGroup({
            label: "material bind group",
            layout: materialBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: diffuseTexture.image.createView()
                },
                {
                    binding: 1,
                    resource: diffuseTexture.sampler
                }
            ]
        });
    }
}

// -------------------------------------------------------------------
// Geometry
// -------------------------------------------------------------------

export class Primitive {
    vertexBuffer: GPUBuffer;
    indexBuffer: GPUBuffer;
    numIndices = -1;

    material: Material;

    constructor(gltfPrim: GLTFMeshPrimitive, gltfWithBuffers: GLTFWithBuffers, material: Material) {
        this.material = material;

        if (gltfPrim.attributes.POSITION == undefined) {
            throw new Error("primitive has no POSITION attribute");
        }

        const positionsArray = readAccessorAsFloat(gltfWithBuffers, gltfPrim.attributes.POSITION);
        const numVerts = positionsArray.length / 3;

        const indicesArray = readIndices(gltfWithBuffers, gltfPrim.indices, numVerts);

        const normalsArray = gltfPrim.attributes.NORMAL != undefined
            ? readAccessorAsFloat(gltfWithBuffers, gltfPrim.attributes.NORMAL)
            : computeNormals(positionsArray, indicesArray);

        const uvsArray = gltfPrim.attributes.TEXCOORD_0 != undefined
            ? readAccessorAsFloat(gltfWithBuffers, gltfPrim.attributes.TEXCOORD_0)
            : new Float32Array(numVerts * 2);

        const numFloatsPerVert = 8;
        const vertsArray = new Float32Array(numVerts * numFloatsPerVert);
        for (let vertIdx = 0; vertIdx < numVerts; ++vertIdx) {
            const vertStartIdx = vertIdx * numFloatsPerVert;
            vertsArray[vertStartIdx] = positionsArray[vertIdx * 3];
            vertsArray[vertStartIdx + 1] = positionsArray[vertIdx * 3 + 1];
            vertsArray[vertStartIdx + 2] = positionsArray[vertIdx * 3 + 2];
            vertsArray[vertStartIdx + 3] = normalsArray[vertIdx * 3];
            vertsArray[vertStartIdx + 4] = normalsArray[vertIdx * 3 + 1];
            vertsArray[vertStartIdx + 5] = normalsArray[vertIdx * 3 + 2];
            vertsArray[vertStartIdx + 6] = uvsArray[vertIdx * 2];
            vertsArray[vertStartIdx + 7] = uvsArray[vertIdx * 2 + 1];
        }

        this.indexBuffer = device.createBuffer({
            label: "index buffer",
            size: indicesArray.byteLength,
            usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
        });
        device.queue.writeBuffer(this.indexBuffer, 0, indicesArray);

        this.vertexBuffer = device.createBuffer({
            label: "vertex buffer",
            size: vertsArray.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
        device.queue.writeBuffer(this.vertexBuffer, 0, vertsArray);

        this.numIndices = indicesArray.length;
    }
}

export class Mesh {
    primitives: Primitive[] = [];

    constructor(gltfMesh: GLTFMesh, gltfWithBuffers: GLTFWithBuffers, sceneMaterials: Material[], defaultMaterial: Material) {
        gltfMesh.primitives.forEach((gltfPrim: GLTFMeshPrimitive) => {
            // mode 4 = TRIANGLES (also the glTF default)
            if (gltfPrim.mode != undefined && gltfPrim.mode !== 4) {
                console.warn(`skipping primitive with unsupported mode ${gltfPrim.mode}`);
                return;
            }

            const material = gltfPrim.material != undefined
                ? sceneMaterials[gltfPrim.material]
                : defaultMaterial;

            this.primitives.push(new Primitive(gltfPrim, gltfWithBuffers, material));
        });

        this.primitives.sort((primA: Primitive, primB: Primitive) => {
            return primA.material.id - primB.material.id;
        });
    }
}

// -------------------------------------------------------------------
// Scene graph
// -------------------------------------------------------------------

export class Node {
    name: String = "node";

    parent: Node | undefined;
    children: Set<Node> = new Set<Node>();

    transform: Mat4 = mat4.identity();
    modelMatUniformBuffer!: GPUBuffer;
    modelBindGroup!: GPUBindGroup;
    mesh: Mesh | undefined;

    setName(newName: string) {
        this.name = newName;
    }

    setParent(newParent: Node) {
        if (this.parent != undefined) {
            this.parent.children.delete(this);
        }

        this.parent = newParent;
        newParent.children.add(this);
    }

    propagateTransformations() {
        if (this.parent != undefined) {
            this.transform = mat4.mul(this.parent.transform, this.transform);
        }

        if (this.mesh != undefined) {
            this.modelMatUniformBuffer = device.createBuffer({
                label: "model mat uniform",
                size: 16 * 4,
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
            });

            device.queue.writeBuffer(this.modelMatUniformBuffer, 0, this.transform);

            this.modelBindGroup = device.createBindGroup({
                label: "model bind group",
                layout: modelBindGroupLayout,
                entries: [
                    {
                        binding: 0,
                        resource: { buffer: this.modelMatUniformBuffer }
                    }
                ]
            });
        }

        for (let child of this.children) {
            child.propagateTransformations();
        }
    }
}

export class Scene {
    private root: Node = new Node();

    constructor() {
        this.root.setName("root");
    }

    // rootTransform is optional: use it to position / scale / rotate the whole loaded model
    async loadGltf(filePath: string, rootTransform?: Mat4) {
        const gltfWithBuffers = await load(filePath) as GLTFWithBuffers;
        const gltf = gltfWithBuffers.json;

        // fallback white texture + default sampler for anything missing
        const defaultSampler = createDefaultSampler();
        const fallbackTexture = new Texture(createSolidTexture([1, 1, 1, 1]), defaultSampler);

        let sceneTextures: Texture[] = [];
        {
            let sceneImages: GPUTexture[] = [];
            for (let gltfImage of (gltfWithBuffers.images ?? [])) {
                sceneImages.push(createTexture(gltfImage as ImageBitmap))
            }

            let sceneSamplers: GPUSampler[] = [];
            for (let gltfSampler of (gltf.samplers ?? [])) {
                sceneSamplers.push(createSampler(gltfSampler));
            }

            for (let gltfTexture of (gltf.textures ?? [])) {
                const image = gltfTexture.source != undefined ? sceneImages[gltfTexture.source] : undefined;
                const sampler = gltfTexture.sampler != undefined ? sceneSamplers[gltfTexture.sampler] : undefined;
                sceneTextures.push(new Texture(image ?? fallbackTexture.image, sampler ?? defaultSampler));
            }
        }

        let sceneMaterials: Material[] = [];
        for (let gltfMaterial of (gltf.materials ?? [])) {
            sceneMaterials.push(new Material(gltfMaterial, sceneTextures, fallbackTexture));
        }
        const defaultMaterial = new Material(undefined, sceneTextures, fallbackTexture);

        let sceneMeshes: Mesh[] = [];
        for (let gltfMesh of (gltf.meshes ?? [])) {
            sceneMeshes.push(new Mesh(gltfMesh, gltfWithBuffers, sceneMaterials, defaultMaterial));
        }

        let sceneRoot: Node = new Node();
        sceneRoot.setName("scene root");
        sceneRoot.setParent(this.root);
        if (rootTransform != undefined) {
            sceneRoot.transform = rootTransform;
        }

        const gltfNodes = gltf.nodes ?? [];

        let sceneNodes: Node[] = [];
        for (let nodeIdx = 0; nodeIdx < gltfNodes.length; ++nodeIdx) {
            const gltfNode = gltfNodes[nodeIdx];

            let newNode = new Node();
            newNode.setName(gltfNode.name ?? `node ${nodeIdx}`);
            newNode.setParent(sceneRoot);

            if (gltfNode.mesh != undefined) {
                newNode.mesh = sceneMeshes[gltfNode.mesh];
            }

            if (gltfNode.matrix != undefined) {
                newNode.transform = new Float32Array(gltfNode.matrix);
            } else {
                if (gltfNode.translation != undefined) {
                    newNode.transform = mat4.mul(newNode.transform, mat4.translation(gltfNode.translation));
                }

                if (gltfNode.rotation != undefined) {
                    newNode.transform = mat4.mul(newNode.transform, mat4.fromQuat(gltfNode.rotation));
                }

                if (gltfNode.scale != undefined) {
                    newNode.transform = mat4.mul(newNode.transform, mat4.scaling(gltfNode.scale));
                }
            }

            sceneNodes.push(newNode);
        }

        for (let nodeIdx = 0; nodeIdx < gltfNodes.length; ++nodeIdx) {
            const gltfNode = gltfNodes[nodeIdx];

            if (gltfNode.children == undefined) {
                continue;
            }

            for (let childNodeIdx of gltfNode.children) {
                sceneNodes[childNodeIdx].setParent(sceneNodes[nodeIdx]);
            }
        }

        sceneRoot.propagateTransformations();
    }

    iterate(nodeFunction: (node: Node) => void, materialFunction: (material: Material) => void,
        primFunction: (primitive: Primitive) => void) {
        let nodes = [this.root];

        let lastMaterialId: number | undefined = undefined;

        while (nodes.length > 0) {
            let node = nodes.pop() as Node;
            if (node.mesh != undefined) {
                nodeFunction(node);

                for (let primitive of node.mesh.primitives) {
                    if (primitive.material.id != lastMaterialId) {
                        materialFunction(primitive.material);
                        lastMaterialId = primitive.material.id;
                    }

                    primFunction(primitive);
                }
            }

            for (let childNode of node.children) {
                nodes.push(childNode);
            }
        }
    }
}