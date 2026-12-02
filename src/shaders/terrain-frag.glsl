
precision highp float;
uniform sampler2D uHeights;
uniform float uCount;
uniform float uWidth;
uniform vec3 uGrass, uDirt, uDeep;
varying vec2 vUv;

void main() {
    float t = clamp(vUv.x / uWidth + 0.5, 0.0, 1.0);
    float u = (t * (uCount - 1.0) + 0.5) / uCount;
    float surface = texture2D(uHeights, vec2(u, 0.5)).r;
    float depth = surface - vUv.y;

    vec3 col = mix(uDirt, uDeep, smoothstep(0.0, 7.0, depth));
    col = mix(uGrass, col, smoothstep(0.25, 0.25, depth));

    gl_FragColor = vec4(col, 1.0);
}
