import { DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';

const light=`
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float n(vec2 p){
    vec2 a=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(a),hash(a+vec2(1.,0.)),u.x),
      mix(hash(a+vec2(0.,1.)),hash(a+1.),u.x),u.y);
  }
  float fb(vec2 p) {return .57*n(p)+.289*n(p*2.37)+.141*n(p*5.4);}
  float rays(vec2 p,float t){
    float a=(p.x-.131)/(p.y+.28);
    float u=fb(vec2(8.65*a,t*.081));
    float f=fb(vec2(31.*a-.316*u,t*.174));
    return smoothstep(.346,.88,u*.65+f*.35)*exp(-1.73*p.y)*(.64+.36*exp(-1.6*abs(a)));
  }
  float web(vec2 p,float t) {
    vec2 v=p;
    v+=.43*sin(v.yx*1.59+t)+.32*sin(v.yx*2.72-t*.71);
    float w=sin(v.x*3.68+.416*t)+sin(v.y*3.421-t*.69)+.59*sin(dot(v,vec2(2.44,2.86)));
    return .58*exp(-12.*abs(w))+.42*exp(-4.*abs(w));
  }
`;

export function waterCeiling() {
  const sky=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms:{time:{value:0},aspect:{value:1}},
    depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec2 p;
      void main(){p=vec2(uv.x,1.-uv.y); gl_Position=vec4(position.xy,1.,1.);}
    `,
    fragmentShader:`
      varying vec2 p;
      uniform float time,aspect;
      ${light}
      void main(){
        vec2 q=vec2((p.x-.5)*aspect,p.y);
        float t=time*.64;
        float d=length((q-vec2(.128,-.035))*vec2(.84,1.24));
        vec3 col=mix(vec3(.018,.121,.287),vec3(.01,.507,.681),exp(-1.729*d));
        col+=vec3(.057,.51,.319)*exp(-d*2.11);
        float beam=rays(q,t);
        col+=vec3(.257,.491,.357)*beam;
        float l=1./max(.117,.437-q.y);
        vec2 surface=vec2(q.x*l,l*.82);
        float caustic=web(surface*1.75,t);
        float crest=fb(surface*vec2(6.61,13.7)+.347*t);
        col+=vec3(.48,.648,.514)*(.612*caustic+.928*smoothstep(.46,.86,crest))*(1.-smoothstep(.026,.29,q.y));
        col+=vec3(.869,.84,.651)*exp(-d*7.39);
        gl_FragColor=vec4(col,1.);
      }`
  }));
  sky.renderOrder=-10;
  sky.frustumCulled=false;
  return sky;
}

export function reefLight(){
  return new ShaderMaterial({
    side:DoubleSide,vertexColors:true,
    uniforms:{time:{value:0},turtle:{value:new Vector3()}},
    vertexShader:`
      varying vec3 local,N,tint;
      void main(){
        local=position; N=normal; tint=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec3 local,N,tint;
      uniform float time;
      uniform vec3 turtle;
      ${light}
      void main(){
        vec3 v=local;
        vec3 view=normalize(cameraPosition-v);
        vec3 normal=dot(N,view)<0.?-N:N;
        float t=time*.64;
        vec2 pos=v.xz+v.y*vec2(.245,-.16);
        float wav=web(pos*.764,t);
        float raysOnFloor=fb(pos*.99+vec2(.073*t,-.152*t));
        float distanceToEye=length(cameraPosition-v);
        float far=1.-exp(-.0039*pow(max(0.,distanceToEye-7.),2.));
        float lambert=max(dot(normal,normalize(vec3(.42,.83,.36))),0.);
        float openSea=1.-smoothstep(1.86,6.73,abs(v.x));
        vec3 col=sqrt(max(vec3(0.),tint))*mix(vec3(.514,.619,.844),vec3(1.09,1.187,1.18),lambert);
        col*=.783+.163*raysOnFloor+openSea*.169;
        col+=lambert*(.048+.372*openSea)*vec3(.62,1.,.86)*wav;
        if(v.y<.56 && tint.r>.342 && tint.g>.23){
          float glitter=fb(v.xz*vec2(3.42,9.131)+.06*t);
          float striped=sin(14.*v.z+2.9*sin(v.x*.831)+glitter);
          col*=vec3(.66,.918,.919)*(.84+.146*glitter+.064*striped);
          col+=vec3(.094,.18,.15)*wav;
          vec2 offset=v.xz-turtle.xz+vec2(.78,-.2);
          col*=1.-.33*exp(-dot(offset,offset*vec2(.387,1.18)));
        }
        vec3 haze=vec3(.019,.318,.518)+vec3(.019,.179,.164)*smoothstep(-1.,5.,local.y);
        col=mix(col,haze,far*.961);
        vec2 q=vec2((v.x-cameraPosition.x)/max(.1,cameraPosition.z-v.z),.5+(cameraPosition.y-v.y)/max(.1,cameraPosition.z-v.z));
        col+=vec3(.203,.341,.261)*rays(q,t)*far;
        gl_FragColor=vec4(col,1.);
      }
    `
  });
}
