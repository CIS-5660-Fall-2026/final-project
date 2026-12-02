varying vec3 vNormal;
varying vec2 vPos;
void main() {
  vPos = position.xy;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
