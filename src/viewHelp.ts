// How to read each debug view: a short legend shown under the HUD in the top-left corner while
// that view is on. The colors match the shaders (render.wgsl, windDebug and the overlays at the
// end of shadePoint); the canvas is not sRGB, so shader values are display values.

import type { Params } from './params';

const css = (r: number, g: number, b: number) =>
    `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;

// windDebug: navy at calm, blue by 18 m/s, yellow by 39 m/s, red from 60 m/s.
const WIND_RAMP = `linear-gradient(to right, ${css(0.02, 0.03, 0.12)} 0%, ${css(0.05, 0.35, 0.75)} 30%, `
    + `${css(0.95, 0.85, 0.25)} 65%, ${css(0.85, 0.12, 0.1)} 100%)`;
const CONVECTION = css(1.0, 0.45, 0.1);
const FRESH = css(0.1, 0.8, 1.0);

const swatch = (color: string) => `<span class="swatch" style="background:${color}"></span>`;

// Changes whenever the legend's text would, so the page only rewrites it then.
export function viewHelpKey(p: Params): string {
    return `${p.viewMode}|${p.relief3d}|${p.latitudeDeg >= 0}|${p.freshLifeH}`;
}

// The legend for the current view, or '' for the normal cloud view.
export function viewHelpHtml(p: Params): string {
    switch (p.viewMode) {
        case 1: {
            const turn = p.latitudeDeg >= 0 ? 'counterclockwise' : 'clockwise';
            return `<h2>Wind field</h2>`
                + `<div class="ramp" style="background:${WIND_RAMP}"></div>`
                + `<div class="ramp-labels"><span>0</span><span>20</span><span>40</span><span>60+ m/s</span></div>`
                + `<p><b>Color:</b> wind speed at cloud-top level, the wind that carries the clouds.</p>`
                + `<p><b>Arrows:</b> which way it blows; longer is faster, up to full length at 35 m/s.</p>`
                + `<p><b>White circle:</b> Rmax, the radius of the strongest wind.</p>`
                + `<p>Near the core the wind circles the eye ${turn} and spirals outward. Far out, the `
                + `outflow bends it the other way. Shear and turbulence are included.</p>`
                + (p.relief3d ? `<p class="note">This view is always top-down; 3D relief is off while it is shown.</p>` : '');
        }
        case 2:
            return `<h2>Convective activity</h2>`
                + `<p>${swatch(CONVECTION)}<b>Orange tint:</b> active convection, where towers are rising `
                + `now. Stronger orange means more active.</p>`
                + `<p>It builds along the rainbands and under overshooting tops, and a little in the `
                + `eyewall. It drifts with the cloud and fades over about 1.5 h as the cloud spreads out.</p>`
                + `<p>Where it is strong the cloud is drawn as lumpy cauliflower cells; untinted cloud `
                + `is smooth or streaked.</p>`;
        case 3:
            return `<h2>Fresh cirrus</h2>`
                + `<p>${swatch(FRESH)}<b>Cyan tint:</b> fresh cirrus, ice cloud just spread out from the `
                + `top of the eyewall or an overshooting top. Stronger cyan means fresher.</p>`
                + `<p>Fresh cirrus is drawn as a smooth canopy. It ages over about ${p.freshLifeH} h `
                + `(Fresh cirrus life) and breaks up into the rougher, streaked texture as the tint fades.</p>`
                + `<p>The eyewall puts it out in pulses, so smooth patches come and go.</p>`;
        default:
            return '';
    }
}
