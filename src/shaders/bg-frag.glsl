precision highp float;

varying vec2 vUv;

const vec3 TOP_COLOR = vec3(0.56, 0.80, 0.96);
const vec3 BOTTOM_COLOR = vec3(0.84, 0.94, 0.99);

void main() {
  vec3 col = mix(BOTTOM_COLOR, TOP_COLOR, smoothstep(0.0, 1.0, vUv.y));
  gl_FragColor = vec4(col, 1.0);
}
