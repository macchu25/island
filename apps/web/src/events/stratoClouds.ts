import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, PlaneGeometry, RedFormat, RepeatWrapping,
  Scene, ShaderMaterial, WebGLRenderTarget, type Camera, type WebGLRenderer } from 'three';
import { randomSequence } from '../cloud/geometry';

// The camera is fixed. Integrate light through the volume once on entry,
// keeping premultiplied radiance and opacity for two wind layers.
const screenVertex = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy, 1., 1.);
  }
`;
const noise = `
  uniform highp sampler3D cells;
  float n(vec3 p) {
    vec3 f = fract(p);
    return texture(cells, (floor(p) + f*f*(3.-2.*f) + .5) / 64.).r;
  }
  float turbulence(vec3 p) {
    return .51*n(p) + .26*n(p.zxy*2.13) + .14*n(p.yzx*4.31) + .09*n(p*9.23);
  }
`;
const sunlight = `
  const vec2 sun = vec2(.705, .257);
  const float width = 1.83;
  vec3 horizon(float d) {
    return mix(vec3(.79,.56,.66), vec3(1.1,.78,.47), exp(-2.85*d));
  }
`;

const cloudPass = `
  varying vec2 coord;
  uniform vec2 range;
  ${noise}
  ${sunlight}
  float rise(vec2 delta, vec2 axes) {
    vec2 d = delta / axes;
    return exp(-dot(d,d));
  }
  // Towers flank an open channel in the direction of the sun.
  float bank(vec3 p) {
    vec2 q = p.xz;
    float h = 5.35*rise(q-vec2(-6.7,10.8),vec2(3.5,4.3))
            + 3.45*rise(q-vec2(6.6,8.7),vec2(2.75,4.1))
            + 1.45*rise(q-vec2(-2.7,5.8),vec2(2.2,1.6))
            + 1.26*rise(q-vec2(2.6,4.6),vec2(1.9,1.35))
            + 5.25*rise(q-vec2(16.,21.),vec2(6.,6.))
            + 4.15*rise(q-vec2(-5.8,22.),vec2(6.,5.));
    vec3 v = p*vec3(.42,.5,.37)+vec3(14.7,8.3,24.2);
    return h - 3.36 - p.y + 3.3*(n(v)-.5) + 1.74*(n(v.yzx*2.17)-.5);
  }
  float density(vec3 p, float base) {
    vec3 v = p*1.89;
    float d = base + .97*(n(v)-.5) + .51*(.42-abs(2.*n(v.zxy*2.17)-1.))
                   + .28*(n(v.yzx*4.93)-.53) + .17*(n(v*11.4)-.53);
    return smoothstep(-.27,.56,d);
  }
  float occlusion(vec3 p, vec3 light) {
    vec3 q = p + .21*light;
    float depth = .54*density(q,bank(q));
    depth += .85*smoothstep(-.44,.62,bank(p+.62*light));
    depth += 1.2*smoothstep(-.7,.93,bank(p+1.39*light));
    depth += 1.6*smoothstep(-.85,1.1,bank(p+3.3*light));
    return depth;
  }
  void main() {
    // Overscan gives both layers room to move independently.
    vec2 uv = (coord-.5)*1.12+.5;
    vec3 ray = vec3((uv.x-.5)*width, uv.y-.64, 1.);
    vec3 light = normalize(vec3((sun.x-.5)*width, .23, 1.));
    float d = length((uv-vec2(sun.x,1.-sun.y))*vec2(width,1.));
    float scatter = exp(-3.85*d);
    vec3 haze = horizon(d);
    float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    vec4 sum = vec4(0.);
    float stepSize = (range.y-range.x)/96.;
    for (int i=0; i<96; i++) {
      float z = range.x + (float(i)+jitter)*stepSize;
      vec3 p = ray*z;
      if (p.y>3.7 || sum.a>.996) break;
      float base = bank(p);
      if (base< -1.5) continue;
      float rho = density(p,base);
      if (rho < .002) continue;
      float shadow = occlusion(p,light);
      float direct = exp(-1.48*shadow);
      float bounce = exp(-.43*shadow);
      float height = smoothstep(-5.,2.1,p.y);
      float indirect = .12+.41*height+.27*bounce+.18*(1.-rho)+.15*n(p*2.8);
      vec3 ambient = mix(vec3(.085,.18,.37),vec3(.56,.65,.89),indirect);
      vec3 lit = ambient + vec3(1.,.62,.31)*(.77*direct+.28*bounce)*(.86+scatter);
      lit += vec3(.46,.31,.2)*scatter*(1.-rho);
      lit = mix(lit, haze, 1.-exp(-.025*max(0.,z-4.)*(1.+scatter)));
      float opacity = (1.-sum.a)*(1.-exp(-rho*stepSize*3.8));
      sum += vec4(lit,1.)*opacity;
    }
    gl_FragColor = sum;
  }
`;

const skyPass = `
  varying vec2 coord;
  uniform sampler2D distant, nearby;
  uniform float seconds, aspect;
  ${noise}
  ${sunlight}
  void main() {
    // Frame the same cloud valley in a narrow preview without stretching it.
    float span = clamp(aspect/width,.42,1.04);
    float x = (coord.x-.5)*span+.5+.102*(1.-span);
    vec2 uv = vec2(x,1.-coord.y);
    vec2 delta = (uv-sun)*vec2(aspect/span,1.);
    float d = length(delta);
    vec3 sky = mix(vec3(.055,.13,.32),vec3(.29,.49,.74),smoothstep(-.03,.26,uv.y));
    sky = mix(sky, horizon(d), smoothstep(.115,.37,uv.y));
    // High, wind-sheared cirrus and tapering streaks of sunlight.
    vec3 drift = vec3(uv.x*4.5 + seconds*.017, uv.y*35., seconds*.016);
    drift.y += 3.4*n(drift*.21)+.43*n(drift);
    float veil = smoothstep(.42,.81,turbulence(drift))*(1.-smoothstep(.17,.42,uv.y));
    sky = mix(sky, vec3(1.,.81,.75),veil*(.21+.57*smoothstep(.03,.34,uv.y)));
    sky += vec3(1.,.53,.21)*(.365*exp(-d*6.4)+.62*exp(-d*21.));
    sky += vec3(.63,.54,.36)*(1.-smoothstep(.026,.028,d));
    vec2 wind = vec2(sin(seconds*.14),cos(seconds*.12));
    vec3 p = vec3(uv*vec2(9.,13.),seconds*.033);
    vec2 eddy = vec2(n(p),n(p.zxy+19.))-.5;
    vec2 st = (vec2(x,coord.y)-.5)/1.12+.5;
    vec4 farBank = textureLod(distant,st+wind*vec2(.007,.002)+eddy*.004,.92);
    vec4 front = textureLod(nearby,st+wind*vec2(.027,.006)+eddy*.009,.43);
    sky = farBank.rgb + sky*(1.-farBank.a);
    sky = front.rgb + sky*(1.-front.a);
    vec2 dir = delta/max(.001,d);
    float ray = turbulence(vec3(dir*11.,seconds*.04));
    sky += vec3(.95,.51,.24)*exp(-d*3.8)*(.07+ray*.35);
    gl_FragColor = vec4(sky,1.);
  }
`;

export function dawnClouds(gl:WebGLRenderer, camera:Camera) {
  const random = randomSequence(6127);
  const data = Uint8Array.from({length:64**3},()=>random()*256);
  const cells = new Data3DTexture(data,64,64,64);
  cells.format = RedFormat;
  cells.wrapS = cells.wrapT = cells.wrapR = RepeatWrapping;
  cells.magFilter = cells.minFilter = LinearFilter;
  cells.needsUpdate = true;
  const volume = {value:cells}, seconds = {value:0}, aspect = {value:1};
  const geometry = new PlaneGeometry(2,2);
  const range = {value:[0,0]};
  const pass = new ShaderMaterial({
    uniforms:{cells:volume,range}, depthTest:false, depthWrite:false, blending:NoBlending,
    vertexShader:screenVertex, fragmentShader:cloudPass,
  });
  const slice = new Mesh(geometry,pass);
  slice.frustumCulled = false;
  const bake = new Scene();
  bake.add(slice);
  const previous = gl.getRenderTarget();
  function integrate(w:number, h:number, near:number, far:number) {
    // Downsample the distant, sparsely sampled bank to soften ray jitter.
    const target = new WebGLRenderTarget(w,h,{
      depthBuffer:false, generateMipmaps:true, minFilter:LinearMipmapLinearFilter,
    });
    range.value = [near,far];
    gl.setRenderTarget(target);
    gl.render(bake,camera);
    return target;
  }
  const distant = integrate(1120,624,14,55);
  const nearby = integrate(1568,864,2,14);
  gl.setRenderTarget(previous);
  pass.dispose();
  const sky = new Mesh(geometry,new ShaderMaterial({
    uniforms:{cells:volume,distant:{value:distant.texture},nearby:{value:nearby.texture},seconds,aspect},
    vertexShader:screenVertex,fragmentShader:skyPass,depthTest:false,depthWrite:false,
  }));
  sky.frustumCulled=false;
  sky.renderOrder=-20;
  const ribbon = new Mesh(new PlaneGeometry(15,3.8),new ShaderMaterial({
    uniforms:{cells:volume,seconds,rare:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 coord;
      uniform float seconds,rare;
      ${noise}
      void main(){
        vec2 q=2.*coord-1.;
        q.y+=.12*sin(q.x*4.2+seconds*.58);
        vec3 p=vec3(q.x*3.+seconds*.24,q.y*3.46,seconds*.09+5.);
        float curl=turbulence(p+vec3(0.,n(p*1.3),.3));
        float depth=1.-smoothstep(.14,1.,length(q*vec2(.9,1.23))+.53-curl);
        vec3 tint=mix(vec3(.09,.59,.85),vec3(1.,.54,.22),rare);
        vec3 color=mix(tint,vec3(.99,.96,1.),smoothstep(.34,.79,curl+.21*q.y));
        gl_FragColor=vec4(color,depth*smoothstep(.17,.67,curl)*.95);
      }
    `,
  }));
  return {sky,seconds,aspect,ribbon,dispose(){
    distant.dispose(); nearby.dispose(); cells.dispose();
    sky.material.dispose(); geometry.dispose();
    ribbon.material.dispose(); ribbon.geometry.dispose();
  }};
}
