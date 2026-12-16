import { Color, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, type Scene } from 'three';
import type { Batch } from '../cloud/geometry';
import { bucketOffsets, bucketTravel, cablePoint, canopy, decks, lamp, oreBucket, pilot, vent } from './sulfurTerrain';

// Share the flow shader between the deep channels, the crater and the cascades.
// World-space coordinates keep the melt continuous at the foot of the cone.
export function sulfurScene(scene:Scene, ground:MeshStandardMaterial,
  melt:Batch, seconds:{value:number}) {
  const lava = new MeshBasicMaterial({side: DoubleSide});
  lava.onBeforeCompile = shader => {
    shader.uniforms.flowTime = seconds;
    shader.vertexShader = 'varying vec3 lavaPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nlavaPoint = (modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = `
      varying vec3 lavaPoint;
      uniform float flowTime;
      float lavaHash(vec2 p) {
        vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise2D(vec2 p) {
        vec2 a=floor(p), u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(lavaHash(a),lavaHash(a+vec2(1.,0.)),u.x),
                   mix(lavaHash(a+vec2(0.,1.)),lavaHash(a+1.),u.x),u.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      float t = flowTime;
      vec2 v = lavaPoint.xz+vec2(0.,2.02);
      float r = length(v);
      vec2 f = v/max(r,1.)*smoothstep(1.15,2.5,r);
      vec2 p = v - f*(sin(t*.38-r*.7)*.36 + lavaPoint.y*.72);
      float swirl = noise2D(v*.92 - vec2(.14,.086)*t);
      p += vec2(swirl,noise2D(v*1.42+swirl+.07*t))*.88;
      float a = noise2D(p*1.2)*.54 + noise2D(p*3.5)*.27 + noise2D(p*9.8)*.13 + noise2D(p*24.)*.06;
      float heat = clamp((a-.28)*1.82+.08*lavaPoint.y,0.,1.);
      float vein = 1.-smoothstep(.002,.032,abs(heat-.51));
      vec3 lava = mix(vec3(.047,.007,.018),vec3(.56,.029,.007),smoothstep(.09,.47,heat));
      lava = mix(lava,vec3(1.3,.24,.009),smoothstep(.43,.7,heat));
      lava = mix(lava,vec3(1.55,.84,.13),smoothstep(.68,1.,heat));
      lava += vec3(.52,.092,.012)*vein;
      diffuseColor.rgb = lava * (.76+.32*smoothstep(-.4,.6,lavaPoint.y));
    `);
  };
  const falls = new Mesh(melt.finish(),lava);
  scene.add(falls);
  ground.onBeforeCompile = shader => {
    shader.uniforms.pilot = {value:new Color(pilot)};
    shader.uniforms.goldLamp = {value:new Color(lamp)};
    shader.vertexShader = 'varying vec3 cliff;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\ncliff=position;');
    shader.fragmentShader = 'varying vec3 cliff; uniform vec3 pilot, goldLamp;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',`
        float cyan = 1.0-step(.02, distance(vColor.rgb,pilot));
        float lit = 1.0-step(.02, distance(vColor.rgb,goldLamp));
        float reflection = 1.-smoothstep(-.56,.53,cliff.y);
        totalEmissiveRadiance += vec3(.12,.96,.81)*cyan + vec3(1.2,.6,.17)*lit
          + vec3(.39,.041,.003)*reflection*reflection;
      `);
  };
  const fire = new PointLight('#ff7826',27,8,1.75);
  fire.position.set(vent[0],vent[1]+1.52,vent[2]);
  scene.add(fire);
  const roof = canopy();
  const coating = new MeshStandardMaterial({vertexColors:true,side:DoubleSide});
  const bucket = oreBucket();
  const cars = [-1,1].flatMap(side=>bucketOffsets.map(offset=>{
    const car = new Mesh(bucket,coating);
    scene.add(car);
    return {side,offset,car};
  }));
  const roofs = decks.map(([x,y,z])=>{
    const piece = new Mesh(roof,coating);
    piece.position.set(x,y+1.76,z);
    scene.add(piece);
    return piece;
  });
  let selected: readonly number[] = [];
  return {
    lava,
    setRoofs(value:readonly number[]) { selected=value; },
    update(delta:number) {
      for(const {side,offset,car} of cars) {
        const angle = seconds.value*.51+side*1.12;
        car.position.set(...cablePoint(side,offset+bucketTravel*Math.sin(angle)));
        car.rotation.z = .055*Math.sin(angle*3.3+offset);
      }
      roofs.forEach((piece,i)=>{
        const target = selected.includes(i) ? 1 : 0;
        const extent = piece.scale.x+(target-piece.scale.x)*Math.min(1,delta/85);
        const s = Math.abs(extent-target)<.004 ? target : extent;
        piece.scale.set(s,Math.sqrt(s),s);
        piece.visible = s>0;
      });
      fire.intensity=27+3*Math.sin(seconds.value*3.6)+1.8*Math.cos(seconds.value*8.7);
    },
    dispose() {
      lava.dispose();
      falls.geometry.dispose();
      roof.dispose();
      bucket.dispose();
      coating.dispose();
    },
  };
}
