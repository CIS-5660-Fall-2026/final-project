
precision highp float;
uniform sampler2D uHeights;
uniform float uCount;
uniform float uWidth;
uniform vec3 uGrass, uDirt, uDeep;
varying vec2 vUv;

float noise1(vec3 point){
    return fract(sin(dot(point, vec3(12.9898, 78.233, 193.31419))) * 43758.5453);
}

float noise1(vec2 point){
    return fract(sin(dot(point, vec2(12.9898, 78.233))) * 43758.5453);
}

float noise1(float x, float y){
    return noise1(vec2(x,y));
}

vec3 nearest_rng_point(vec3 point){
    //Random grid originating point, used for voronoi and worley shaders.
    //For every integer vec3, hashes an offset from 0-1 in all 3 axes.
    float min_dist = 10000000.0;
    vec3 min_point = vec3(0.1,0.,0.);//for some reason putting a 0.1 here changes something.
    for(int i = -1; i <= 1; i++){
        for(int j = -1; j <= 1; j++){
            for(int k = -1; k <= 1; k++){
                //Sample an offset consistent to all frag neighbors ( because of floor(`) )
                vec3 ivec = floor(point + vec3(i,j,k));
                float pz = noise1(ivec.x,ivec.y);
                float py = noise1(ivec.z,ivec.x);
                float px = noise1(ivec.y,ivec.z);
                vec3 worley_point = ivec + vec3(px,py,pz);
                //The min dist for worley noise
                float worley_dist = distance(point, worley_point);
                if(worley_dist < min_dist){
                    min_dist = worley_dist;
                    min_point = worley_point;
                }

            }
        }   
    }
    return min_point;
}

float voronoi_noise_frag(vec3 point){
    //A hash of the point creates a voronoi pattern.
    //TODO: floating point errors should affect this hash.
    //Not sure why they dont.
    vec3 rng_point = 1.*nearest_rng_point(point);
    return 0.8 * noise1(rng_point) + 0.2; //Ranged 0.2-1.0 because it looks better
}



void main() {
    float t = clamp(vUv.x / uWidth + 0.5, 0.0, 1.0);
    float u = (t * (uCount - 1.0) + 0.5) / uCount;
    float surface = texture2D(uHeights, vec2(u, 0.5)).r;
    float depth = surface - vUv.y;

    float dsc = 1.25;
    vec3 voronoi = nearest_rng_point(vec3(dsc*vUv, 0.))/dsc;

    vec3 col = mix(uDirt, uDeep, smoothstep(0.0, 7.0, surface - voronoi.y));

    float gsc = 2.5;
    voronoi = nearest_rng_point(vec3(gsc*vUv, 2.))/gsc;
    vec3 cvoronoi = nearest_rng_point(vec3(1.5*vUv, 1.))/1.5;
    float factor = 0.8 + 0.45*noise1(cvoronoi);
    col = mix(factor*uGrass, col, step(0.45, surface - voronoi.y));

    gl_FragColor = vec4(col, 1.0);
}
