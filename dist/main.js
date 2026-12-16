import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { buildArchitecture } from './architecture.js';
import { buildProps } from './props.js';
import { buildMaterials } from './materials.js';
import { createWalker } from './walk.js';
import { compose,irradiance,sunDirection } from './lighting.js';

const el=id=>document.getElementById(id),status=el('status'),gate=el('gate'),canvas=el('view'),enter=el('enter');
const coarse=matchMedia('(pointer:coarse)').matches || innerWidth<700;
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
const config={quality:'auto',motion:!reduced,audio:false,lighting:'full'};
try{const s=JSON.parse(localStorage.getItem('afterlight:v1'));if(s){if(['auto','high','balanced','low'].includes(s.quality))config.quality=s.quality;if(typeof s.motion==='boolean')config.motion=s.motion;}}catch{}
const save=()=>{try{localStorage.setItem('afterlight:v1',JSON.stringify({quality:config.quality,motion:config.motion}))}catch{}};
const message=t=>status.textContent=t;
const zone=z=>z<-3.3?'SERVICE BAY':z<3.0?'PUMP GALLERY':'SUN COURT';
let interrupted=false;
function failure(err){
  if(interrupted)return;
  const webgl=err?.name==='WebGLUnavailable';
  if(!webgl)console.error(err);
  enter.disabled=true;enter.textContent=webgl?'Walkthrough needs WebGL 2':'Scene unavailable';
  el('experience').classList.add('fallback');
  el('hint').textContent=webgl?'Still preview shown. Open in a browser with hardware acceleration to walk.':(err?.message||'The scene could not start.');
  message(el('hint').textContent);
}
function makeWater(){
  const shader={name:'AfterlightPuddle',uniforms:{...Reflector.ReflectorShader.uniforms,time:{value:0}},
  vertexShader:`uniform mat4 textureMatrix; varying vec4 vProject;varying vec2 vLocal; varying vec3 vWorld;
    void main(){vLocal=uv*2.-1.;vWorld=(modelMatrix*vec4(position,1.)).xyz;
    vProject=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D tDiffuse;uniform float time;varying vec4 vProject;varying vec2 vLocal;varying vec3 vWorld;
    float h(vec2 p){return fract(sin(dot(p,vec2(108.11,33.23)))*43758.5453);}
    float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1)),f.x),f.y);}
    void main(){
      float q=length(vLocal*vec2(1.,1.14)+vec2(.05,-.025));
      float oo=.65+.08*sin(10.*vLocal.x)+.16*n(vLocal*5.)+.11*n(vLocal*31.);
      float edge=1.-smoothstep(oo-.09,oo,q);
      vec2 edgeUV=abs(fract(vWorld.xz/.8125+.5)-.5); float seam=min(edgeUV.x,edgeUV.y);
      float island=smoothstep(.12,.75,n(vLocal*54.))*.31+smoothstep(.18,.63,n(vLocal*8.))*.69;
      vec2 uv=vProject.xy/vProject.w+.0018*vec2(sin(vLocal.x*80.+time*.75),sin(vLocal.y*110.-time*.5));
      vec3 c=texture2D(tDiffuse,uv).rgb;
      vec3 eye=normalize(cameraPosition-vWorld);float fr=.14+.62*pow(1.-max(0.,eye.y),2.5);
      gl_FragColor=vec4(vec3(.010,.013,.012)+c*.84,edge*(fr+.15)*(1.-.56*island)*mix(.86,1.,smoothstep(.004,.023,seam)));
      if(gl_FragColor.a<.008)discard;
    }`};
  const water=new Reflector(new T.PlaneGeometry(6.2,5.6),{textureWidth:640,textureHeight:520,clipBias:.002,shader,multisample:0});
  water.rotation.x=-Math.PI/2;water.position.set(.1,.017,1.58);water.material.transparent=true;water.material.depthWrite=false;water.material.toneMapped=false;
  water.renderOrder=5;
  return water;
}

function addExterior(scene,mats){
  const yard=new T.Mesh(new T.PlaneGeometry(55,55),mats.floor);
  yard.rotation.x=-Math.PI/2;yard.position.set(0,-.37,3);yard.geometry.attributes.uv.array.forEach((v,i,a)=>a[i]=v*13);
  yard.receiveShadow=true;scene.add(yard);
  let seed=361;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const blade=new T.BufferGeometry();
  blade.setAttribute('position',new T.Float32BufferAttribute([-.012,0,0,.012,0,0,.023,.25,.03,0,0,-.012,0,0,.012,.015,.28,.021],3));blade.computeVertexNormals();
  const tuft=new T.InstancedMesh(blade,new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.95}),1000),o=new T.Object3D();
  for(let i=0;i<tuft.count;i++){
    const line=i<620,x=line?random()*22-11:7.6+random()*3.2,z=line?9.3+random()*5.4:-9+random()*23;
    o.position.set(x,-.34,z);o.scale.setScalar(.37+random()*1.9);o.rotation.y=random()*6.283;o.updateMatrix();
    tuft.setMatrixAt(i,o.matrix);tuft.setColorAt(i,new T.Color().setHSL(.095+random()*.13,.18+random()*.29,.17+random()*.16,T.SRGBColorSpace));
  }
  tuft.instanceMatrix.needsUpdate=true;tuft.receiveShadow=true;scene.add(tuft);
  const geo=new T.BufferGeometry(),xyz=[];
  for(let i=0;i<500;i++)xyz.push(-6.5+random()*13,.15+random()*4.9,-3+random()*11.6);
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  const mat=new T.ShaderMaterial({uniforms:{tick:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float tick; varying float a; void main(){vec3 p=position;p+=.10*sin(vec3(1.,1.1,.7)*tick*.16+position.zxy*2.);vec4 v=modelViewMatrix*vec4(p,1.);
      a=max(0.,sin(p.x*2.7+p.y*1.5-p.z*3.9))*.55;gl_Position=projectionMatrix*v;gl_PointSize=clamp(3.2/(-v.z),.8,2.3);}`,
    fragmentShader:`varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,.72,.43,a*(1.-smoothstep(.08,.49,d))*.30);}`});
  const motes=new T.Points(geo,mat);scene.add(motes);return motes;
}

async function main(){
  let renderer,walker;
  // Listen before starting any asynchronous asset work. The cached sun depth,
  // probes and reflection targets all need a fresh initialization after loss.
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    if(interrupted)return;
    interrupted=true;
    renderer?.setAnimationLoop(null);
    walker?.dispose();
    el('options').close();
    el('experience').classList.remove('playing');
    el('experience').classList.add('fallback');
    gate.hidden=false;
    enter.textContent='Reload walk';enter.onclick=()=>location.reload();enter.disabled=false;
    message(el('hint').textContent='Graphics interrupted. Reload to restart at the entrance.');
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    if(interrupted)message(el('hint').textContent='Graphics restored. Reload to rebuild the scene.');
  });
  const context=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'default',failIfMajorPerformanceCaveat:false});
  if(!context)throw new DOMException('WebGL 2 is unavailable.','WebGLUnavailable');
  renderer=new T.WebGLRenderer({canvas,context,antialias:false,alpha:false});
  renderer.setPixelRatio(1);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  const hdrOK=renderer.extensions.has('EXT_color_buffer_float');
  const scene=new T.Scene();
  scene.background=new T.Color(0x92866b);
  const eye=new T.PerspectiveCamera(67,1,.055,74);
  const mats=buildMaterials();
  const [gi,hdr]=await Promise.all([irradiance(),new HDRLoader().loadAsync('./env/reinforced-concrete-02.hdr').catch(()=>null),mats.ready||Promise.resolve()]);
  if(interrupted)return;
  if(hdr){
    hdr.mapping=T.EquirectangularReflectionMapping;
    scene.background=hdr;scene.backgroundRotation.y=1.58;scene.backgroundIntensity=.73;
  }
  const built=buildArchitecture(scene,mats)||{};
  const dressing=buildProps(scene,mats)||{};
  const colliders=[...(Array.isArray(built)?built:built.colliders||[]),...(Array.isArray(dressing)?dressing:dressing.colliders||[])];
  const motes=addExterior(scene,mats);
  gi.apply(scene);
  const sun=new T.DirectionalLight(0xffd0a0,3.7);
  sun.position.copy(sunDirection).multiplyScalar(30).add(new T.Vector3(0,2,0));sun.target.position.set(0,2,0);sun.castShadow=true;
  const sh=sun.shadow;
  sh.mapSize.set(2048,2048);sh.camera.left=-15;sh.camera.right=15;sh.camera.top=14;sh.camera.bottom=-14;sh.camera.near=.6;sh.camera.far=60;
  sh.normalBias=.027;sh.bias=-.00025;sh.radius=2.7;sh.camera.updateProjectionMatrix();
  scene.add(sun,sun.target);
  const fill=new T.AmbientLight(0x9db3d4,.039);scene.add(fill);
  const post=compose(renderer,1,1,hdrOK);scene.updateMatrixWorld(true);
  renderer.shadowMap.enabled=false;
  const bare=[];scene.traverse(o=>{if(o.isPoints||(o.isMesh&&o.material?.transparent)){bare.push(o);o.visible=false;}});
  post.mapShadows(scene);for(const o of bare)o.visible=true;
  renderer.shadowMap.enabled=true;renderer.shadowMap.needsUpdate=true;
  const water=hdrOK?makeWater():null;if(water)scene.add(water);
  let active=false,paused=false,dirty=true,lockOnce=false,mode='balanced',w=1,h=1,last=performance.now(),lastZone='',exp=1.10;
  walker=createWalker({camera:eye,canvas,colliders,motion:config.motion,onLock(locked){
    if(interrupted)return;
    if(locked)lockOnce=true;
    else if(lockOnce&&!el('options').open){lockOnce=false;pause();}
  }});
  walker.setMuted(!config.audio);
  function sizing(){
    if(interrupted)return;
    dirty=true;
    const auto=coarse||navigator.hardwareConcurrency<6?'balanced':'high';
    mode=config.quality==='auto'?auto:config.quality;
    const factor=mode==='high'?Math.min(devicePixelRatio,1.45):mode==='balanced'?Math.min(devicePixelRatio,.95):.63;
    const rect=canvas.getBoundingClientRect(),limit=mode==='high'?1950:mode==='balanced'?1300:900;
    const fs=Math.min(factor,limit/Math.max(rect.width,rect.height,1));
    w=Math.max(1,Math.round(rect.width*fs));h=Math.max(1,Math.round(rect.height*fs));
    renderer.setSize(w,h,false);post.resize(w,h);
    eye.aspect=rect.width/Math.max(1,rect.height);eye.fov=eye.aspect<.85?72:65;eye.updateProjectionMatrix();
    post.uniforms.grain.value=config.motion?.015:.006;
  }
  function pause(){
    if(interrupted)return;
    active=false;paused=true;walker.stop();gate.hidden=false;enter.textContent='Continue walk';
    el('experience').classList.remove('playing');message('Walk paused.');
  }
  function start(){
    if(interrupted||el('options').open)return;
    active=true;paused=false;last=performance.now();gate.hidden=true;el('experience').classList.add('playing');
    walker.setMuted(!config.audio);walker.start({lock:!coarse});message('Walk started.');
  }
  function audio(value){
    config.audio=value;el('audio').checked=value;el('sound').textContent=value?'Sound on':'Sound off';el('sound').setAttribute('aria-pressed',String(value));walker.setMuted(!value);
  }
  el('settings').onclick=()=>{if(active)pause();el('options').showModal();};
  el('quality').value=config.quality;el('quality').onchange=e=>{config.quality=e.target.value;save();sizing();};
  el('motion').checked=config.motion;el('motion').onchange=e=>{config.motion=e.target.checked;walker.setMotion(config.motion);save();sizing();};
  el('lighting').onchange=e=>{dirty=true;config.lighting=e.target.value;message(e.target.selectedOptions[0].textContent);};
  el('sound').onclick=()=>audio(!config.audio);el('audio').onchange=e=>audio(e.target.checked);
  el('screen').hidden=!document.fullscreenEnabled;el('screen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else el('experience').requestFullscreen?.().catch(()=>{});};
  el('reset').onclick=()=>{walker.reset();dirty=true;el('options').close();};
  enter.onclick=start;enter.textContent='Enter the bathhouse';enter.disabled=false;
  el('hint').textContent=coarse?'Drag left to walk · Drag right to look':'WASD or arrows · Mouse or drag to look · Esc to pause';
  canvas.addEventListener('pointerdown',()=>{if(!active&&gate.hidden)start();});
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&active&&!document.pointerLockElement)pause();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)dirty=true;});
  window.addEventListener('resize',sizing);sizing();
  renderer.setAnimationLoop(ms=>{
    if(interrupted||document.hidden||(paused&&!dirty))return;
    dirty=false;
    const dt=Math.max(.001,Math.min(.04,(ms-last)/1000));last=ms;
    if(active)walker.update(dt);
    eye.updateMatrixWorld();
    const z=zone(eye.position.z);if(lastZone!==z){el('location').textContent=z;lastZone=z;}
    const time=ms*.001;motes.material.uniforms.tick.value=time;
    motes.visible=mode!=='low'&&config.lighting==='full';
    const indoors=1-T.MathUtils.smoothstep(eye.position.z,-3,7);
    const exposure=1.00+indoors*.25+(config.lighting==='bounce'?.18:0);
    exp=paused?exposure:exp+(exposure-exp)*(1-Math.exp(-dt*1.6));post.uniforms.exposure.value=exp;
    gi.gain.value=config.lighting==='sun'?0:1.18;
    sun.intensity=config.lighting==='bounce'?0:3.7;
    post.uniforms.aoGain.value=mode==='low'?.34:.65;
    post.uniforms.beamGain.value=config.lighting==='full'&&mode!=='low'?1:0;
    post.uniforms.numSteps.value=mode==='high'?17:10;
    if(water){water.visible=config.lighting==='full'&&mode!=='low';water.material.uniforms.time.value=time;}
    post.draw(scene,eye,time);
  });
}
main().catch(failure);
