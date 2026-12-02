varying vec3 vNormal;
varying vec2 vPos;

const float STEPS = 5.0;
const float blendperc = 0.65;

mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(
     c,  s, 0.0,
    -s,  c, 0.0,
     0.0, 0.0, 1.0
  );
}

void main() {
  vPos = position.xy;
  float angle = atan(modelMatrix[0].y, modelMatrix[0].x);
  float stepSize = 2.0 * 3.1415926535 / STEPS;
  float t = angle / stepSize;
  float blend = smoothstep(blendperc, 1.0, fract(t));
  float qAngle = (floor(t) + blend) * stepSize;
  vNormal = normalize(rotZ(qAngle) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}