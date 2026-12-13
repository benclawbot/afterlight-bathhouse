// AFTERLIGHT — shell, millwork and services. Units: metres. +Z faces the sun.
import * as THREE from 'three';

export function buildArchitecture(scene, mats = {}) {
  const root = new THREE.Group();
  root.name = 'Washing hall / concrete frame';
  scene.add(root);
  const colliders = [], buckets = new Map(), V = THREE.Vector3;
  let seed = 73923;
  const rand = () => ((seed = Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296);
  const pick = a => a[Math.floor(a.length*rand())];
  const mat = { ...mats };
  const fallback = {floor:0x615c51,wall:0xb4afa1,tile:0x9aafa6,steel:0x494b47,rust:0x733d2a,wood:0x79533e,ceiling:0x817d73,dark:0x292727,
    cut:0x77695b, joint:0x3a342d, brick:0x8a5741, enamel:0x555d55, cement:0x888178, cable:0x191918, edge:0xc7bba2};
  for (const [k,v] of Object.entries(fallback)) if(!mat[k]) mat[k] = new THREE.MeshStandardMaterial({color:v,roughness:k==='enamel'?.43:.88,metalness:k==='steel'?.57:0});
  mat.glass = new THREE.MeshStandardMaterial({color:0x94b4b9,roughness:.34,metalness:.06,transparent:true,opacity:.195,depthWrite:false,side:THREE.DoubleSide});
  mat.glint = new THREE.MeshBasicMaterial({color:0xfbefcf,transparent:true,opacity:.55,depthWrite:false,side:THREE.DoubleSide});
  const uvSize = {floor:3.25,wall:2.7,ceiling:3,tile:1.2,rust:1.15,steel:1.7,wood:1.6};
  // Each batch is emitted as one indexed mesh; world projection keeps a shared
  // grain across panel breaks and preserves the physical scale on long walls.
  function bucket(k){
    if(!buckets.has(k)) buckets.set(k,{p:[],n:[],u:[],i:[]});
    return buckets.get(k);
  }
  function face(k,vertices,reverse=false){
    if(reverse) vertices = vertices.slice().reverse();
    const b=bucket(k), start=b.p.length/3;
    const a=vertices[0], d=vertices[1], e=vertices[2];
    const n = new V(d[0]-a[0],d[1]-a[1],d[2]-a[2]).cross(new V(e[0]-a[0],e[1]-a[1],e[2]-a[2]));
    if(n.lengthSq()<1e-18)return;
    n.normalize();
    const y=Math.abs(n.y)>.7, x=Math.abs(n.x)>Math.abs(n.z), u=1/(uvSize[k]||1);
    for(const [X,Y,Z] of vertices){
      b.p.push(X,Y,Z); b.n.push(n.x,n.y,n.z);
      b.u.push((y?X:x?Z:X)*u, (y?-Z:Y)*u);
    }
    for(let j=2;j<vertices.length;j++) b.i.push(start,start+j-1,start+j);
  }
  function box(k,x,y,z,w,h,d,block=false){
    if(w<=0||h<=0||d<=0)return;
    const l=x-w/2,r=x+w/2,a=y-h/2,b=y+h/2,f=z-d/2,t=z+d/2;
    if(block)colliders.push({minX:l,maxX:r,minZ:f,maxZ:t});
    const v=[[l,a,f],[r,a,f],[r,b,f],[l,b,f],[l,a,t],[r,a,t],[r,b,t],[l,b,t]];
    for(const s of [[3,2,1,0],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]])face(k,s.map(i=>v[i]));
  }
  function rod(k,from,to,r,sides=7,cap=false){
    const a=new V(...from), b=new V(...to), t=b.clone().sub(a).normalize();
    if(t.lengthSq()<.1)return;
    const x=t.clone().cross(Math.abs(t.y)>.88?new V(1,0,0):new V(0,1,0)).normalize();
    const y=t.clone().cross(x), ring=[],end=[];
    for(let i=0;i<sides;i++){
      const theta=i*2*Math.PI/sides, delta=x.clone().multiplyScalar(r*Math.cos(theta)).addScaledVector(y,r*Math.sin(theta));
      ring.push(a.clone().add(delta).toArray()); end.push(b.clone().add(delta).toArray());
    }
    for(let i=0;i<sides;i++){const j=(i+1)%sides;face(k,[ring[i],ring[j],end[j],end[i]]);}
    if(cap){face(k,ring,true);face(k,end);}
  }
  function cord(k,pts,r){for(let i=1;i<pts.length;i++)rod(k,pts[i-1],pts[i],r,6);}
  // Extruded fractured outlines: triangulate caps independently so that missing
  // plaster and broken brick edges have real depth, including at grazing angles.
  function profile(k,poly,z,d,side=false){
    const v=poly.map(([x,y])=>new THREE.Vector2(x,y));
    if(THREE.ShapeUtils.isClockWise(v)) v.reverse();
    const point=(i,o)=>side?[z+o,v[i].y,v[i].x]:[v[i].x,v[i].y,z+o];
    for(const tri of THREE.ShapeUtils.triangulateShape(v,[])){
      face(k,tri.map(i=>point(i,d/2)),side);face(k,tri.map(i=>point(i,-d/2)),!side);
    }
    for(let i=0;i<v.length;i++){const j=(i+1)%v.length;face(k,[point(i,-d/2),point(j,-d/2),point(j,d/2),point(i,d/2)],side);}
  }
  // Floor and ceiling slabs, with a true open strip of failed roof.
  box('floor',0,-.145,-.5,14.6,.29,19.6);
  const slab=(l,r,f,b)=>box('ceiling',(l+r)/2,5.65,(f+b)/2,r-l,.3,b-f);
  slab(-7.3,7.3,-10.3,-2.65);slab(-7.3,7.3,-.6,9.3);
  slab(-7.3,-2.65,-2.65,-.6);slab(1.1,7.3,-2.65,-.6);
  for(const z of [-2.65,-.6]){
    box('rust',-.775,5.48,z,3.85,.095,.08);
    for(let i=0;i<19;i++){
      const x=-2.62+i*.197, l=.05+rand()*.25;
      const p=[x,5.51,z], q=[x+.19,5.51,z], a=[x+.13,5.46-rand()*.052,z+(z===-.6?-l:l)], h=[x+.1,5.64,z];
      for(const tri of [[p,a,q],[p,h,a],[a,h,q]]){face('cut',tri);face('cut',tri,true);}
    }
  }
  for(const x of [-2.65,-1.47,-.2,1.1]){
    box('steel',x,5.54,-1.625,.045,.13,2.2);
    box('rust',x,5.47,-1.625,.105,.018,2.2);
  }
  for(let i=0;i<8;i++){
    const x=-2.56+rand()*3.5;
    cord('rust',[[x,5.56,-2.74],[x+.04,5.49,-2.32],[x+.06,5.34-rand()*.38,-2.03+rand()*.33]],.012);
  }
  for(const X of [-3.35,3.35]){
    box('ceiling',X,5.325,-.5,.36,.35,19.08);
    box('wall',X,5.163,-.5,.40,.048,19.08);
  }
  for(const z of [-3.3,3]){
    box('ceiling',0,5.25,z,14.03,.5,.42);
    box('wall',0,5.012,z,14.02,.04,.47);
    for(const x of [-3.35,3.35]){
      const rings=[];
      const chamfer=(w,cut,h)=>[[-w+cut,-w],[w-cut,-w],[w,-w+cut],[w,w-cut],[w-cut,w],[-w+cut,w],[-w,w-cut],[-w,-w+cut]].map(([u,v])=>[x+u,h,z+v]);
      for(const h of [0,.14,.55,1.35,1.5,2.7,2.9,4.62,4.93,5.05]){
        const w=h>=4.93?.33:.24, c=h<4.6?.008+rand()*.045:.014;
        rings.push(chamfer(w,c,h));
      }
      for(let j=1;j<rings.length;j++)for(let i=0;i<8;i++){
        const next=(i+1)%8, l=rings[j-1], u=rings[j];
        face(i%2&&rand()<.35?'cut':j===1?'ceiling':'wall',[l[i],u[i],u[next],l[next]]);
      }
      colliders.push({minX:x-.24,maxX:x+.24,minZ:z-.24,maxZ:z+.24});
      box('ceiling',x,.06,z,.555,.12,.555);
      for(let j=0;j<7;j++){
        const a=x+(rand()-.5)*.27, b=rand()*3.97+.45;
        profile('cut',[[a-.016,b],[a+.01,b-.006],[a+.03,b+.009],[a+.022,b+.029],[a-.009,b+.018]],z-.241,.003);
      }
      // Corroded holdfast and surviving conduit on the south-west column.
      if(x<0&&z>0){
        const a=x+.278;rod('rust',[a,.15,z],[a,5,z],.028,10);
        for(const y of [.42,1.37,2.85,4.55])box('steel',x+.267,y,z,.086,.034,.138);
        box('steel',a,1.52,z,.147,.24,.18);box('enamel',a+.08,1.52,z,.015,.22,.165);
      }
    }
  }
  // Main shell. Piers are actual gaps between the window bays, not decals.
  box('wall',0,2.75,-10.15,14.6,5.5,.3,true);
  function span(side,plane,left,right,low,high,block=true,k='wall',depth=.30){
    const m=(left+right)/2;
    box(k,side?plane:m,(low+high)/2,side?m:plane,side?depth:right-left,high-low,side?right-left:depth,block);
  }
  const south=[[-6.45,-2.75],[-2.1,2.1],[2.75,6.45]],east=[[-2.8,2.5],[3.35,8.35]];
  function bank(side,plane,left,right,apertures,sill){
    span(side,plane,left,right,0,sill);span(side,plane,left,right,4.8,5.5,false);
    let p=left;
    for(const [l,r] of apertures){
      span(side,plane,p,l,sill,4.8,false);
      const pos=(x,y,o)=>side?[plane+o,y,x]:[x,y,plane+o];
      const fill=(k,u,v,y,h,o,d)=>span(side,plane+o,u,v,y-h/2,y+h/2,false,k,d);
      fill('ceiling',l-.11,r+.11,sill-.042,.094,-.058,.51);
      fill('cut',l-.09,r+.09,sill+.012,.017,-.067,.48);
      fill('ceiling',l-.10,r+.10,4.86,.13,-.012,.335);
      const cols=side?5:4, step=(r-l)/cols, rows=[sill,2.25,3.8,4.8];
      for(let i=0;i<=cols;i++){
        const u=l+i*step, w=i===0||i===cols?.098:.045;
        fill('rust',u-w/2,u+w/2,(sill+4.8)/2,4.8-sill,-.028,.103);
        fill('steel',u-w*.65,u+w*.65,(sill+4.8)/2,4.8-sill,-.082,.018);
        if(i===cols) continue;
        for(let j=0;j<3;j++){
          const a=u+w*.5,b=u+step-.033,c=rows[j]+.035,h=rows[j+1]-.033;
          if(rand()<.22 && j<2)continue;
          const flip=rand()>.5, top=j>0&&rand()>.41;
          const at=(s,t)=>pos(flip?b-s*(b-a):a+s*(b-a),top?h-t*(h-c):c+t*(h-c),-.05);
          const amp=j===2?.64:.14+rand()*.44;
          const outline=[[0,0],[amp,0],[amp*.63,.06],[amp*.69,.09],[amp*.29,amp*.22],[amp*.16,amp*.54],[0,amp]].map(q=>at(...q));
          for(let k=2;k<outline.length;k++) face('glass',[outline[0],outline[k-1],outline[k]]);
          for(let k=2;k<outline.length;k++)rod('glint',outline[k-1],outline[k],.0019,3);
          if(j===2&&rand()<.45){
            face('glass',[at(.995,.03),at(.995,.99),at(.01,.99),at(.46,.63)]);
          }
        }
      }
      for(const y of rows){
        fill('rust',l,r,y,.056,-.041,.093);fill('steel',l,r,y+.025,.012,-.05,.129);
      }
      for(let i=0;i<19;i++){
        const u=l+.085+rand()*(r-l-.17),w=.012+rand()*.04;
        const a=pos(u,sill+.025,-.17),b=pos(u+w,sill+.025,-.18),c=pos(u+.003,sill+.031,-.19-rand()*.09);
        face('glass',[a,b,c]);rod('glint',b,c,.0015,3);
      }
      p=r;
    }
    span(side,plane,p,right,sill,4.8,false);
  }
  bank(false,9.15,-7.3,7.3,south,.75);bank(true,7.15,-10,9,east,1.1);
  span(true,-7.15,-10,-6.3,0,5.5);span(true,-7.15,-3.9,9,0,5.5);
  span(true,-7.15,-6.3,-3.9,3.2,5.5,false);
  // Blackened antechamber beyond an empty west door.
  box('dark',-8.15,0-.125,-5.1,2.45,.238,2.48);
  box('ceiling',-8.15,3.26,-5.1,2.45,.14,2.48);
  box('dark',-9.33,1.6,-5.1,.17,3.2,2.48,true);
  for(const z of [-6.34,-3.86]) {
    box('ceiling',-8.17,1.6,z,2.3,3.2,.08,true);
    box('rust',-7.025,1.6,z,.144,3.2,.118);
    for(const y of [.23,1.68,3.03])box('steel',-6.95,y,z,.08,.15,.105);
  }
  box('rust',-7.04,3.16,-5.1,.21,.095,2.56);
  colliders.push({minX:-7.45,maxX:-7.29,minZ:-6.34,maxZ:-3.86});
  for(let j=0;j<4;j++)rod('wood',[-7.36,.2+j*.6,-6.33],[-7.39,.7+j*.59,-3.87],.065,4);
  // Lost tile courses. Only the interrupted runs are split; each intact row
  // reads a contiguous patch of the same glazed relief and grout texture.
  function courses(side,plane,start,finish,dir){
    const step=.15;
    span(side,plane+dir*.009,start,finish,.007,1.205,false,'cement',.018);
    const holes=[];
    for(let i=0;i<6;i++)holes.push([start+(finish-start)*rand(),rand()*1.23,.14+rand()*.25]);
    for(let row=0;row<8;row++){
      const y=row*step;
      let from=start;
      for(let j=Math.ceil(start/step);j<Math.floor(finish/step);j++){
        const u=j*step;
        if(!holes.some(([a,b,r])=>Math.hypot(u+.075-a,y+.075-b)<r*(.7+rand()*.58))&&rand()>.013)continue;
        if(u>from+.001) span(side,plane+dir*.03,from,u,y,y+.15,false,'tile',.025);
        from=u+step;
        if(rand()<.59){
          const s=.024+rand()*.11;
          profile('tile',[[u,y],[u+s,y],[u+s*.41,y+.041],[u+s*.36,y+.038],[u,y+.13]],plane+dir*.03,.022,side);
        }
      }
      if(from<finish-.001)span(side,plane+dir*.03,from,finish,y,y+.15,false,'tile',.025);
    }
    span(side,plane+dir*.023,start,finish,1.203,1.222,false,'enamel',.05);
  }
  courses(false,-10,-6.99,6.93,1);courses(true,7,-10,-3.37,-1);
  for(const [l,r] of [[-10,-6.34],[-3.85,9]])span(true,-6.983,l,r,.01,.13,false,'ceiling',.038);
  span(true,6.98,-3.35,9,.008,.115,false,'ceiling',.045);
  span(false,8.98,-7,7,.01,.145,false,'ceiling',.045);
  // The two blast-fractured nibs in each bay have staggered cores, staggered
  // brick faces, bent iron, and a separate skin on each side of the opening.
  for(const z of [-3.3,3])for(const dir of [-1,1]){
    const at=t=>dir*(7-t), w=dir<0?2.1:2, high=(z<0?2.47:1.99)+rand()*.35;
    const edge=[[0,high],[.19,high+.03],[.32,high-.21],[.63,high-.23],[.68,high-.31],[.75,high-.29],[.8,high-.46],[.99,high-.48],[1.03,high-.69],[1.2,high-.73],[1.32,high-.92],[1.54,high-.99],[1.64,high-1.18],[1.79,high-1.25],[w,high-1.39]];
    const crest=edge.map(([s,h])=>[at(s),h+rand()*.085]);
    profile('ceiling',[[at(0),0],...crest,[at(w),0]],z,.197);
    const surf=crest.map(([a,b],i)=>[a,b-.08-rand()*(i>5?.36:.21)]);
    for(const normal of [-1,1]){
      const depth=z+normal*.109;
      profile('wall',[[at(0),0],...surf,[at(w),0]],depth,.024);
      for(let i=0;i<surf.length-1;i++){
        const a=surf[i],b=surf[i+1];
        if(Math.abs(a[0]-b[0])<.06||rand()>.7)continue;
        const bottom=Math.max(a[1],b[1])+.004;
        const hei=Math.min(crest[i][1],crest[i+1][1])-bottom;
        if(hei>.035)box(pick(['brick','brick','rust']),(a[0]+b[0])/2,bottom+Math.min(hei,.084)/2,z+normal*.1,Math.abs(a[0]-b[0])-.01,Math.min(hei,.084),.01);
      }
    }
    colliders.push({minX:Math.min(at(0),at(w)),maxX:Math.max(at(0),at(w)),minZ:z-.122,maxZ:z+.122});
    for(let i=0;i<3;i++){
      const [a,b]=crest[4+i*4];
      cord('rust',[[a,b-.16,z-.04],[a,b+.16,z-.04],[a-dir*(.16+rand()*.35),b+.35+rand()*.32,z+(rand()-.5)*.37]],.012);
    }
    for(let j=0;j<12;j++){
      const a=at(.23+rand()*(w-.22)),s=.013+rand()*.095;
      profile(pick(['brick','ceiling','cut']),[[a,.001],[a+s,.001],[a+s*.71,s*.51],[a+s*.14,s*.54]],z+pick([-1,1])*(.135+rand()*.2),s*.64);
    }
  }
  // Steam mains, battered hangers, stop valve and knotted cable loom.
  for(const [x,y,r] of [[-6.62,4.25,.118],[-6.65,4.64,.065],[-6.31,4.26,.043]]){
    rod('rust',[x,y,-10],[x,y,9],r,14);
    for(let z=-8.9;z<9;z+=3.28){
      rod('steel',[x,y,z-.045],[x,y,z+.045],r+.03,12,true);
      if(r>.1)for(let j=0;j<8;j++){
        const tx=x+Math.cos(j*Math.PI/4)*(r+.014),ty=y+Math.sin(j*Math.PI/4)*(r+.014);
        rod('rust',[tx,ty,z-.059],[tx,ty,z+.059],.011,6,true);
      }
    }
  }
  for(let z=-8.7;z<9;z+=2.75){
    box('steel',-6.58,4.073,z,.87,.04,.055);
    rod('steel',[-6.99,3.82,z],[-6.21,4.074,z],.019,5);
  }
  const a=-6.62, b=-7.45;
  rod('rust',[a,.08,b],[a,4.26,b],.096,16);
  for(const y of [.21,1.04,2.55,3.87])rod('steel',[a,y,b],[a,y+.07,b],.126,12,true);
  rod('steel',[a,1.43,b],[a+.27,1.43,b],.047,10,true);
  const valve=Array.from({length:21},(_,i)=>[a+.28,1.43+.162*Math.cos(Math.PI*i/10),b+.162*Math.sin(Math.PI*i/10)]);
  cord('rust',valve,.018);
  for(let i=0;i<20;i+=5)rod('rust',[a+.28,1.43,b],valve[i],.012);
  colliders.push({minX:-7,maxX:-6.28,minZ:b-.18,maxZ:b+.18});
  for(let j=0;j<3;j++){
    const pts=[];
    for(let i=0;i<=28;i++){
      const t=i/28;
      pts.push([-3.4+6.8*t,5.04-(1.12+j*.22)*4*t*(1-t),2.875-j*.071+.15*Math.sin(7*t+j)]);
    }
    cord(j===2?'rust':'cable',pts,.009+j*.003);
  }
  // Incomplete linear fluorescent housings; no light or emissive fill.
  for(const [x,z,h] of [[-1.4,-6.9,4.56],[1.65,1.2,4.46],[-1,6.4,4.59]]){
    for(const px of [x-.64,x+.64])rod('cable',[px,h,z],[px,5.56,z],.008);
    box('steel',x,h,z,1.77,.1,.265);box('dark',x,h-.051,z,1.68,.016,.23);
    for(const px of [x-.762,x+.762])box('cement',px,h-.096,z,.046,.1,.187);
    rod('edge',[x-.758,h-.103,z-.061],[x+.758,h-.103,z-.061],.017,8);
    if(z<0)rod('edge',[x-.758,h-.103,z+.061],[x+.758,h-.103,z+.061],.017,8);
  }
  // Slab seams and branching hairline fracture ribbons. No post-process decals.
  function fissure(x,z,angle,n,width,y,depth=1){
    for(let i=0;i<n;i++){
      angle+=(rand()-.5)*1.01;
      const d=.05+rand()*.235, u=x+d*Math.cos(angle), v=z+d*Math.sin(angle);
      if(Math.abs(u)>6.99||v< -9.98||v>8.98||(y>5 && u> -2.9 && u<1.36 && v> -2.94 && v< -.32))break;
      const s=width*(1-i/n), X=s*Math.sin(angle), Z=-s*Math.cos(angle);
      face('joint',[[x-X,y,z-Z],[x+X,y,z+Z],[u+X*.65,y,v+Z*.65],[u-X*.65,y,v-Z*.65]],y<1);
      if(depth&&rand()<.18)fissure(x,z,angle+pick([-1,1])*.91,5,s*.63,y,0);
      x=u; z=v;
    }
  }
  for(const y of [.0017,5.497]){
    for(const z of [-6.6,-3.3,.03,3,6.07])box('cut',0,y,z,13.99,.0017,.008);
    for(const x of [-3.35,3.35])box('cut',x,y,-.5,.008,.0017,18.96);
    for(let i=0;i<13;i++)fissure(rand()*13-6.5,rand()*17-9,rand()*6.28,14,.003+rand()*.006,y);
  }
  const meshes={};
  for(const [key,data] of buckets){
    if(!data.i.length)continue;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(data.p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(data.n,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(data.u,2));
    g.setIndex(data.i);g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,mat[key]);
    mesh.name='Hall · '+key;
    mesh.castShadow=!mat[key].transparent && key!=='floor' && key!=='joint';
    mesh.receiveShadow=!mat[key].transparent;
    root.add(mesh);meshes[key]=mesh;
  }
  return {root,colliders,meshes,floor:meshes.floor};
}
