import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type Texture } from 'three';
import { BUOYS } from './moonless';
import { LIGHT, shores } from './nightHarbour';

const noise = `
  float hash(vec2 p) {
    vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float n(vec2 p) {
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
      mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
  }
  float f(vec2 p) {return .54*n(p)+.27*n(p*2.32)+.13*n(p*5.86)+.06*n(p*12.3);}
`;

export function nightSky() {
  const sky=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    depthWrite:false,depthTest:false,
    uniforms:{aspect:{value:1},time:{value:0},horizon:{value:.35}},
    vertexShader:`
      varying vec2 v;
      void main(){ v=vec2(uv.x,1.-uv.y); gl_Position=vec4(position.xy,1.,1.); }
    `,
    fragmentShader:`
      varying vec2 v;
      uniform float aspect,time,horizon;
      ${noise}
      float stars(vec2 p, float density, float cutoff) {
        vec2 cell=floor(p*density);
        float id=hash(cell);
        vec2 d=fract(p*density)-.17-.66*vec2(hash(cell+7.3),hash(cell+53.91));
        float r=length(d);
        float br=smoothstep(cutoff,1.,id)*(.8+.2*sin(time*1.49+298.*id));
        float rays=(1.-smoothstep(.01,.025,min(abs(d.x),abs(d.y))))*max(0.,1.-r*4.);
        float star=1.-smoothstep(.003,.034+.027*br,r);
        return br*(star+.28*exp(-r*9.)+.64*step(.986,id)*rays);
      }
      void main() {
        vec2 p=vec2((v.x-.5)*aspect,v.y-horizon);
        float haze=exp(-abs(p.y)*7.);
        vec3 c=mix(vec3(.019,.028,.121),vec3(.169,.233,.527),haze);
        c+=vec3(.033,.271,.268)*haze*exp(-abs(p.x+.122)*3.6);
        c+=vec3(.373,.112,.247)*haze*exp(-abs(p.x-.301)*3.7);
        vec2 q=mat2(.77,.638,-.638,.77)*p;
        q.y+=.135+.061*(f(p*9.)-.5);
        float mist=f(q*vec2(4.,11.)+f(p*12.));
        float dust=f(q*vec2(12.,33.)+mist*3.);
        float galaxy=exp(-abs(q.y)*10.)*(.22+.71*mist+.68*dust);
        float rift=exp(-abs(q.y+.015+mist*.062)*64.)*smoothstep(.28,.61,dust);
        c+=mix(vec3(.133,.25,.538),vec3(.673,.344,.563),mist)*
          galaxy*(.24+mist*.53+dust*.53)*(1.-.84*rift);
        c+=vec3(.54,.86,1.)*pow(dust,3.)*galaxy;
        c+=vec3(.86,.939,1.)*(stars(p,18.,.899)+.85*stars(p+5.,52.,.842)+
          .84*stars(p-13.,137.,.45)*galaxy)*(1.-.53*haze);
        float w=f(p*vec2(5.6,53.)+vec2(time*.004,0.));
        c+=vec3(.13,.159,.22)*smoothstep(.49,.77,w)*haze;
        c+=(hash(gl_FragCoord.xy)-.5)*(.018+.106*galaxy);
        gl_FragColor=vec4(c,1.);
      }
    `,
  }));
  sky.renderOrder=-10;
  sky.frustumCulled=false;
  return sky;
}

export function nightLake(reflection:Texture) {
  const water=new Mesh(new PlaneGeometry(340,174),new ShaderMaterial({
    uniforms:{
      reflection:{value:reflection},size:{value:new Vector2()},time:{value:0},
      spot:{value:new Vector2()},lamps:{value:BUOYS.map(([x,z])=>new Vector2(x,z))},
      banks:{value:shores.map(([x,z,r])=>new Vector3(x,z,r))},
    },
    vertexShader:`
      varying vec2 sea;
      void main() {
        vec4 world=modelMatrix*vec4(position,1.);
        sea=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader:`
      varying vec2 sea;
      uniform sampler2D reflection;
      uniform vec2 size,spot,lamps[${BUOYS.length}];
      uniform vec3 banks[${shores.length}];
      uniform float time;
      ${noise}
      void main(){
        vec2 uv=gl_FragCoord.xy/size;
        float depth=smoothstep(0.,26.,-sea.y);
        float swell=n(sea*vec2(.68,1.26)+time*vec2(.089,-.146));
        float fold=n(sea*vec2(1.28,5.9)+swell*1.72+time*vec2(-.16,.61));
        float ripple=n(sea*vec2(3.41,18.05)+fold*1.26+time*vec2(.29,-.73));
        float k=.31*swell+.39*fold+.30*ripple-.5;
        float glitter=smoothstep(.656,.841,fold*.47+ripple*.53);
        float d=60.;
        for(int i=0;i<${shores.length};i++) d=min(d,length(sea-banks[i].xy)-banks[i].z);
        d+=k*.62;
        float bank=1.-smoothstep(.16,2.25,d);
        vec2 uvMirror=vec2(uv.x,1.-uv.y)+vec2(.016*(fold-.5),k*.135)*(1.-.72*depth);
        vec4 ref=texture2D(reflection,clamp(uvMirror,.001,.999));
        vec3 c=mix(vec3(.018,.061,.153),vec3(.116,.297,.473),depth);
        c+=vec3(.092,.111,.219)*exp(-abs(sea.x-1.+k)*.45);
        c=mix(c,sqrt(max(ref.rgb,vec3(0.)))*vec3(.83,.89,1.),ref.a*(.65+.18*depth));
        c+=vec3(.014,.275,.273)*bank*(.77+.37*swell);
        c+=vec3(.066,.171,.196)*k;
        c+=vec3(.171,.323,.488)*glitter*(.63+.52*bank);
        float foam=1.-smoothstep(.017,.093,abs(d-.092));
        foam+=.5*(1.-smoothstep(.024,.066,abs(d-.38)));
        c+=vec3(.24,.703,.731)*foam*smoothstep(.295,.77,ripple);
        for(int i=0;i<${BUOYS.length};i++){
          vec2 d=sea-lamps[i];
          float r=length(d)+.11*k;
          float ring=1.-smoothstep(.016,.058,abs(r-.732-.083*sin(time*2.3)));
          ring+=.56*(1.-smoothstep(.018,.064,abs(r-1.04-.066*sin(time*2.3))));
          c+=vec3(.166,.866,.846)*(ring*(.14+.31*fold)+exp(-r*1.67)*.66);
        }
        vec2 axis=normalize(spot-vec2(${LIGHT[0]},${LIGHT[2]}));
        vec2 delta=sea-spot;
        float dist=length(vec2(dot(delta,axis)*.49,dot(delta,vec2(-axis.y,axis.x))))+k*.31;
        c+=vec3(.953,.661,.238)*(exp(-dist*1.38)*(.73+glitter)+
          (1.-smoothstep(.42,1.21,dist))*(.151+.22*fold));
        c=mix(c,vec3(.163,.311,.514),depth*.354);
        gl_FragColor=vec4(c,1.);
      }
    `,
  }));
  water.rotation.x=-Math.PI/2;
  water.position.z=-68;
  return water;
}
