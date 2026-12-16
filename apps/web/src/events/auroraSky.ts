import { Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import { bandBase, waves } from './aurora';

// Draw the upper atmosphere and its rippled reflection in one pass behind the headlands.
export function auroraSky() {
  const uniforms = {
    skyTime:{value:0}, aspect:{value:1}, heightOfBand:{value:bandBase},
    waves:{value:waves.map(w=>new Vector4(...w))},
  };
  const shader = new ShaderMaterial({
    uniforms, depthWrite:false, depthTest:false,
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord = vec2(uv.x,1.-uv.y);
        gl_Position = vec4(position.xy,1.,1.);
      }
    `,
    fragmentShader:`
      varying vec2 coord;
      uniform float skyTime, aspect, heightOfBand;
      uniform vec4 waves[${waves.length}];
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 a=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(hash(a),hash(a+vec2(1,0)),u.x),mix(hash(a+vec2(0,1)),hash(a+1.),u.x),u.y);
      }
      float starField(vec2 p,float scale){
        vec2 q=p*scale;
        vec2 id=floor(q);
        float s=hash(id);
        vec2 d=fract(q)-.14-.72*vec2(hash(id+19.),hash(id+65.));
        float strength=pow(s,9.)*(.76+.24*sin(s*561.+skyTime*1.65));
        float r=length(d);
        float star=1.-smoothstep(.002,.028+.027*strength,r);
        vec2 rays=abs(d);
        float flare=max(0.,1.-min(rays.x,rays.y)*72.)*max(0.,1.-r*5.);
        return (star+flare*step(.966,s)+.25*max(0.,1.-r*6.))*strength;
      }
      float band(float x) {
        float y=heightOfBand;
        for(int i=0;i<${waves.length};i++){
          vec4 w=waves[i];
          y+=w.x*sin(w.y*x+w.z+skyTime*w.w);
        }
        return y;
      }
      vec3 veil(vec2 p,float offset,float scale,vec3 top,vec3 rim){
        float t=skyTime*.17;
        float x=p.x+offset+(p.y-.33)*(.048+.19*(.5-p.x));
        float wave=band(x);
        float fold=sin(x*32.+3.*sin(8.*x+t)+t)*.014+sin(x*54.+t)*.006;
        float a=(wave+fold-p.y)*scale;
        float streak=x*282.+6.*sin(27.*x+t)+t*4.;
        float rays=noise(vec2(streak,t))*.52+noise(vec2(streak*3.4,t*.71))*.31
                   +noise(vec2(streak*.11,t*.85))*.49;
        float pulse=.51+.49*noise(vec2(x*9.-t*.54,offset+1.));
        float fade=smoothstep(-.025,.013,a)*exp(-max(a,0.)*8.8);
        float crest=exp(-abs(a)*75.);
        vec3 body=top*fade*(.4+1.21*rays)+rim*(.28+.82*rays)*crest;
        body+=top*.22*exp(-abs(a)*10.);
        return body*pulse;
      }
      vec3 lights(vec2 p){
        vec3 c=veil(p,0.,1.,vec3(1.12,.054,.092),vec3(.98,.42,.23));
        c+=veil(p+vec2(0.,.056),.11,1.5,vec3(.47,.013,.15),vec3(.46,.13,.24));
        c+=veil(p-vec2(0.,.025),.018,2.1,vec3(.05,.31,.33),vec3(.08,.46,.36))*.72;
        return c;
      }
      void main(){
        float t=skyTime;
        vec2 p=coord;
        vec2 sky=vec2(p.x*aspect,p.y);
        vec3 c;
        if(p.y<.586){
          float haze=smoothstep(.05,.595,p.y);
          c=mix(vec3(.018,.032,.124),vec3(.216,.21,.453),haze);
          c+=vec3(.52,.18,.2)*smoothstep(.39,.638,p.y);
          float dust=noise(sky*5.+2.*noise(sky*2.3))*.5+noise(sky*14.)*.26+noise(sky*53.)*.21;
          c+=vec3(.12,.1,.26)*dust*exp(-abs(p.y-.28+.24*sin(p.x*3.+.51))*8.);
          c+=vec3(.85,.9,1.)*(starField(sky,21.)+starField(sky+17.,49.)*.93);
          c+=lights(p);
          vec2 m=vec2((p.x-.808)*aspect,p.y-.196);
          float moon=1.-smoothstep(.032,.0335,length(m));
          float cut=smoothstep(.0305,.032,length(m-vec2(.012,-.01)));
          c=mix(c,vec3(.99,.91,.79),moon*cut);
          c+=vec3(.42,.38,.51)*exp(-length(m)*26.);
        }else{
          float z=p.y-.586;
          float wave=sin(p.x*21.+p.y*106.+t)+.52*cos(p.y*213.-t*1.31);
          float n=noise(vec2(sky.x*33.+wave*.4,p.y*362.+t*1.8));
          float ripple=(n-.5)*(.1+z*.22)+wave*.005;
          vec2 reflected=vec2(p.x+ripple*.51,.499-z*1.13+ripple);
          c=mix(vec3(.245,.246,.43),vec3(.023,.068,.179),smoothstep(0.,.24,z));
          c+=lights(reflected)*(.2+.35*n);
          c+=vec3(.39,.48,.64)*pow(n,6.)*(.24+exp(-abs(p.x-.808+ripple)*26.));
          c+=vec3(.54,.26,.07)*exp(-abs(p.x-.69+ripple)*34.-z*5.)*n;
          c*=.83+.24*n;
        }
        c*=1.-.39*dot(p-.5,p-.5);
        gl_FragColor = vec4(c,1.);
      }
    `,
  });
  const sky = new Mesh(new PlaneGeometry(2,2),shader);
  sky.frustumCulled=false;
  sky.renderOrder=-10;
  return sky;
}
