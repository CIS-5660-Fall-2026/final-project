import GUI, { type Controller } from 'lil-gui';
import { BURST_FLOATS, BurstField, MAX_BURSTS } from './bursts';
import { checkShader, initWebGPU, showError } from './gpu';
import {
    applyPreset, defaultParams, DOMAIN_KM, hollandFromPhysics, hollandV, meshSize, packUniforms, PRESETS, SIM_DT, SIM_SIZE,
    sizedParams, spinFactor, stormSettings,
    UNIFORM_FLOATS, type Params,
} from './params';
import { findPreset, isBuiltInPreset, loadUserPresets, storeUserPresets } from './presets';
import { viewHelpHtml, viewHelpKey } from './viewHelp';
import { advectWGSL, heightfieldWGSL, renderWGSL } from './shaders/shaders';

// Storm hours simulated quickly after a reset, so the cloud shield has time to spread out.
const WARMUP_HOURS = 60;
// Simulation ticks per frame: the most allowed in normal running, and the rate during spin-up.
const MAX_STEPS_PER_FRAME = 8;
const WARMUP_STEPS_PER_FRAME = 96;
// Speed of the auto orbit: one turn around the storm in 72 s.
const ORBIT_DEG_PER_S = 5;
// Mouse controls: zoom range (view half-width, km) and drag sensitivity (degrees per pixel).
const ZOOM_MIN_KM = 40;
const ZOOM_MAX_KM = 800;
// Vertices of the projected ground grid; must match GROUND_GRID in render.wgsl.
const GROUND_GRID = [480, 300];
const TURN_DEG_PER_PX = 0.3;
const TILT_DEG_PER_PX = 0.25;

async function main() {
    const { canvas, device, context, format } = await initWebGPU();
    const params = defaultParams();

    // Optional URL overrides for any numeric or on/off setting, e.g. ?texSize=1024 on slow GPUs or
    // ?viewMode=1&viewHalfKm=300 to link straight to a particular view, ?relief3d=0 for top-down.
    // ?preset=<name> starts from a built-in or saved preset (?preset=sheared-storm); the other
    // settings in the URL then apply on top of it.
    const query = new URLSearchParams(location.search);
    const userPresets = loadUserPresets();
    const urlPreset = findPreset(query.get('preset') ?? '', userPresets);
    if (urlPreset) applyPreset(params, urlPreset.settings);
    const settings = params as unknown as Record<string, unknown>;
    for (const [key, value] of query) {
        const n = Number(value);
        if (typeof settings[key] === 'number' && value !== '' && Number.isFinite(n)) settings[key] = n;
        if (typeof settings[key] === 'boolean') settings[key] = value === '1' || value === 'true';
    }
    if (![256, 512, 1024, 2048].includes(params.texSize)) params.texSize = 2048;

    // ------------------------------------------------------------ pipelines

    const advectModule = device.createShaderModule({ label: 'advect', code: advectWGSL });
    const computeModule = device.createShaderModule({ label: 'heightfield', code: heightfieldWGSL });
    const renderModule = device.createShaderModule({ label: 'render', code: renderWGSL });
    const [advectOk, computeOk, renderOk] = await Promise.all([
        checkShader(advectModule, 'advect.cs.wgsl'),
        checkShader(computeModule, 'heightfield.cs.wgsl'),
        checkShader(renderModule, 'render.wgsl'),
    ]);
    if (!advectOk || !computeOk || !renderOk) {
        showError('Shader compilation failed', 'See the browser console for the WGSL errors.');
        return;
    }

    const advectPipeline = device.createComputePipeline({
        label: 'advect',
        layout: 'auto',
        compute: { module: advectModule, entryPoint: 'main' },
    });
    const computePipeline = device.createComputePipeline({
        label: 'heightfield',
        layout: 'auto',
        compute: { module: computeModule, entryPoint: 'main' },
    });
    const renderPipeline = device.createRenderPipeline({
        label: 'render',
        layout: 'auto',
        vertex: { module: renderModule, entryPoint: 'vs' },
        fragment: { module: renderModule, entryPoint: 'fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
    });
    // Tilted 3D relief view: a grid mesh displaced by the height field, with a depth buffer.
    const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';
    const meshPipeline = device.createRenderPipeline({
        label: 'relief mesh',
        layout: 'auto',
        vertex: { module: renderModule, entryPoint: 'vsMesh' },
        fragment: { module: renderModule, entryPoint: 'fsMesh', targets: [{ format }] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
    });
    // Sea level out to the horizon around the mesh, with the low clouds around the storm standing
    // on it: a projected grid (render.wgsl, vsGround), depth-tested against the mesh.
    const groundPipeline = device.createRenderPipeline({
        label: 'ground',
        layout: 'auto',
        vertex: { module: renderModule, entryPoint: 'vsGround' },
        fragment: { module: renderModule, entryPoint: 'fsMesh', targets: [{ format }] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
    });
    let depthTex: GPUTexture | null = null;

    const uniformData = new Float32Array(UNIFORM_FLOATS);
    const uniformBuffer = device.createBuffer({
        label: 'params',
        size: uniformData.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const sampler = device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'clamp-to-edge',
        addressModeV: 'clamp-to-edge',
    });

    // Overshooting tops: an event list on the CPU, uploaded before every simulation tick and frame.
    const bursts = new BurstField();
    const burstBuffer = device.createBuffer({
        label: 'bursts',
        size: MAX_BURSTS * BURST_FLOATS * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    // Uploads the bursts and uniforms as seen at storm time t.
    function writeFrameData(t: number, aspect: number) {
        const n = bursts.pack(sizedParams(params), t);
        packUniforms(uniformData, params, t, aspect, n);
        device.queue.writeBuffer(uniformBuffer, 0, uniformData);
        if (n > 0) device.queue.writeBuffer(burstBuffer, 0, bursts.data, 0, n * BURST_FLOATS);
    }

    // Coarse cloud field: two textures, swapped after every simulation tick.
    let simTex: GPUTexture[] = [];
    let advectBindGroups: GPUBindGroup[] = [];
    let simFront = 0;       // index of the texture holding the latest state
    let warmupSteps = 0;    // ticks still to run before the storm counts as spun up

    let heightTex: GPUTexture | null = null;
    let composeBindGroups: GPUBindGroup[] = [];
    let renderBindGroup: GPUBindGroup;
    let meshBindGroup: GPUBindGroup;
    let groundBindGroup: GPUBindGroup;

    function createHeightResources(size: number) {
        heightTex?.destroy();
        heightTex = device.createTexture({
            label: 'cloud-top height',
            size: [size, size],
            format: 'rgba16float',
            usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        });
        const view = heightTex.createView();
        composeBindGroups = simTex.map((tex) => device.createBindGroup({
            layout: computePipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: uniformBuffer } },
                { binding: 1, resource: tex.createView() },
                { binding: 2, resource: sampler },
                { binding: 3, resource: view },
                { binding: 4, resource: { buffer: burstBuffer } },
            ],
        }));
        // 'auto' layouts cannot be shared between pipelines, so each render pipeline gets its own.
        [renderBindGroup, meshBindGroup, groundBindGroup] = [renderPipeline, meshPipeline, groundPipeline].map((pipeline) => device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: uniformBuffer } },
                { binding: 1, resource: view },
                { binding: 2, resource: sampler },
            ],
        }));
    }

    // Starts the simulation from a clear sky (new textures are zero-filled) and spins it up.
    function resetSimulation() {
        simTex.forEach((tex) => tex.destroy());
        simTex = [0, 1].map((i) => device.createTexture({
            label: `coarse cloud field ${i}`,
            size: [SIM_SIZE, SIM_SIZE],
            format: 'rgba16float',
            usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        }));
        advectBindGroups = [0, 1].map((i) => device.createBindGroup({
            layout: advectPipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: uniformBuffer } },
                { binding: 1, resource: simTex[i].createView() },
                { binding: 2, resource: sampler },
                { binding: 3, resource: simTex[1 - i].createView() },
                { binding: 4, resource: { buffer: burstBuffer } },
            ],
        }));
        bursts.reset(params.seed);
        simFront = 0;
        warmupSteps = Math.round(WARMUP_HOURS * 3600 / SIM_DT);
        createHeightResources(params.texSize);
    }
    resetSimulation();

    // ------------------------------------------------------------ control panel

    let dirty = true;
    const markDirty = () => { dirty = true; };
    const gui = new GUI({ title: 'TyphoonMaster' });

    // The panel opens on a short Demo folder with the settings worth showing off. Every setting,
    // those included, also sits in its usual folder under Advanced, which starts closed. A setting
    // that appears twice listens, so both copies always show the current value.
    const restart = () => { resetSimulation(); dirty = true; };
    const presets = gui.addFolder('Presets');
    const demo = gui.addFolder('Demo');
    const advanced = gui.addFolder('Advanced');
    advanced.close();

    // Presets, above Demo: pick a built-in or saved preset and load it, save the current settings
    // under a new name, or delete a saved one. A preset holds the storm settings (not the view,
    // lighting or simulation settings, nor the storm size); loading one resets the rest of them
    // to their defaults and restarts the storm from a clear sky. Saved presets stay in this
    // browser's localStorage.
    const presetUI = { selected: urlPreset?.name ?? 'Default', newName: '' };
    const presetNames = () => [...Object.keys(PRESETS), ...userPresets.keys()];
    // Shows a message in place of a button's label for a moment.
    const flashTimers = new Map<Controller, number>();
    const flash = (ctl: Controller, label: string, message: string) => {
        window.clearTimeout(flashTimers.get(ctl));
        ctl.name(message);
        flashTimers.set(ctl, window.setTimeout(() => ctl.name(label), 2000));
    };
    const loadPreset = () => {
        const name = presetUI.selected;
        const settings = isBuiltInPreset(name) ? PRESETS[name] : userPresets.get(name);
        if (!settings) return;
        applyPreset(params, settings);
        applyPhysics();
        gui.controllersRecursive().forEach((c) => c.updateDisplay());
        resetSimulation();
        dirty = true;
    };
    const savePreset = () => {
        let name = presetUI.newName.trim().slice(0, 40);
        if (!name) {
            let n = 1;
            while (userPresets.has(`My preset ${n}`)) n++;
            name = `My preset ${n}`;
        }
        if (isBuiltInPreset(name)) {
            flash(saveCtl, SAVE_LABEL, 'Name taken by a built-in preset');
            return;
        }
        const replaced = userPresets.has(name);
        userPresets.set(name, stormSettings(params));
        const stored = storeUserPresets(userPresets);
        presetUI.selected = name;
        presetUI.newName = '';
        nameCtl.updateDisplay();
        refreshPresets();
        flash(saveCtl, SAVE_LABEL, !stored ? 'Browser storage blocked: kept until reload'
            : replaced ? `Updated "${name}"` : `Saved "${name}"`);
    };
    // Deleting asks for a second click within 3 s instead of a dialog.
    let deleteArmed = '';
    let deleteTimer = 0;
    const deletePreset = () => {
        const name = presetUI.selected;
        if (isBuiltInPreset(name)) return;
        window.clearTimeout(deleteTimer);
        if (deleteArmed !== name) {
            window.clearTimeout(flashTimers.get(deleteCtl));
            deleteArmed = name;
            deleteCtl.name(`Click again to delete "${name}"`);
            deleteTimer = window.setTimeout(() => { deleteArmed = ''; deleteCtl.name(DELETE_LABEL); }, 3000);
            return;
        }
        deleteArmed = '';
        userPresets.delete(name);
        storeUserPresets(userPresets);
        presetUI.selected = 'Default';
        refreshPresets();
        flash(deleteCtl, DELETE_LABEL, `Deleted "${name}"`);
    };
    const SAVE_LABEL = 'Save current settings';
    const DELETE_LABEL = 'Delete';
    const presetCtl = presets.add(presetUI, 'selected', presetNames()).name('Preset');
    presets.add({ loadPreset }, 'loadPreset').name('Load');
    const deleteCtl = presets.add({ deletePreset }, 'deletePreset').name(DELETE_LABEL);
    const nameCtl = presets.add(presetUI, 'newName').name('New preset name');
    const saveCtl = presets.add({ savePreset }, 'savePreset').name(SAVE_LABEL);
    // Built-in presets can't be deleted. Picking another preset also cancels a pending delete.
    function refreshPresets() {
        presetCtl.options(presetNames());
        presetCtl.updateDisplay();
        deleteCtl.enable(!isBuiltInPreset(presetUI.selected));
        if (deleteArmed && deleteArmed !== presetUI.selected) {
            deleteArmed = '';
            window.clearTimeout(deleteTimer);
            deleteCtl.name(DELETE_LABEL);
        }
    }
    presetCtl.onChange(() => refreshPresets());
    refreshPresets();

    demo.add(params, 'deltaPhPa', 5, 110, 1).name('Intensity (hPa)').listen().onChange(() => applyPhysics());
    demo.add(params, 'shearMs', 0, 20, 0.5).name('Shear (m/s)').listen().onChange(markDirty);
    // The cloud field takes hours of storm time to fill a new size, so once the slider is let
    // go the storm restarts and spins up at that size.
    demo.add(params, 'stormSize', 0.5, 1.5, 0.05).name('Storm size (×)').listen().onChange(markDirty).onFinishChange(restart);
    demo.add(params, 'eyeRatio', 0.2, 0.9, 0.01).name('Eye radius / Rmax').listen().onChange(markDirty);
    demo.add(params, 'spinVar', 0, 0.5, 0.01).name('Spin variation').listen().onChange(markDirty);
    demo.add(params, 'envCover', 0, 1, 0.01).name('Background clouds').listen().onChange(markDirty);
    demo.add(params, 'viewMode', { 'Clouds': 0, 'Wind field': 1, 'Convective activity': 2, 'Fresh cirrus': 3 }).name('View').listen().onChange(markDirty);
    demo.add(params, 'relief3d').name('3D relief view').listen().onChange(markDirty);
    // Zoom, viewing angle and panning are on the mouse (see below); this puts them back.
    const restoreView = () => {
        const d = defaultParams();
        params.viewHalfKm = d.viewHalfKm;
        params.tiltDeg = d.tiltDeg;
        params.viewHeadingDeg = d.viewHeadingDeg;
        params.viewCenterXKm = d.viewCenterXKm;
        params.viewCenterYKm = d.viewCenterYKm;
        dirty = true;
    };
    demo.add({ restoreView }, 'restoreView').name('Restore default view');
    demo.add(params, 'autoOrbit').name('Auto orbit').listen().onChange(markDirty);
    demo.add(params, 'sunAzimDeg', 0, 360, 1).name('Sun azimuth (°)').listen().onChange(markDirty);
    demo.add(params, 'timeScale', 0, 14400, 60).name('Time scale (×)').listen();
    demo.add(params, 'paused').name('Paused').listen();
    demo.add({ restart }, 'restart').name('Restart from clear sky');

    const storm = advanced.addFolder('Storm').close();
    storm.add(params, 'deltaPhPa', 5, 110, 1).name('Pressure drop (hPa)').listen().onChange(() => applyPhysics());
    storm.add(params, 'latitudeDeg', -40, 40, 0.5).name('Latitude (°)').onChange(() => applyPhysics());
    storm.add(params, 'autoFromPhysics').name('Rmax, B from physics').onChange(() => applyPhysics());
    const rmaxCtl = storm.add(params, 'rmaxKm', 8, 80, 0.5).name('Rmax (km)').onChange(markDirty);
    const bCtl = storm.add(params, 'hollandB', 0.5, 2.5, 0.01).name('Holland B').onChange(markDirty);
    function applyPhysics() {
        if (params.autoFromPhysics) {
            const fit = hollandFromPhysics(params.deltaPhPa, params.latitudeDeg);
            params.rmaxKm = Math.round(fit.rmaxKm * 10) / 10;
            params.hollandB = Math.round(fit.hollandB * 100) / 100;
            rmaxCtl.updateDisplay();
            bCtl.updateDisplay();
        }
        rmaxCtl.enable(!params.autoFromPhysics);
        bCtl.enable(!params.autoFromPhysics);
        dirty = true;
    }
    storm.add(params, 'stormSize', 0.5, 1.5, 0.05).name('Storm size (×)').listen().onChange(markDirty).onFinishChange(restart);
    storm.add(params, 'eyeRatio', 0.2, 0.9, 0.01).name('Eye radius / Rmax').listen().onChange(markDirty);
    storm.add(params, 'outflowTurn', 0, 1, 0.01).name('Outflow turning').onChange(markDirty);
    storm.add(params, 'outflowSpeed', 0, 20, 0.1).name('Outflow speed (m/s)').onChange(markDirty);
    storm.add(params, 'shearMs', 0, 20, 0.5).name('Shear (m/s)').listen().onChange(markDirty);
    storm.add(params, 'shearDirDeg', 0, 360, 1).name('Shear heading (°)').onChange(markDirty);
    storm.add(params, 'spinVar', 0, 0.5, 0.01).name('Spin variation').listen().onChange(markDirty);
    storm.add(params, 'spinPeriodH', 2, 24, 0.5).name('Spin variation period (h)').onChange(markDirty);
    applyPhysics();

    const structure = advanced.addFolder('Structure').close();
    structure.add(params, 'bandCount', 1, 6, 1).name('Rainbands').onChange(markDirty);
    structure.add(params, 'bandPitchDeg', 8, 35, 0.5).name('Spiral pitch (°)').onChange(markDirty);
    structure.add(params, 'bandStrength', 0, 1.5, 0.01).name('Band strength').onChange(markDirty);
    structure.add(params, 'cdoRadiusKm', 150, 700, 5).name('Cloud shield radius (km)').onChange(markDirty);
    structure.add(params, 'cloudLifeH', 5, 120, 1).name('Cloud lifetime (h)').onChange(markDirty);
    structure.add(params, 'eyeClear', 0, 1, 0.01).name('Eye clearing').onChange(markDirty);

    // Rate and lifetime only affect bursts that start later; the rest apply at once.
    const environment = advanced.addFolder('Environment').close();
    environment.add(params, 'envCover', 0, 1, 0.01).name('Low cloud').listen().onChange(markDirty);
    environment.add(params, 'envCirrus', 0, 1, 0.01).name('Cirrus').onChange(markDirty);
    environment.add(params, 'envCellKm', 6, 60, 1).name('Cloud cell size (km)').onChange(markDirty);
    environment.add(params, 'envInfluence', 0, 2, 0.01).name('Storm influence').onChange(markDirty);
    environment.add(params, 'envReachKm', 200, 4000, 50).name('Influence reach (km)').onChange(markDirty);
    const convection = advanced.addFolder('Convection').close();
    convection.add(params, 'burstRate', 0, 30, 0.5).name('Bursts per hour');
    convection.add(params, 'burstLifeMin', 10, 90, 1).name('Burst lifetime (min)');
    convection.add(params, 'burstSizeKm', 4, 30, 0.5).name('Burst radius (km)').onChange(markDirty);
    convection.add(params, 'overshootKm', 0, 4, 0.1).name('Overshoot (km)').onChange(markDirty);
    convection.add(params, 'ringAmpKm', 0, 1, 0.01).name('Wave amplitude (km)').onChange(markDirty);
    convection.add(params, 'ringWavelengthKm', 10, 80, 1).name('Wavelength (km)').onChange(markDirty);
    convection.add(params, 'ringSpeed', 10, 100, 1).name('Wave speed (m/s)').onChange(markDirty);

    const innerCore = advanced.addFolder('Inner core').close();
    innerCore.add(params, 'eyeWallKm', 5, 80, 1).name('Eyewall width (km)').onChange(markDirty);
    innerCore.add(params, 'eyeSides', 3, 8, 1).name('Eye corners (mesovortices)').onChange(markDirty);
    innerCore.add(params, 'eyePolygon', 0, 1, 0.01).name('Polygonal eye').onChange(markDirty);
    innerCore.add(params, 'mesoVortexMs', 0, 30, 0.5).name('Mesovortex wind (m/s)').onChange(markDirty);
    innerCore.add(params, 'eyeTurb', 0, 1, 0.01).name('Eye turbulence').onChange(markDirty);
    innerCore.add(params, 'eyeEllipse', 0, 0.5, 0.01).name('Eye ellipticity').onChange(markDirty);

    const detail = advanced.addFolder('Detail').close();
    detail.add(params, 'detailScaleKm', 4, 60, 0.5).name('Streak width (km)').onChange(markDirty);
    detail.add(params, 'detailStrength', 0, 4, 0.05).name('Strength (km)').onChange(markDirty);
    detail.add(params, 'streak', 1, 12, 0.1).name('Streakiness (length/width)').onChange(markDirty);
    detail.add(params, 'streakPitchDeg', 0, 40, 0.5).name('Streak spiral (°)').onChange(markDirty);
    detail.add(params, 'freshSmooth', 0, 1, 0.01).name('Fresh cirrus smoothness').onChange(markDirty);
    detail.add(params, 'freshLifeH', 0.5, 12, 0.1).name('Fresh cirrus life (h)').onChange(markDirty);
    detail.add(params, 'freshRadiusKm', 50, 500, 5).name('Fresh cirrus radius (km)').onChange(markDirty);
    detail.add(params, 'terrace', 0, 1, 0.01).name('Terracing').onChange(markDirty);
    detail.add(params, 'turbMs', 0, 15, 0.1).name('Turbulence (m/s)').onChange(markDirty);
    detail.add(params, 'turbScaleKm', 30, 400, 5).name('Eddy size (km)').onChange(markDirty);
    detail.add(params, 'cellSizeKm', 3, 30, 0.5).name('Cell size (km)').onChange(markDirty);
    detail.add(params, 'cellStrengthKm', 0, 3, 0.05).name('Cell strength (km)').onChange(markDirty);
    detail.add(params, 'cirrusAmpKm', 0, 2, 0.05).name('Cirrus bands (km)').onChange(markDirty);
    detail.add(params, 'cirrusWavelengthKm', 8, 80, 1).name('Cirrus band spacing (km)').onChange(markDirty);
    detail.add(params, 'seed', 0, 100, 1).name('Seed').onChange(markDirty);

    const lighting = advanced.addFolder('Lighting & view').close();
    lighting.add(params, 'viewMode', { 'Clouds': 0, 'Wind field (debug)': 1, 'Convective activity (debug)': 2, 'Fresh cirrus (debug)': 3 }).name('View').listen().onChange(markDirty);
    lighting.add(params, 'sunElevDeg', 2, 89, 0.5).name('Sun elevation (°)').onChange(markDirty);
    lighting.add(params, 'sunAzimDeg', 0, 360, 1).name('Sun azimuth (°)').listen().onChange(markDirty);
    lighting.add(params, 'exaggeration', 0.5, 20, 0.1).name('Relief exaggeration').onChange(markDirty);
    lighting.add(params, 'reliefMix', 0, 1, 0.01).name('Relief mix').onChange(markDirty);
    lighting.add(params, 'shadows').name('Shadows').onChange(markDirty);
    lighting.add(params, 'viewHalfKm', ZOOM_MIN_KM, ZOOM_MAX_KM, 5).name('View half-width (km)').listen().decimals(0).onChange(markDirty);
    lighting.add(params, 'relief3d').name('3D relief view').listen().onChange(markDirty);
    lighting.add(params, 'tiltDeg', 0, 70, 1).name('Tilt (°)').listen().onChange(markDirty);
    lighting.add(params, 'viewHeadingDeg', 0, 360, 1).name('View heading (°)').listen().decimals(0).onChange(markDirty);
    lighting.add(params, 'autoOrbit').name('Auto orbit').listen().onChange(markDirty);

    const sim = advanced.addFolder('Simulation').close();
    sim.add(params, 'timeScale', 0, 14400, 60).name('Time scale (×)').listen();
    sim.add(params, 'paused').name('Paused').listen();
    sim.add(params, 'texSize', { '256²': 256, '512²': 512, '1024²': 1024, '2048²': 2048 }).name('Resolution')
        .onChange((size: number) => { createHeightResources(size); dirty = true; });
    sim.add({ restart }, 'restart').name('Restart from clear sky');

    if (window.innerWidth < 700) gui.close();

    // ------------------------------------------------------------ mouse controls

    // Scroll zooms. Left-drag turns the 3D view: sideways for the heading, up and down for the
    // tilt. Right- or middle-drag pans, as if grabbing the ground. The panel's sliders follow.
    const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });   // no autoscroll
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const step = e.deltaMode === 1 ? 0.05 : 0.0015;   // lines or pixels
        params.viewHalfKm = clamp(params.viewHalfKm * Math.exp(e.deltaY * step), ZOOM_MIN_KM, ZOOM_MAX_KM);
        dirty = true;
    }, { passive: false });

    let drag: { mode: 'turn' | 'pan'; x: number; y: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
        drag = { mode: e.button === 0 ? 'turn' : 'pan', x: e.clientX, y: e.clientY };
        try {
            canvas.setPointerCapture(e.pointerId);   // keep the drag going outside the canvas
        } catch {
            // the pointer is already gone; the drag still works while it stays over the canvas
        }
    });
    canvas.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        drag.x = e.clientX;
        drag.y = e.clientY;
        if (drag.mode === 'turn') {
            if (!params.relief3d) return;   // the top-down view has no angle to turn
            params.viewHeadingDeg = (((params.viewHeadingDeg + TURN_DEG_PER_PX * dx) % 360) + 360) % 360;
            params.tiltDeg = clamp(params.tiltDeg - TILT_DEG_PER_PX * dy, 0, 70);
        } else {
            // The view is 2 * viewHalfKm tall at the aim point. In the 3D view, screen-right and
            // screen-up turn with the heading, and up-down movement covers more ground the more
            // the camera tilts.
            const kmPerPx = (2 * params.viewHalfKm) / Math.max(canvas.clientHeight, 1);
            let right = [1, 0];
            let ahead = [0, 1];
            let stretch = 1;
            if (params.relief3d) {
                const h = (params.viewHeadingDeg * Math.PI) / 180;
                right = [Math.cos(h), -Math.sin(h)];
                ahead = [Math.sin(h), Math.cos(h)];
                stretch = 1 / Math.cos((params.tiltDeg * Math.PI) / 180);
            }
            const half = DOMAIN_KM / 2;
            params.viewCenterXKm = clamp(params.viewCenterXKm - kmPerPx * (dx * right[0] - dy * stretch * ahead[0]), -half, half);
            params.viewCenterYKm = clamp(params.viewCenterYKm - kmPerPx * (dx * right[1] - dy * stretch * ahead[1]), -half, half);
        }
        dirty = true;
    });
    const endDrag = (e: PointerEvent) => {
        drag = null;
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    // ------------------------------------------------------------ frame loop

    const hud = document.getElementById('hud') as HTMLDivElement;
    const viewHelp = document.getElementById('viewHelp') as HTMLDivElement;
    let shownHelp = '';
    let stormTime = 0;
    let simTime = 0;        // storm time the coarse simulation has reached
    let last = performance.now();
    let fps = 0;
    let hudTimer = 0;
    // Never queue a new frame while the GPU is still busy with the last one; on slow GPUs this
    // drops frames instead of piling up latency.
    let gpuBusy = false;

    function resizeCanvas(): boolean {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
        const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
        if (canvas.width === w && canvas.height === h && depthTex) return false;
        canvas.width = w;
        canvas.height = h;
        depthTex?.destroy();
        depthTex = device.createTexture({
            label: 'relief depth',
            size: [w, h],
            format: DEPTH_FORMAT,
            usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
        return true;
    }

    function updateHud(p: Params) {
        const total = Math.floor(stormTime / 60);
        const day = Math.floor(total / 1440);
        const hh = String(Math.floor(total / 60) % 24).padStart(2, '0');
        const mm = String(total % 60).padStart(2, '0');
        // The wind right now, with the slow swing in spin.
        const spin = spinFactor(p, p.rmaxKm, stormTime);
        const vmax = hollandV(p, p.rmaxKm) * spin;
        hud.textContent =
            `storm time  day ${day} ${hh}:${mm}\n` +
            `Vmax ${vmax.toFixed(0)} m/s (spin ×${spin.toFixed(2)})   Δp ${p.deltaPhPa} hPa   Rmax ${p.rmaxKm.toFixed(0)} km\n` +
            `overshooting tops ${bursts.activeTops(stormTime)}\n` +
            `${fps.toFixed(0)} fps` + (warmupSteps > 0 ? '   spinning up…' : '');
    }

    function frame(now: number) {
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        fps = fps === 0 ? 1 / Math.max(dt, 1e-3) : fps * 0.95 + 0.05 / Math.max(dt, 1e-3);
        if (!params.paused) stormTime += dt * params.timeScale;
        // Auto orbit turns the 3D camera around the storm in real time, paused or not.
        if (params.autoOrbit && params.relief3d) {
            params.viewHeadingDeg = (params.viewHeadingDeg + ORBIT_DEG_PER_S * dt) % 360;
            dirty = true;
        }

        if (resizeCanvas()) dirty = true;

        // Fixed-tick simulation: run as many ticks as storm time has advanced, plus spin-up ticks.
        let steps = 0;
        if (!gpuBusy) {
            if (warmupSteps > 0) {
                steps = Math.min(warmupSteps, WARMUP_STEPS_PER_FRAME);
                warmupSteps -= steps;
                simTime = stormTime - steps * SIM_DT;
            } else {
                steps = Math.min(Math.floor((stormTime - simTime) / SIM_DT), MAX_STEPS_PER_FRAME);
                // If the simulation cannot keep up, drop the backlog instead of falling further behind.
                if (stormTime - simTime > 4 * MAX_STEPS_PER_FRAME * SIM_DT) simTime = stormTime - steps * SIM_DT;
            }
        }
        const recompute = !params.paused || dirty || steps > 0;

        if (recompute && !gpuBusy) {
            const aspect = canvas.width / canvas.height;
            const groupsSim = Math.ceil(SIM_SIZE / 8);
            for (let i = 0; i < steps; i++) {
                // Each tick needs its own time in the uniforms, so each is submitted separately.
                simTime += SIM_DT;
                bursts.step(sizedParams(params), simTime, SIM_DT);
                writeFrameData(simTime, aspect);
                const enc = device.createCommandEncoder();
                const apass = enc.beginComputePass({ label: 'advect' });
                apass.setPipeline(advectPipeline);
                apass.setBindGroup(0, advectBindGroups[simFront]);
                apass.dispatchWorkgroups(groupsSim, groupsSim);
                apass.end();
                device.queue.submit([enc.finish()]);
                simFront = 1 - simFront;
            }

            writeFrameData(stormTime, aspect);

            const encoder = device.createCommandEncoder();
            const pass = encoder.beginComputePass({ label: 'heightfield' });
            pass.setPipeline(computePipeline);
            pass.setBindGroup(0, composeBindGroups[simFront]);
            const groups = Math.ceil(params.texSize / 8);
            pass.dispatchWorkgroups(groups, groups);
            pass.end();
            // The wind debug view is always top-down. In the 3D view the ground pass fills
            // everything beyond the mesh's edge.
            const relief = params.relief3d && params.viewMode !== 1 && depthTex !== null;
            const rpass = encoder.beginRenderPass({
                label: relief ? 'relief mesh' : 'top-down',
                colorAttachments: [{
                    view: context.getCurrentTexture().createView(),
                    loadOp: 'clear',
                    storeOp: 'store',
                    clearValue: relief ? { r: 0.02, g: 0.11, b: 0.26, a: 1 } : { r: 0, g: 0, b: 0, a: 1 },
                }],
                depthStencilAttachment: relief ? {
                    view: depthTex!.createView(),
                    depthClearValue: 1,
                    depthLoadOp: 'clear',
                    depthStoreOp: 'discard',
                } : undefined,
            });
            if (relief) {
                rpass.setPipeline(groundPipeline);
                rpass.setBindGroup(0, groundBindGroup);
                rpass.draw((GROUND_GRID[0] - 1) * (GROUND_GRID[1] - 1) * 6);
                const n = meshSize(params);
                rpass.setPipeline(meshPipeline);
                rpass.setBindGroup(0, meshBindGroup);
                rpass.draw((n - 1) * (n - 1) * 6);
            } else {
                rpass.setPipeline(renderPipeline);
                rpass.setBindGroup(0, renderBindGroup);
                rpass.draw(3);
            }
            rpass.end();
            device.queue.submit([encoder.finish()]);
            dirty = false;
            gpuBusy = true;
            device.queue.onSubmittedWorkDone()
                .then(() => { gpuBusy = false; })
                .catch((err) => console.error('GPU work failed:', err));
        }

        hudTimer += dt;
        if (hudTimer > 0.25) {
            hudTimer = 0;
            updateHud(sizedParams(params));
        }
        // The legend of a debug view, rewritten only when its text would change.
        const helpKey = viewHelpKey(params);
        if (helpKey !== shownHelp) {
            shownHelp = helpKey;
            viewHelp.innerHTML = viewHelpHtml(params);
            viewHelp.hidden = viewHelp.innerHTML === '';
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

main().catch((err) => console.error(err));
