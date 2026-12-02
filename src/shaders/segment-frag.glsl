precision highp float;

uniform vec3 uColor;
varying vec3 vNormal;

const vec3 LIGHT_DIR = vec3(0.5, 0.8, 0.6);
const float AMBIENT = 0.35;

void main() {
  vec3 n = normalize(vNormal);
  float diffuse = max(dot(n, normalize(LIGHT_DIR)), 0.0);
  float lightIntensity = AMBIENT + (1.0 - AMBIENT) * diffuse;

  gl_FragColor = vec4(uColor * lightIntensity, 1.0);
  #include <colorspace_fragment>
}
