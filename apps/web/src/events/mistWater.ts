import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type Texture } from 'three';
import { banks } from './mistCoast';
import { gateX, gateZ } from './mistShrine';

const noise=`
  float hash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float n(vec2 p) {
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
      mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
  }
  float f(vec2 p) {return .55*n(p)+.29*n(p*2.41)+.16*n(p*5.56);}
`;
const moon=.533;
export function mistSky(){
  const sky=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms:{aspect:{value:1},horizon:{value:0}},
    depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 p;
      void main(){p=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,1.,1.);}
    `,
    fragmentShader:`
      varying vec2 p;
      uniform float aspect,horizon;
      ${noise}
      void main(){
        vec2 q=vec2((p.x-${moon})*aspect,p.y-horizon+.117);
        float d=length(q);
        vec3 sky=mix(vec3(.066,.088,.244),vec3(.411,.317,.667),smoothstep(-.06,.155,p.y));
        sky=mix(sky,vec3(.984,.608,.736),smoothstep(.07,horizon+.04,p.y));
        vec2 stars=vec2(p.x*aspect,p.y)*71.;
        float a=hash(floor(stars));
        sky+=step(.866,a)*.72*(1.-smoothstep(.003,.115,length(fract(stars)-.5)))*(1.-smoothstep(.09,.26,p.y));
        float haze=f(q*vec2(5.,29.)+3.19);
        sky=mix(sky,vec3(.948,.611,.815),smoothstep(.48,.81,haze)*smoothstep(.01,.164,p.y));
        sky+=vec3(.56,.39,.246)*exp(-9.7*d);
        sky+=vec3(.082,.085,.13)*exp(-62.*abs(d-.067));
        sky=mix(sky,vec3(1.,.963,.856)-.078*f(q*66.),1.-smoothstep(.049,.0504,d));
        gl_FragColor=vec4(sky,1.);
      }
    `
  }));
  sky.frustumCulled=false;
  sky.renderOrder=-10;
  return sky;
}

export function mistWater(reflection:Texture) {
  const shores=[...banks.map(([x,z,r])=>new Vector3(x,z,r)),
    new Vector3(gateX-1.82,gateZ,.48),new Vector3(gateX+1.82,gateZ,.48)];
  const sea=new Mesh(new PlaneGeometry(260,154),new ShaderMaterial({
    uniforms:{shores:{value:shores},reflection:{value:reflection},size:{value:new Vector2()},time:{value:0}},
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
      uniform float time;
      uniform vec3 shores[${shores.length}];
      uniform vec2 size;
      uniform sampler2D reflection;
      ${noise}
      void main(){
        float t=time;
        vec2 uv=gl_FragCoord.xy/size;
        float deep=smoothstep(1.,31.,-sea.y);
        float swell=n(sea*vec2(.71,1.09)+vec2(.083*t,-.11*t));
        float folds=n(sea*vec2(1.36,6.59)+vec2(-t*.24,t*.56)+swell*2.);
        float ripple=n(sea*vec2(3.17,16.12)+folds*1.48+vec2(t*.26,-t*.74));
        float w=(swell-.5)*.33+(folds-.5)*.41+(ripple-.5)*.26;
        float d=60.;
        for(int i=0;i<${shores.length};i++) {
          vec3 bank=shores[i];
          d=min(d,length(sea-bank.xy)-bank.z);
        }
        d+=.73*w;
        float coast=1.-smoothstep(.04,2.9,d);
        vec3 seaColor=mix(vec3(.047,.145,.32),vec3(.247,.302,.567),swell*.93+.58*deep);
        seaColor=mix(seaColor,vec3(.161,.574,.648),coast*.775);
        seaColor+=vec3(.147,.228,.323)*w;
        float glow=exp(-abs(uv.x-${moon}+.071*w)*22.);
        float spark=smoothstep(.614,.804,.53*ripple+.47*folds);
        seaColor+=vec3(.63,.44,.497)*glow*(.315+.55*folds+1.67*spark);
        seaColor+=vec3(.287,.42,.572)*spark*(.411+coast*.41);
        vec4 ref=texture2D(reflection,vec2(uv.x,1.-uv.y)+vec2(.014*(folds-.5),.087*w));
        seaColor=mix(seaColor,sqrt(max(ref.rgb,vec3(0.)))*vec3(.92,.94,1.07),ref.a*(.64+.22*deep));
        float foam=(1.-smoothstep(.022,.115,abs(d-.23)))+.5*(1.-smoothstep(.029,.066,abs(d-.55)));
        seaColor+=foam*vec3(.42,.74,.89)*smoothstep(.19,.826,ripple);
        seaColor=mix(seaColor,vec3(.706,.545,.808),deep*.79);
        gl_FragColor=vec4(seaColor,1.);
      }
    `,
  }));
  sea.rotation.x=-Math.PI/2;
  sea.position.z=-62;
  return sea;
}

// Each wisp is a vertical patch just above the waterline. Passing behind the
// pilings and trees makes the layers of mist legible without hiding the path.
export function fogBank(){
  return new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time:{value:0}},
    vertexShader:`
      varying vec2 p;
      varying vec3 v;
      void main(){
        p=uv;
        vec4 world=modelMatrix*vec4(position,1.);
        v=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader:`
      uniform float time;
      varying vec2 p;
      varying vec3 v;
      ${noise}
      void main(){
        vec2 q=vec2(v.x*.27-time*.083,v.y*.92)+v.z*.32;
        float m=f(q+f(q*.59+time*.069)*.86);
        float a=smoothstep(.12,.735,m)*smoothstep(0.,.15,p.y)*(1.-smoothstep(.18,.87,p.y));
        a*=smoothstep(0.,.27,min(p.x,1.-p.x));
        gl_FragColor=vec4(mix(vec3(.54,.65,.94),vec3(.977,.787,1.),m),a*.617);
      }
    `
  });
}
