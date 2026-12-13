// Metres and seconds, Y up. The view looks down local -Z.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const radius=.24;
const wetAt=(x,z)=>clamp(1.5-Math.hypot(x/2.5,(z-1.5)/1.6),0,1);

export function createWalker({camera,canvas,colliders=[],onLock,onStep,motion=true}){
  const state={active:false,locked:false,muted:false,motion:!!motion};
  const keys=new Set(), unbind=[], extras=[];
  let vx=0,vz=0,walk=0,sway=0,step=0,turn=0,foot=1;
  let pad=null,looking=null,ring=null,knob=null,sound=null,dead=false,away=false;
  const listen=(el,name,fn,opts,list=unbind)=>{
    el.addEventListener(name,fn,opts);
    list.push(()=>el.removeEventListener(name,fn,opts));
  };
  function pose(){
    const a=state.motion?sway:0;
    const roll=a*.0045*Math.sin(walk)-turn*.005*a;
    camera.position.set(state.x,1.615+a*.013*Math.sin(2*walk-.3),state.z);
    camera.rotation.set(state.pitch+a*.0019*Math.sin(2*walk),state.yaw,roll,'YXZ');
  }
  function reset(){
    release();
    Object.assign(state,{x:1.42,z:1.56,yaw:Math.atan2(6.27,-5.29),pitch:Math.atan2(-.04,Math.hypot(6.27,5.29)),speed:0});
    walk=sway=step=turn=0; foot=1;
    collide();pose();
  }
  // Project the circular footprint out of the nearest face/corner, preserving
  // tangential velocity. Substeps are smaller than the footprint even at a sprint.
  function collide(){
    for(let n=0;n<4;n++){
      state.x=clamp(state.x,-6.7,6.7); state.z=clamp(state.z,-9.7,8.7);
      let hit=false;
      for(const b of colliders){
        const {minX,maxX,minZ,maxZ}=b, {x,z}=state;
        if(!(x>minX-radius&&x<maxX+radius&&z>minZ-radius&&z<maxZ+radius))continue;
        let nx=x-clamp(x,minX,maxX),nz=z-clamp(z,minZ,maxZ);
        const d=Math.hypot(nx,nz);
        if(d>=radius)continue;
        let penetration=radius-d;
        if(d>1e-7){nx/=d;nz/=d}
        else{
          const near=Math.min(x-minX,maxX-x,z-minZ,maxZ-z);
          nx=near===x-minX?-1:near===maxX-x?1:0;
          nz=nx?0:near===z-minZ?-1:1;
          penetration=radius+near;
        }
        state.x+=nx*penetration;state.z+=nz*penetration;
        const approach=Math.min(0,vx*nx+vz*nz);
        vx-=nx*approach;vz-=nz*approach;
        hit=true;
      }
      if(!hit)break;
    }
    state.x=clamp(state.x,-6.7,6.7);state.z=clamp(state.z,-9.7,8.7);
  }
  function update(dt){
    if(!state.active||away||!(dt>0))return;
    dt=Math.min(.1,dt);
    const held=k=>Number(keys.has(k));
    let f=(pad?.f||0)+Math.max(held('KeyW'),held('ArrowUp'))-Math.max(held('KeyS'),held('ArrowDown'));
    let r=(pad?.r||0)+held('KeyD')-held('KeyA');
    const scale=(keys.has('ShiftLeft')||keys.has('ShiftRight')?3.3:1.95)/Math.max(1,Math.hypot(f,r));
    const slices=Math.ceil(dt*90),h=dt/slices;
    let dist=0;
    for(let i=0;i<slices;i++){
      turn+=(held('ArrowLeft')-held('ArrowRight')-turn)*(1-Math.exp(-19*h));
      state.yaw+=turn*h*1.78;
      const s=Math.sin(state.yaw),c=Math.cos(state.yaw);
      const k=1-Math.exp(-(f||r?13:20)*h);
      vx+=((r*c-f*s)*scale-vx)*k; vz+=((-r*s-f*c)*scale-vz)*k;
      const {x,z}=state;
      state.x+=vx*h;state.z+=vz*h;collide();
      dist+=Math.hypot(x-state.x,z-state.z);
    }
    state.speed=dist/dt;
    sway+=(Math.min(1,state.speed/1.9)-sway)*(1-Math.exp(-10*dt));
    const stride=.78+.12*Math.max(0,state.speed-1.95);
    walk+=Math.PI*dist/stride;
    step+=dist/stride;
    if(step>=1){
      step-=1;foot*=-1;
      const {x,z,speed}=state,wet=wetAt(x,z);
      sound?.step(foot,wet,speed);
      onStep?.({x,z,wet,speed});
    }
    sound?.update(state);pose();
  }
  const codes=new Set(['KeyA','KeyW','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
  listen(window,'keydown',e=>{
    if(!state.active||!codes.has(e.code)||e.metaKey||e.ctrlKey||e.altKey||
       e.target?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName))return;
    e.preventDefault();keys.add(e.code);
  });
  listen(window,'keyup',e=>keys.delete(e.code));
  function aim(x,y,k){
    if(!Number.isFinite(x+y))return;
    state.yaw-=x*k;state.pitch=clamp(state.pitch-y*k,-1.36,1.3);
  }
  listen(document,'mousemove',e=>{
    if(state.active&&document.pointerLockElement===canvas)aim(e.movementX,e.movementY,.0019);
  });
  listen(document,'pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas;
    if(locked&&!state.active){document.exitPointerLock?.();return}
    if(locked===state.locked)return;
    state.locked=locked;release();onLock?.(locked);
  });
  function showPad(x,y,rad){
    if(!ring){
      ring=document.createElement('div');knob=document.createElement('div');
      ring.setAttribute('aria-hidden','true');
      ring.style.cssText='position:fixed;pointer-events:none;z-index:60;border-radius:50%;border:1px solid #fff8;background:#15181626;box-shadow:0 0 0 5px #0001,inset 0 0 18px #0003;transform:translate(-50%,-50%);';
      knob.style.cssText='position:absolute;left:50%;top:50%;width:38%;height:38%;border-radius:50%;background:#fffc;box-shadow:0 2px 9px #0005;transform:translate(-50%,-50%);';
      ring.appendChild(knob);
    }
    const host=document.fullscreenElement&&document.fullscreenElement.contains(canvas)&&document.fullscreenElement!==canvas?document.fullscreenElement:document.body;
    if(host!==ring.parentNode)host.appendChild(ring);
    Object.assign(ring.style,{display:'block',left:x+'px',top:y+'px',width:2*rad+'px',height:2*rad+'px'});
    knob.style.transform='translate(-50%,-50%)';
  }
  function end(e){
    if(pad?.id===e.pointerId){pad=null;if(ring)ring.style.display='none'}
    if(looking?.id===e.pointerId)looking=null;
  }
  function release(){
    keys.clear();vx=vz=turn=state.speed=0;
    const pointers=[pad,looking];pad=looking=null;
    if(ring)ring.style.display='none';
    for(const p of pointers)if(p?.el.hasPointerCapture?.(p.id))p.el.releasePointerCapture(p.id);
  }
  function surface(el,role,list){
    const old=el.style.touchAction;el.style.touchAction='none';
    list.push(()=>el.style.touchAction=old);
    listen(el,'pointerdown',e=>{
      if(!state.active||e.button!==0||e.defaultPrevented||document.pointerLockElement===canvas)return;
      const rect=canvas.getBoundingClientRect(),touch=e.pointerType!=='mouse';
      const move=role==='move'||(!role&&touch&&e.clientX<rect.left+rect.width*.46);
      if(move?pad:looking)return;
      const p={el,id:e.pointerId,x:e.clientX,y:e.clientY};
      if(move){
        pad={...p,f:0,r:0,rad:clamp(Math.min(rect.width,rect.height)*.14,38,68)};
        showPad(p.x,p.y,pad.rad);
      }else looking={...p,k:touch?2.26/Math.max(300,Math.min(rect.width,rect.height)):.003};
      e.preventDefault();el.setPointerCapture?.(e.pointerId);
      if(sound&&!state.muted)sound.resume();
    },{passive:false},list);
    listen(el,'pointermove',e=>{
      if(!state.active||e.defaultPrevented)return;
      if(e.pointerId===pad?.id){
        const dx=e.clientX-pad.x,dy=e.clientY-pad.y,d=Math.hypot(dx,dy)||1;
        const n=clamp((d/pad.rad-.085)/.915,0,1);
        pad.f=-dy*n/d;pad.r=dx*n/d;
        knob.style.transform='translate(-50%,-50%) translate('+pad.r*pad.rad*.79+'px,'+(-pad.f)*pad.rad*.79+'px)';
      }else if(e.pointerId===looking?.id){
        aim(e.clientX-looking.x,e.clientY-looking.y,looking.k);
        looking.x=e.clientX;looking.y=e.clientY;
      }else return;
      e.preventDefault();
    },{passive:false},list);
    for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(el,name,end,false,list);
  }
  surface(canvas,null,unbind);
  function bindTouch(move,look){
    release();extras.splice(0).forEach(f=>f());
    if(move&&move!==canvas)surface(move,'move',extras);
    if(look&&look!==canvas&&look!==move)surface(look,'look',extras);
  }
  function volume(){
    const live=state.active&&!state.muted&&!away;
    if(live&&!sound)try{sound=createRoomAudio()}catch{}
    if(live)sound?.resume();
    sound?.enable(live);
  }
  function background(hidden){away=hidden;if(hidden)release();volume()}
  listen(window,'blur',()=>background(true));
  listen(window,'focus',()=>background(document.hidden));
  listen(document,'visibilitychange',()=>background(document.hidden));
  listen(window,'pagehide',()=>background(true));
  listen(window,'pageshow',()=>background(document.hidden));
  function start({lock=true}={}){
    if(dead)return;
    state.active=true;away=document.hidden;volume();
    if(lock&&canvas.requestPointerLock&&!document.pointerLockElement&&!window.matchMedia?.('(pointer: coarse)').matches){
      try{canvas.requestPointerLock()?.catch?.(()=>{})}catch{} // Drag-look is always available.
    }
  }
  function stop(){
    state.active=false;release();volume();
    if(document.pointerLockElement===canvas)document.exitPointerLock?.();
  }
  function dispose(){
    dead=true;stop();extras.splice(0).forEach(f=>f());unbind.splice(0).forEach(f=>f());
    ring?.remove();sound?.close();sound=null;
  }
  reset();
  return {state,update,start,stop,reset,dispose,bindTouch,
    setMuted(v){state.muted=!!v;volume()},
    setMotion(v){state.motion=!!v;pose()}};
}

// Locally synthesised room tone, reflected shoe taps, grit and water. No
// downloads, permission prompts, timers, or audio graph work before Start.
function createRoomAudio(){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return;
  const ctx=new AC(),master=ctx.createGain(),room=ctx.createGain();
  master.gain.value=0; master.connect(ctx.destination);room.connect(master);
  const noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
  const data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  function pan(dest,x){
    if(!ctx.createStereoPanner)return dest;
    const p=ctx.createStereoPanner();p.pan.value=x;p.connect(dest);return p;
  }
  // Early reflections have different lengths and angles; no feedback loop.
  for(const [time,side,level] of [[.043,-.55,.19],[.087,.6,.125],[.159,-.2,.065]]){
    const d=ctx.createDelay(.3),g=ctx.createGain(),f=ctx.createBiquadFilter();
    d.delayTime.value=time;g.gain.value=level;f.frequency.value=2200;
    room.connect(d);d.connect(f);f.connect(g);g.connect(pan(master,side));
  }
  function texture(dest,freq,quality,gain,start=0,len=0){
    const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
    src.buffer=noise;src.loop=!len;f.type='bandpass';f.frequency.value=freq;f.Q.value=quality;
    src.connect(f);f.connect(g);g.connect(dest);
    if(len){
      g.gain.setValueAtTime(0,start);g.gain.linearRampToValueAtTime(gain,start+.009);
      g.gain.exponentialRampToValueAtTime(.00001,start+len);
      src.start(start,Math.random()*3,len);
    }else{g.gain.value=gain;src.start(0,Math.random()*3)}
    return g;
  }
  function tone(dest,t,hz,end,gain,len){
    const osc=ctx.createOscillator(),g=ctx.createGain();
    osc.frequency.setValueAtTime(hz,t);osc.frequency.exponentialRampToValueAtTime(end,t+len*.45);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain,t+.005);
    g.gain.exponentialRampToValueAtTime(.00001,t+len);
    osc.connect(g);g.connect(dest);osc.start(t);osc.stop(t+len);
  }
  texture(master,145,.8,.048);texture(pan(master,-.3),735,1.2,.009);
  const water=pan(room,0),air=texture(water,2450,1.2,.006);
  let drip=ctx.currentTime+2,last=-1,active=false;
  return {
    enable(on){
      active=on;
      master.gain.setTargetAtTime(on?.65:0,ctx.currentTime,on?.14:.018);
    },
    resume(){if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{})},
    step(side,wet,speed){
      if(!active)return;
      const t=ctx.currentTime+.008,dest=pan(room,side*.17);
      const a=(.7+Math.random()*.3)*clamp(speed/1.9,.25,1.15);
      tone(dest,t,117+Math.random()*15,51,.136*a,.19);
      texture(dest,440+Math.random()*125,.75,.39*a,t,.155);
      texture(dest,1500+Math.random()*220,.7,.055*a,t+.042,.195);
      if(wet>.03){
        texture(dest,2450,.65,.12*a*wet,t+.012,.31);
        tone(dest,t+.056,495+Math.random()*90,815,.022*wet,.09);
      }
    },
    update({x,z,yaw}){
      const t=ctx.currentTime;if(!active||t-last<.08)return;last=t;
      const dx=-x,dz=1.5-z,d=Math.hypot(dx,dz),detail=1/(1+d*.5);
      water.pan?.setTargetAtTime((Math.cos(yaw)*dx-Math.sin(yaw)*dz)/(d+.3),t,.085);
      air.gain.setTargetAtTime(.003+.012*detail,t,.13);
      if(t>drip){
        drip=t+1.8+Math.random()*5.5;
        const hz=530+Math.random()*260;
        texture(water,3100,1.4,.05*detail,t,.06);
        tone(water,t+.008,hz,hz*1.55,.038*detail,.17);
      }
    },
    close(){ctx.close().catch(()=>{})}
  };
}
