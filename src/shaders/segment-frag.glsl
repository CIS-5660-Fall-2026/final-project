precision highp float;

uniform vec3 uColor;
varying vec3 vNormal;
varying vec2 vPos;

const vec3 LIGHT_DIR = vec3(0.5, 0.8, 0.6);
const float AMBIENT = 0.35;
const float PERIM = 0.25;
const float PERIM_THRESH = 0.45;


float perlin_noise(vec3 p);
void main() {
  vec3 n = normalize(vNormal);
  float diffuse = max(dot(n, normalize(LIGHT_DIR)), 0.0);
  float per = max(dot(n, normalize(vec3(0.,0.,1.))), 0.0);

  float noise = perlin_noise(vec3(7.*vPos, 1.));
  float lightIntensity = AMBIENT - PERIM * step(per + 0.1*noise, PERIM_THRESH) + (1.0 - AMBIENT) * step(0.2,diffuse + 0.1*noise);

  gl_FragColor = vec4(uColor * lightIntensity, 1.0);
  #include <colorspace_fragment>
}

vec3 corners[] = vec3[](
vec3(0,0,0),
vec3(1,0,0),
vec3(0,1,0),
vec3(1,1,0),
vec3(0,0,1),
vec3(1,0,1),
vec3(0,1,1),
vec3(1,1,1)
);

vec3 quint(vec3 p){
    return p*p*p*(10. + p*(-15. + 6. * p));
}

vec3 noise3(vec3 p) {
    return fract(sin(p * mat3(
        127.135, 311.7931,  74.7391,
        269.591, 183.3459, 246.1109,
        113.520, 271.9018, 124.6345
    )) * 43758.5453123);
}
float perlin_noise(vec3 point){
    vec3 corner = floor(point);
    vec3 offset = fract(point);
    float gradient0 = dot(offset - corners[0], normalize(noise3(corner + corners[0])-0.5));
    float gradient1 = dot(offset - corners[1], normalize(noise3(corner + corners[1])-0.5));
    float gradient2 = dot(offset - corners[2], normalize(noise3(corner + corners[2])-0.5));
    float gradient3 = dot(offset - corners[3], normalize(noise3(corner + corners[3])-0.5));
    float gradient4 = dot(offset - corners[4], normalize(noise3(corner + corners[4])-0.5));
    float gradient5 = dot(offset - corners[5], normalize(noise3(corner + corners[5])-0.5));
    float gradient6 = dot(offset - corners[6], normalize(noise3(corner + corners[6])-0.5));
    float gradient7 = dot(offset - corners[7], normalize(noise3(corner + corners[7])-0.5));

    float m1 = mix(gradient0, gradient1, quint(offset).x);
    float m2 = mix(gradient2, gradient3, quint(offset).x);
    float m3 = mix(gradient4, gradient5, quint(offset).x);
    float m4 = mix(gradient6, gradient7, quint(offset).x); //sic seben
    float m5 = mix(m1, m2, quint(offset).y);
    float m6 = mix(m3, m4, quint(offset).y);
    float m7 = mix(m5,m6,quint( offset).z);
    return m7 + 0.5;
}