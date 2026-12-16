import { Vector2, type MeshStandardMaterial } from 'three';
import { beacon, buoy, stations } from './stormCoast';

export function stormSea(material:MeshStandardMaterial, seconds:{value:number}) {
  material.roughness = .64;
  material.onBeforeCompile = shader => {
    shader.uniforms.stormTime = seconds;
    shader.uniforms.shores = { value: [...stations, beacon, buoy].map(([x,,z])=>new Vector2(x,z)) };
    shader.vertexShader = 'varying vec2 seaXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nseaXZ = vec2(position.x, -position.y);');
    shader.fragmentShader = `
      varying vec2 seaXZ;
      uniform vec2 shores[5];
      uniform float stormTime;
      float shimmer(vec2 p, vec2 centre, float phase) {
        vec2 v = p-centre;
        v.x += phase*.13;
        v.y -= 1.0;
        return exp(-v.x*v.x*3.8-v.y*v.y*.45);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      vec2 p = seaXZ;
      float t = stormTime;
      float swell = sin(dot(p,vec2(.9,3.5))-t*1.7) + .63*sin(dot(p,vec2(1.45,-1.6))+t);
      float wave = sin(dot(p,vec2(2.5,10.0))+swell*1.4-t*2.5);
      float ripples = .6*cos(p.y*36.0+wave*3.0-t*3.0)+.4*sin(p.x*6.6-p.y*41.0+swell*4.0+t);
      float tide = swell+.48*wave+.25*ripples;
      float breaking = smoothstep(1.15,1.95,tide);
      float caps = smoothstep(1.21,1.67,.55*tide+ripples);
      float distanceToRock = min(min(length(p-shores[0]),length(p-shores[1])),length(p-shores[2])) - 2.45;
      distanceToRock = min(distanceToRock,length(p-shores[3])-1.74);
      distanceToRock = min(distanceToRock, length(p-vec2(9.55,-4.72))-2.08);
      distanceToRock = min(distanceToRock, 10.4-abs(p.x)+cos(p.y)*.5);
      distanceToRock += .17*swell+.19*wave+.1*ripples;
      float shallows = 1.0-smoothstep(-.18,1.22,distanceToRock);
      float froth = smoothstep(.68,1.05,sin(distanceToRock*13.0+t*2.4)+ripples*.47)*shallows;
      vec3 deep = mix(vec3(.006,.021,.068), vec3(.022,.17,.245), .51+.24*tide);
      vec3 water = mix(deep, vec3(.055,.36,.43),.58*shallows+.32*breaking);
      water += vec3(.47,.85,1.0)*(.43*froth+.58*caps);
      float lights = shimmer(p,shores[3]+vec2(0,1.52),tide) + shimmer(p,shores[4],tide)
                   + shimmer(p,vec2(8.16,6.5),tide);
      water += vec3(1.0,.37,.062)*lights*(.12+.23*wave+.19*ripples+.25)*(.53+caps);
      water += vec3(.02,.44,.64)*shimmer(p,shores[1]+vec2(0,2.6),tide)*(.25+.19*wave+caps);
      diffuseColor.rgb = max(water, vec3(.002));
    `);
  };
}
