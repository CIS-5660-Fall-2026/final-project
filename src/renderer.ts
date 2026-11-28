import { SIZE, tileAt } from "./game";
import type { Direction, Floor, GameState, Tile } from "./game";

const tileSize = 32;
const sheets = {
  terrains: new URL("../img/terrains.png", import.meta.url),
  animates: new URL("../img/animates.png", import.meta.url),
  enemys: new URL("../img/enemys.png", import.meta.url),
  items: new URL("../img/items.png", import.meta.url),
  brave: new URL("../img/brave.png", import.meta.url),
};
type Sheet = keyof typeof sheets;

const sprites: Record<Exclude<Tile, ".">, [Sheet, number]> = {
  "#": ["animates", 11],
  D: ["animates", 5],
  M: ["enemys", 1],
  G: ["enemys", 21],
  K: ["items", 1],
  P: ["items", 21],
  W: ["items", 51],
  S: ["terrains", 6],
  E: ["terrains", 7],
};
type Facing = Direction["key"];
const playerRows: Record<Facing, number> = {
  ArrowDown: 1,
  ArrowLeft: 2,
  ArrowRight: 3,
  ArrowUp: 4,
};

const shader = /* wgsl */ `
@group(0) @binding(0) var sheet: texture_2d<f32>;
@group(0) @binding(1) var nearest: sampler;

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @location(0) sprite: vec2u) -> VertexOutput {
  let corners = array<vec2f, 6>(
    vec2f(0, 0), vec2f(0, 1), vec2f(1, 0),
    vec2f(1, 0), vec2f(0, 1), vec2f(1, 1),
  );
  let corner = corners[index];
  let cell = vec2f(f32(sprite.x % ${SIZE}u), f32(sprite.x / ${SIZE}u));
  let position = (cell + corner) * (2.0 / ${SIZE}.0);
  let texel = (vec2f(0, f32(sprite.y)) + corner) * ${tileSize}.0;

  var output: VertexOutput;
  output.position = vec4f(position.x - 1.0, 1.0 - position.y, 0, 1);
  output.uv = texel / vec2f(textureDimensions(sheet));
  return output;
}

@fragment
fn fragment(input: VertexOutput) -> @location(0) vec4f {
  return textureSample(sheet, nearest, input.uv);
}
`;

export async function createBoardRenderer(canvas: HTMLCanvasElement) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return;
  const context = canvas.getContext("webgpu");
  if (!context) return;

  const device = await adapter.requestDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();
  canvas.width = canvas.height = SIZE * tileSize;
  context.configure({ device, format, alphaMode: "opaque" });

  const module = device.createShaderModule({ code: shader });
  const pipeline = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: {
      module,
      entryPoint: "vertex",
      buffers: [{
        arrayStride: 8,
        stepMode: "instance",
        attributes: [{ shaderLocation: 0, offset: 0, format: "uint32x2" }],
      }],
    },
    fragment: {
      module,
      entryPoint: "fragment",
      targets: [{
        format,
        blend: {
          color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
          alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
        },
      }],
    },
  });
  const sampler = device.createSampler({ magFilter: "nearest", minFilter: "nearest" });
  const layout = pipeline.getBindGroupLayout(0);
  const order: Sheet[] = ["terrains", "animates", "enemys", "items", "brave"];
  const bindGroups = await Promise.all(order.map(async (sheet) => {
    const response = await fetch(sheets[sheet]);
    if (!response.ok) throw new Error(`Could not load ${sheet}.png`);
    const bitmap = await createImageBitmap(await response.blob());
    const size = { width: bitmap.width, height: bitmap.height };
    const texture = device.createTexture({
      size,
      format: "rgba8unorm",
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, size);
    bitmap.close();
    return device.createBindGroup({ layout, entries: [
      { binding: 0, resource: texture.createView() },
      { binding: 1, resource: sampler },
    ] });
  }));

  const instances = device.createBuffer({
    size: (2 * SIZE * SIZE + 1) * 8,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });

  return (floor: Floor, state: GameState, facing: Facing) => {
    const batches: Record<Sheet, number[]> = { terrains: [], animates: [], enemys: [], items: [], brave: [] };
    for (const position of floor.tiles.keys()) batches.terrains.push(position, 0);
    for (const position of floor.tiles.keys()) {
      const tile = tileAt(floor, state, position);
      if (tile === ".") continue;
      const [sheet, row] = sprites[tile];
      batches[sheet].push(position, row - 1);
    }
    batches.brave.push(state.position, playerRows[facing] - 1);

    device.queue.writeBuffer(instances, 0, new Uint32Array(order.flatMap((sheet) => batches[sheet])));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: [{
      view: context.getCurrentTexture().createView(),
      clearValue: { r: 0, g: 0, b: 0, a: 1 },
      loadOp: "clear",
      storeOp: "store",
    }] });
    pass.setPipeline(pipeline);
    pass.setVertexBuffer(0, instances);
    let firstInstance = 0;
    order.forEach((sheet, index) => {
      const count = batches[sheet].length / 2;
      if (!count) return;
      pass.setBindGroup(0, bindGroups[index]);
      pass.draw(6, count, 0, firstInstance);
      firstInstance += count;
    });
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
}
