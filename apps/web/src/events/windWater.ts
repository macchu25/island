import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type Texture } from 'three';
import { headlands } from './windBay';

const noise=`
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noiseAt(vec2 p){
    vec2 a=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(a),hash(a+vec2(1.,0.)),u.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),u.x),u.y);
  }
`;

export function baySky() {
  const material=new ShaderMaterial({
    depthWrite:false, depthTest:false,
    uniforms:{aspect:{value:1},horizon:{value:.26}},
    vertexShader:`
      varying vec2 p;
      void main(){p=vec2(uv.x,1.-uv.y); gl_Position=vec4(position.xy,1.,1.);}
    `,
    fragmentShader:`
      varying vec2 p;
      uniform float aspect,horizon;
      ${noise}
      void main(){
        vec2 q=vec2((p.x-.535)*aspect,p.y);
        float d=length(q-vec2(0.,horizon-.136));
        float height=smoothstep(-.03,horizon,p.y);
        vec3 sky=mix(vec3(.18,.47,.675),vec3(1.,.67,.464),height);
        vec2 u=q*vec2(6.,14.);
        float cloud=.59*noiseAt(u)+.29*noiseAt(u*2.6)+.12*noiseAt(u*7.);
        sky=mix(sky,mix(vec3(.98,.87,.8),vec3(1.,.98,.87),smoothstep(.49,.77,cloud)),.77*smoothstep(.47,.65,cloud));
        sky+=vec3(.38,.13,.01)*exp(-d*4.);
        sky+=vec3(.53,.21,.03)*exp(-d*13.);
        sky=mix(sky,vec3(1.,1.,.88),1.-smoothstep(.036,.0376,d));
        gl_FragColor=vec4(sky,1.);
      }
    `,
  });
  const sky=new Mesh(new PlaneGeometry(2,2),material);
  sky.renderOrder=-10;
  sky.frustumCulled=false;
  return sky;
}

export function bayWater(reflection:Texture) {
  const material=new ShaderMaterial({
    uniforms:{
      reflection:{value:reflection},size:{value:new Vector2()},seconds:{value:0},
      hull:{value:new Vector3()},shores:{value:headlands.map(([x,z,r])=>new Vector3(x,z,r))},
    },
    vertexShader:`
      varying vec2 sea;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        sea=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader:`
      varying vec2 sea;
      uniform vec2 size;
      uniform vec3 hull,shores[${headlands.length}];
      uniform sampler2D reflection;
      uniform float seconds;
      ${noise}
      void main(){
        float t=seconds;
        vec2 uv=gl_FragCoord.xy/size;
        vec2 p=sea;
        float depth=smoothstep(0.,45.,-p.y);
        float swell=noiseAt(p*vec2(.56,.84)+vec2(t*.36,t*.23));
        float wave=noiseAt(p*vec2(1.79,5.41)+swell*2.+vec2(t*.36,-t*.8));
        float ripple=noiseAt(p*vec2(6.36,26.4)+2.*wave+vec2(t,-1.95*t));
        float froth=(swell-.5)*.57+(wave-.5)*.31+(ripple-.5)*.12;
        float d=50.;
        for(int i=0;i<${headlands.length};i++){
          vec3 s=shores[i];
          d=min(d,length((p-s.xy)*vec2(1.,1.17))-s.z);
        }
        d+=froth*1.61;
        float coast=1.-smoothstep(.04,3.32,d);
        vec3 water=mix(vec3(.022,.32,.5),vec3(.082,.73,.74),clamp(swell*1.4-depth*.6,0.,1.));
        water=mix(water,vec3(.36,.897,.74),coast*.88);
        water+=vec3(.08,.21,.18)*(wave-.5)+vec3(.041,.105,.09)*(ripple-.5);
        vec2 reflected=vec2(uv.x,1.-uv.y)+vec2((wave-.5)*.024,froth*.112);
        vec4 image=texture2D(reflection,reflected);
        float opacity=.35+depth*.35+wave*.15;
        water=mix(water,sqrt(max(image.rgb,vec3(0.)))*vec3(.76,.95,.99),image.a*opacity);
        float surf=(1.-smoothstep(.07,.155,abs(d-.29)))+.74*(1.-smoothstep(.05,.115,abs(d-.63)));
        water+=vec3(.69,.92,.9)*surf*smoothstep(.14,.73,ripple);
        float sun=exp(-abs(uv.x-.535+froth*.065)*18.);
        float shimmer=smoothstep(.64,.81,.49*wave+.51*ripple);
        water+=vec3(.63,.32,.074)*sun*(.29+wave*.51+shimmer*1.19);
        water+=vec3(1.,.843,.51)*shimmer*(.19+sun*.65);
        water=mix(water,vec3(.99,.792,.576),depth*(.23+.43*sun));
        vec2 rel=p-vec2(hull.x,0.);
        vec2 dir=vec2(cos(hull.y),-sin(hull.y));
        vec2 q=vec2(dot(rel,dir),dot(rel,vec2(-dir.y,dir.x)));
        float wake=abs(q.y)-.51+.164*q.x*q.x;
        float edge=abs(wake+.16*froth);
        float flow=abs(abs(q.y)-.22+min(0.,q.x+1.32)*.32+froth*.5);
        float trail=(1.-smoothstep(.06,.27,flow))*smoothstep(1.,1.8,-q.x)*(1.-smoothstep(1.55,3.7,-q.x));
        water*=1.-.55*exp(-.5*q.x*q.x-1.93*q.y*q.y);
        water+=vec3(.73,.97,.98)*(.22+.73*ripple)*( .48*(1.-smoothstep(.02,.16,edge))+trail*(.42+abs(hull.z)*.21));
        gl_FragColor=vec4(water,1.);
      }
    `,
  });
  const water=new Mesh(new PlaneGeometry(230,172),material);
  water.rotation.x=-Math.PI/2;
  water.position.z=-62;
  return water;
}
