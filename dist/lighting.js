import * as T from 'three';
export const sunDirection=new T.Vector3(9,7,12).normalize();
const keys=['floor','ceiling','west','east','north','south'];
function tex(array,fallback=false){
  const out=new Uint8Array(array.data.length/3*4);
  for(let i=0,a=0;i<out.length;i+=4,a+=3){for(let c=0;c<3;c++)out[i+c]=Math.round(Math.min(1,Math.sqrt(Math.max(0,array.data[a+c])/2.4))*255);out[i+3]=255}
  const t=array.d?new T.Data3DTexture(out,array.w,array.h,array.d):new T.DataTexture(out,array.w,array.h);
  t.format=T.RGBAFormat;t.type=T.UnsignedByteType;t.magFilter=t.minFilter=T.LinearFilter;t.unpackAlignment=1;
  t.needsUpdate=true;return t;
}
export async function irradiance(){
  const response=await fetch('./gi/bake.json');
  if(!response.ok)throw Error('Baked lightmaps did not load.');
  const data=await response.json(), surfaces=keys.map(k=>tex(data[k]));
  const probes=tex(data.probes),gain={value:1};
  const applied=new Set();
  const world='varying vec3 alPosition; varying vec3 alNormal;';
  function install(material) {
    if(!material?.isMeshStandardMaterial||applied.has(material))return;applied.add(material);
    const prev=material.onBeforeCompile, cache=material.customProgramCacheKey.bind(material);
    const key=cache();
    material.customProgramCacheKey=()=>key+'#afterlight-gi-v1';
    material.onBeforeCompile=(sh,r)=>{
      prev.call(material,sh,r);
      Object.assign(sh.uniforms,{alGain:gain,alVolume:{value:probes},...Object.fromEntries(surfaces.map((v,i)=>['alMap'+i,{value:v}]))});
      sh.vertexShader=world+'\n'+sh.vertexShader.replace('#include <project_vertex>', `
        vec4 alPoint=vec4(transformed,1.0); vec3 alNrm=normal;
        #ifdef USE_INSTANCING
          alPoint=instanceMatrix*alPoint; alNrm=mat3(instanceMatrix)*alNrm;
        #endif
        alPosition=(modelMatrix*alPoint).xyz; alNormal=normalize(mat3(modelMatrix)*alNrm);
        #include <project_vertex>
      `);
      const extra=`uniform sampler3D alVolume; uniform float alGain;
        uniform sampler2D alMap0,alMap1,alMap2,alMap3,alMap4,alMap5;
        vec3 alDecode(vec3 rgb){return rgb*rgb*2.4;}
        vec3 alSample(vec3 p,vec3 n){
          vec3 uv=clamp((p+vec3(7.0,0.0,10.0))/vec3(14.0,5.5,19.0),vec3(0.0),vec3(1.0));
          vec3 v=alDecode(texture(alVolume,uv).rgb);
          float height=p.y;
          vec3 fm=alDecode(texture2D(alMap0,uv.xz).rgb);
          vec3 cm=alDecode(texture2D(alMap1,uv.xz).rgb);
          vec3 wm=alDecode(texture2D(alMap2,uv.zy).rgb);
          vec3 em=alDecode(texture2D(alMap3,uv.zy).rgb);
          vec3 nm=alDecode(texture2D(alMap4,uv.xy).rgb);
          vec3 sm=alDecode(texture2D(alMap5,uv.xy).rgb);
          v=mix(v,fm,(1.0-smoothstep(.04,.40,abs(height)))*max(0.0,n.y));
          v=mix(v,cm,(1.0-smoothstep(.10,.56,abs(height-5.5)))*max(0.0,-n.y));
          v=mix(v,wm,(1.0-smoothstep(.08,.46,abs(p.x+7.0)))*max(0.0,n.x));
          v=mix(v,em,(1.0-smoothstep(.08,.46,abs(p.x-7.0)))*max(0.0,-n.x));
          v=mix(v,nm,(1.0-smoothstep(.08,.44,abs(p.z+10.0)))*max(0.0,n.z));
          v=mix(v,sm,(1.0-smoothstep(.08,.44,abs(p.z-9.0)))*max(0.0,-n.z));
          return v;
        }`;
      sh.fragmentShader=world+'\n'+extra+'\n'+sh.fragmentShader.replace('#include <lights_fragment_maps>', `
        #include <lights_fragment_maps>
        irradiance+=alGain*PI*alSample(alPosition,normalize(alNormal));
      `);
    };
    material.needsUpdate=true;
  }
  return {gain,apply(scene){scene.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])install(m);});}};
}
const vertex=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const fragment=`
varying vec2 vUv;
uniform sampler2D hdr,depth,lightDepth;
uniform mat4 invProjection,camWorld,lightVP;
uniform vec2 pix;
uniform vec3 sunDir;
uniform float time,exposure,aoGain,beamGain,grain;
uniform int numSteps;
float h(vec2 v){return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453);}
vec3 view(vec2 uv,float d){
 vec4 p=invProjection*vec4(uv*2.-1.,d*2.-1.,1.);
 return p.xyz/p.w;
}
float vis(vec3 p){
 vec4 l=lightVP*vec4(p,1.); vec3 q=l.xyz/l.w*.5+.5;
 if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 0.;
 return step(q.z-.0009,texture2D(lightDepth,q.xy).r);
}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
 float d=texture2D(depth,vUv).r; vec3 vp=view(vUv,d); vec3 col=texture2D(hdr,vUv).rgb;
 float distance=length(vp),noise=h(gl_FragCoord.xy);
 if(aoGain>.01&&d<.99995){
   float sum=0.; float center=-vp.z;
   for(int i=0;i<8;i++){
     float a=float(i)*.785398+noise*1.5708;
     float rad=mix(4.,16.,mod(float(i),2.));
     vec2 uv=clamp(vUv+vec2(cos(a),sin(a))*pix*rad,vec2(0.001),vec2(.999));
     float other=-view(uv,texture2D(depth,uv).r).z, dd=center-other;
     sum+=smoothstep(.018,.20,dd)*(1.-smoothstep(.16,1.1,dd));
   }
   col*=1.-aoGain*(sum*.125);
 }
 if(beamGain>.01){
   vec3 origin=camWorld[3].xyz, direction=normalize(mat3(camWorld)*vp);
   float farT=min(distance,27.),delta=farT/max(1.,float(numSteps));
   float dust=0., scatter=.60+.40*pow(max(0.,dot(direction,sunDir)),5.);
   for(int i=0;i<17;i++){
     if(i>=numSteps)break;
     float t=(float(i)+.20+noise*.6)*delta;
     vec3 p=origin+direction*t;
     float inside=step(abs(p.x),6.98)*step(-9.98,p.z)*step(p.z,8.98)*step(.04,p.y)*step(p.y,5.49);
     float density=.78+.22*sin(dot(p,vec3(.84,.47,.63))+time*.055);
     dust+=inside*vis(p)*density;
   }
   col+=vec3(.41,.24,.107)*dust*delta*.112*beamGain*scatter;
 }
 vec2 q=(vUv-.5)*vec2(1.02,.81);
 col=aces(max(vec3(0.),col)*exposure);
 col*=1.-.22*smoothstep(.21,.69,length(q));
 col=pow(max(col,vec3(0.)),vec3(1./2.2));
 col+=(h(gl_FragCoord.xy+floor(time*8.))-.5)*grain;
 gl_FragColor=vec4(max(col,vec3(0.)),1.);
}`;
export function compose(renderer,w,h,hdrSupported){
  const target=new T.WebGLRenderTarget(w,h,{type:hdrSupported?T.HalfFloatType:T.UnsignedByteType,depthBuffer:true});
  target.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);
  const shade=new T.WebGLRenderTarget(1024,1024,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true});
  shade.depthTexture=new T.DepthTexture(1024,1024,T.UnsignedIntType);
  const lightCam=new T.OrthographicCamera(-16,16,15,-15,.1,70);
  lightCam.position.copy(sunDirection).multiplyScalar(29).add(new T.Vector3(0,2,0));lightCam.lookAt(0,2,0);lightCam.updateMatrixWorld();
  const vm=new T.Matrix4().multiplyMatrices(lightCam.projectionMatrix,lightCam.matrixWorldInverse);
  const dep=new T.MeshDepthMaterial({depthPacking:T.BasicDepthPacking});
  const uniforms={hdr:{value:target.texture},depth:{value:target.depthTexture},lightDepth:{value:shade.depthTexture},invProjection:{value:new T.Matrix4()},camWorld:{value:new T.Matrix4()},lightVP:{value:vm},pix:{value:new T.Vector2(1/w,1/h)},sunDir:{value:sunDirection},time:{value:0},exposure:{value:1.08},aoGain:{value:.58},beamGain:{value:1},numSteps:{value:14},grain:{value:.019}};
  const post=new T.Scene(),camera=new T.Camera();
  const m=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,toneMapped:false,depthTest:false,depthWrite:false});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),m);quad.frustumCulled=false;post.add(quad);
  return {uniforms,resize(w,h){target.setSize(w,h);uniforms.pix.value.set(1/w,1/h);},
    mapShadows(scene){
      const previous=scene.overrideMaterial,background=scene.background;
      scene.overrideMaterial=dep;scene.background=null;renderer.setRenderTarget(shade);renderer.clear();renderer.render(scene,lightCam);
      renderer.setRenderTarget(null);scene.overrideMaterial=previous;scene.background=background;
    },
    draw(scene,eye,t){
      uniforms.time.value=t;uniforms.invProjection.value.copy(eye.projectionMatrixInverse);uniforms.camWorld.value.copy(eye.matrixWorld);
      renderer.setRenderTarget(target);renderer.render(scene,eye);
      renderer.setRenderTarget(null);renderer.render(post,camera);
    }};
}
