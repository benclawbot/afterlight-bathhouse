import * as THREE from 'three';

// The Last Bathhouse • everything that came after the water was shut off.
// Construct once, then flatten loose objects into a handful of static buffers.
export function buildProps(scene, mats = {}) {
  const PI = Math.PI, tau = PI*2, {sin,cos,abs,pow} = Math;
  let seed=0x1afaa002;
  function rnd(a=0,b=1) { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return a+(b-a)*seed/4294967296; }
  const group = new THREE.Group(); group.name='The occupants'; scene.add(group);
  const colliders=[], buckets=new Map();
  const V=(...p)=>new THREE.Vector3(...p);
  const mat=(name,params={})=>new THREE.MeshStandardMaterial({name,vertexColors:true,roughness:.82,...params});
  function paint(w,h,draw) {
    if(typeof document==='undefined') return null;
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const c=canvas.getContext('2d'); if(!c) return null;
    draw(c,w,h);
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace; tex.anisotropy=4;
    return tex;
  }
  const cotton=paint(512,512,(c,w,h)=>{
    c.fillStyle='#dedbd5';c.fillRect(0,0,w,h);
    for(let i=0;i<350;i++){
      const x=rnd(0,w),y=rnd(0,h),r=rnd(4,73),g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,i%4?'rgba(78,52,36,.082)':'rgba(247,245,229,.28)');g.addColorStop(1,'rgba(93,71,53,0)');
      c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
    }
    const im=c.getImageData(0,0,w,h),data=im.data;
    for(let i=0;i<data.length;i+=4){
      const x=i/4%w,y=(i/4/w)|0,d=rnd(-17,19)+((x+y)%2?11:-11)+(y%3?6:-9);
      for(let k=0;k<3;k++)data[i+k]+=d;
    }
    c.putImageData(im,0,0);
  });
  const cloth=mat('Oil-stained linen',{map:cotton,side:THREE.DoubleSide,roughness:1});
  const metal=mat('Worn enamel',{metalness:.4,roughness:.53,map:cotton});
  const raw=mat('Weathered scrap',{map:cotton});
  const glass=mat('Bottle glass',{metalness:.1,roughness:.15});
  const paperArt=paint(512,640,(c,w,h)=>{
    c.fillStyle='#dfd4be';c.fillRect(0,0,w,h);
    c.fillStyle='#3b352d'; c.font='bold 61px serif';c.fillText('LA TRIBUNE',22,77);
    c.fillRect(20,92,470,6);c.fillRect(20,105,470,2);
    for(let i=0;i<3;i++)for(let j=0;j<54;j++){
      let x=i*158+22,y=126+j*9;
      if(i<2 && j<23)continue;
      while(x<154+i*158){let l=rnd(4,31); c.fillRect(x,y,l,rnd(2,5));x+=l+4;}
    }
    c.fillRect(22,121,303,191);
    for(let x=22;x<325;x+=4){c.fillStyle='rgba(232,222,191,.32)'; c.fillRect(x,121,4,rnd(20,136));}
    c.strokeStyle='#efe4ca'; c.lineWidth=4;c.beginPath();c.moveTo(28,259);c.lineTo(227,147);c.lineTo(312,246);c.stroke();
    c.fillStyle='#755b3733'; c.fillRect(245,0,6,h); c.fillRect(0,317,w,7);
  });
  const news=mat('Loose newsprint',{map:paperArt,side:THREE.DoubleSide});
  const shadeTex=paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'#ffffffed');g.addColorStop(.43,'#ffffff8a');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  const ao=new THREE.MeshBasicMaterial({name:'Contact dirt',map:shadeTex,transparent:true,vertexColors:true,depthWrite:false,opacity:.63});
  const up=V(0,1,0),pos=V(),norm=V(),color=new THREE.Color(),normalM=new THREE.Matrix3();
  const identity=new THREE.Matrix4();
  function frame(x,y,z,angle=0){return new THREE.Matrix4().makeRotationY(angle).setPosition(x,y,z);}
  function add(g,m,tint,x=0,y=0,z=0,rx=0,ry=0,rz=0,local=identity){
    if(!buckets.has(m)) buckets.set(m,{position:[],normal:[],color:[],uv:[],index:[]});
    const b=buckets.get(m), offset=b.position.length/3;
    let transform=new THREE.Matrix4();
    if(rx?.isQuaternion)transform.makeRotationFromQuaternion(rx);
    else transform.makeRotationFromEuler(new THREE.Euler(rx,ry,rz,'YXZ'));
    transform.setPosition(x,y,z).premultiply(local);normalM.getNormalMatrix(transform);
    const a=g.attributes;
    if(!a.normal)g.computeVertexNormals();
    color.set(tint);
    for(let i=0;i<a.position.count;i++){
      pos.fromBufferAttribute(a.position,i).applyMatrix4(transform);
      norm.fromBufferAttribute(a.normal,i).applyMatrix3(normalM).normalize();
      const dirt = m===ao ? 1 : (.69+.31*Math.min(1,Math.max(0,pos.y)*6))*(.93+.07*norm.y);
      b.position.push(pos.x,pos.y,pos.z);b.normal.push(norm.x,norm.y,norm.z);
      b.color.push(color.r*dirt,color.g*dirt,color.b*dirt);
      b.uv.push(a.uv?.getX(i)||0,a.uv?.getY(i)||0);
    }
    if(g.index)for(const id of g.index.array)b.index.push(offset+id);
    else for(let i=0;i<a.position.count;i++)b.index.push(offset+i);
    g.dispose();
  }
  const box=(t,m,c,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>add(new THREE.BoxGeometry(w,h,d),m,c,x,y,z,rx,ry,rz,t);
  const cyl=(t,m,c,x,y,z,r1,r2,h,n=16)=>add(new THREE.CylinderGeometry(r1,r2,h,n),m,c,x,y,z,0,0,0,t);
  function pipe(t,m,c,from,to,r,n=8){
    const a=V(...from),b=V(...to),dir=b.clone().sub(a),mid=a.add(b).multiplyScalar(.5);
    add(new THREE.CylinderGeometry(r,r,dir.length(),n),m,c,mid.x,mid.y,mid.z,new THREE.Quaternion().setFromUnitVectors(up,dir.normalize()),0,0,t);
  }
  function line(t,m,c,pts,r,n=24,closed=false){
    const path=new THREE.CatmullRomCurve3(pts.map(p=>V(...p)),closed);
    add(new THREE.TubeGeometry(path,n,r,6,closed),m,c,0,0,0,0,0,0,t);
  }
  function shadow(t,x,z,w,d,y=.009) {
    if(shadeTex)add(new THREE.PlaneGeometry(w,d),ao,0x150f0b,x,y,z,-PI/2,0,0,t);
  }
  function textile(t,m,c,nx,ny,fn) {
    const g=new THREE.PlaneGeometry(1,1,nx,ny),a=g.attributes.position;
    for(let i=0;i<a.count;i++)a.setXYZ(i,...fn(i%(nx+1)/nx,Math.floor(i/(nx+1))/ny));
    g.computeVertexNormals();add(g,m,c,0,0,0,0,0,0,t);
  }
  function soften(t,c,x,y,z,w,h,d,power,yaw=0) {
    const sp=(v,p=power)=>Math.sign(v)*pow(abs(v),p);
    const g=new THREE.SphereGeometry(1,40,22),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const u=sp(p.getX(i)),v=sp(p.getY(i)),q=sp(p.getZ(i));
      const creases=.009*sin(q*17+u*9)*cos(14*u+q*5)+.006*cos(27*q-u*16);
      p.setXYZ(i,w*.5*u+.006*sin(q*15),h*.5*v+creases+.016*(u*u+q*q-1),d*.5*q+.009*sin(u*12));
    }
    g.computeVertexNormals();add(g,cloth,c,x,y,z,0,yaw,0,t);
  }
  // The bed sits on a dismantled fruit pallet, with one side of the cover
  // hanging to the floor. The piping is built along the compressed edges.
  const bed=frame(-5.45,0,5.29,-.21);
  shadow(bed,0,0,2.7,3.82); shadow(bed,0,0,2.12,3.22);
  for(const x of [-.54,0,.54])box(bed,raw,0x6e5339,x,.05,0,.09,.1,2);
  for(let i=0;i<10;i++)box(bed,raw,i%2?0xa4835e:0x8b7257,rnd(-.04,.04),.117,-.93+i*.21,1.29,.035,.17,0,rnd(-.012,.012));
  soften(bed,0xe2cf9e,0,.24,0,1.32,.24,2.04,.155);
  for(let y of [.18,.309]){
    const edge=[];
    for(let i=0;i<64;i++){
      const a=i*tau/64, f=v=>Math.sign(v)*pow(abs(v),.24);
      edge.push([.664*f(cos(a)),y+.005*sin(9*a),1.026*f(sin(a))]);
    }
    line(bed,cloth,0xac936b,edge,.008,80,true);
  }
  soften(bed,0xe4dac3,-.18,.424,.705,.86,.20,.47,.58,.11);
  soften(bed,0x837b68,.26,.428,.82,.62,.15,.35,.55,-.23);
  function duvet(u,v) {
    const l=1.66*u,drop=Math.max(0,l-1.247);
    const x=-.61+Math.min(l,1.247)+.069*(1-Math.exp(-drop*28))+.028*sin(8*v+12*u);
    const z=-1.10+v*1.53+.10*sin(5*u+1.2)*v+.06*cos(8*u);
    const h=.433+.037*sin(26*u+6*v)*sin(11*v-4*u)+.012*cos(58*u+8*v)+.018*sin(17*v-3*u)+.057*sin(PI*v);
    const y=h-drop*.91-.14*Math.min(1,Math.max(0,(-z-.95)*7))+.042*Math.exp(-((v-.91)**2)*400);
    return [x,Math.max(.022,y),z];
  }
  textile(bed,cloth,0x455362,60,44,duvet);
  for(const [v0,w,col] of [[.84,.044,0x9e9c8d],[.81,.013,0xaea696],[.942,.035,0xa9a492],[.02,.022,0x9c9082]]){
    textile(bed,cloth,col,60,4,(u,v)=>{const p=duvet(u,v0+v*w);p[1]+=.004;p[0]+=.003;return p;});
  }
  line(bed,cloth,0x41404a,Array.from({length:40},(_,i)=>duvet(i/39,1)),.016,60);
  // Fallen cardigan: cuff, sleeve, crumpled body and a ribbed neck.
  const coat=frame(-4.23,.005,4.62,.52);
  shadow(coat,0,0,1.28,1.22);
  textile(coat,cloth,0x8b462f,28,29,(u,v)=>[(u-.5)*(.50+v*.16)+.024*sin(v*12),.067+.036*cos(21*u+5*v)*sin(v*6-u*4)+.022*cos(13*v),.74*(v-.5)+.03*cos(u*11)]);
  for(const s of [-1,1]){
    line(coat,cloth,0x964c33,[[.18*s,.075,.24],[.315*s,.088,.183],[.38*s,.08,-.013],[.36*s,.079,-.135],[.29*s,.094,-.224]],.075);
    pipe(coat,cloth,0x633325,[.29*s,.094,-.224],[.246*s,.094,-.265],.062,12);
  }
  for(let i=0;i<5;i++)cyl(coat,metal,0x594634,.02,.119,.189-i*.098,.011,.011,.006);
  colliders.push({minX:-6.37,maxX:-4.58,minZ:4.14,maxZ:6.47});
  // Salvaged steel chair with splayed legs, flaking bent plywood and screws.
  const chair=frame(5.04,0,-.48,-.96);
  shadow(chair,0,0,1.43,1.23);
  for(const s of [-1,1]){
    line(chair,metal,0x725441,[[s*.228,.022,.235],[s*.193,.38,.177],[s*.19,.429,.148],[s*.19,.428,-.16],[s*.21,.38,-.20],[s*.244,.022,-.263]],.014);
    line(chair,metal,0x685347,[[s*.195,.32,-.211],[s*.197,.43,-.21],[s*.202,.713,-.259],[s*.206,.867,-.305]],.014);
    for(const z of [.235,-.263]){cyl(chair,raw,0x282323,s*(z>0?.228:.244),.019,z,.018,.019,.038);shadow(chair,s*.23,z,.20,.19);}
    pipe(chair,metal,0x624331,[s*.21,.192,-.233],[s*.21,.19,.21],.008);
  }
  for(let i=0;i<5;i++)box(chair,raw,i%2?0x925539:0x985e42,0,.452,-.16+.083*i,.454,.026,.080,.008*i);
  for(let i=0;i<2;i++){
    box(chair,raw,i?0x965f3a:0x815034,0,.734+.097*i,-.269-.018*i,.477,.091,.026,-.2);
    for(const s of [-1,1])pipe(chair,metal,0x9b9078,[s*.20,.73+.097*i,-.265-.018*i],[s*.20,.73+.097*i,-.25-.018*i],.006);
  }
  colliders.push({minX:4.71,maxX:5.38,minZ:-.81,maxZ:-.11});
  // A crate of empties. Open bottle necks are modeled in cross section.
  function bottle(x,y,z,angle,tone,fallen=false) {
    const t=frame(x,y,z,angle); if(fallen)t.multiply(new THREE.Matrix4().makeRotationX(PI/2));
    let r=rnd(.031,.043),k=rnd(.93,1.14);
    const pts=[[0,0],[.87,0],[1,.012],[1,.15],[.96,.171],[.52,.203],[.36,.217],[.36,.264],[.44,.266],[.44,.275],[.27,.275],[.27,.253]];
    add(new THREE.LatheGeometry(pts.map(([a,b])=>new THREE.Vector2(a*r,b*k)),16),glass,tone,0,0,0,0,0,0,t);
    cyl(t,raw,rnd()>.6?0xb79b60:0xe6dbb9,0,.093*k,0,r+.0008,r+.0008,.069*k);
    cyl(t,raw,0x713826,0,.097*k,0,r+.0012,r+.0012,.009*k);
    cyl(t,metal,0x7c6245,0,.24*k,0,.37*r,.37*r,.009);
    if(!fallen)shadow(t,0,0,.27,.24);
    else shadow(frame(x,0,z,angle),0,.12,.19,.63);
  }
  const crate=frame(5.86,0,.43,.15);
  shadow(crate,0,0,1.36,1);
  box(crate,raw,0x4f655b,0,.024,0,.584,.044,.4);
  for(const s of [-1,1]){
    for(const h of [.061,.22,.293]){
      box(crate,raw,0x58665c,0,h,s*.2,.6,.041,.019);
      box(crate,raw,0x546455,s*.29,h,0,.019,.041,.41);
    }
    for(let i=-5;i<=5;i++)box(crate,raw,0x516557,i*.056,.147,s*.2,.013,.282,.018);
    for(let i=-3;i<=3;i++)box(crate,raw,0x58675a,s*.29,.147,i*.059,.018,.282,.016);
  }
  for(let i=0;i<6;i++)bottle(5.72+(i%3)*.097,.047,.37+Math.floor(i/3)*.096,i, i%2?0x3d4a26:0x66301b);
  colliders.push({minX:5.53,maxX:6.19,minZ:.18,maxZ:.68});
  for(const [x,z] of [[-4.10,5.86],[-4.25,5.79],[-4.19,5.97],[5.48,.63],[-5.78,-.87],[3.92,4.47]])bottle(x,0,z,rnd(0,6),rnd()>.5?0x374327:0x542712);
  for(const [x,z] of [[-4.09,5.49],[4.72,.21],[-3.28,-1.43],[3.62,4.11]])bottle(x,.043,z,rnd(0,6),0x452413,true);
  function can(x,z,a,crush) {
    const t=frame(x,crush?.038:.004,z,a);
    if(crush)t.multiply(new THREE.Matrix4().makeRotationX(PI/2));
    const h=crush?.097:.128;
    const g=new THREE.CylinderGeometry(.033,.033,h,14,5),p=g.attributes.position;
    if(crush)for(let i=0;i<p.count;i++){
      const v=cos(p.getY(i)/h*PI);
      p.setX(i,p.getX(i)*(1-v*.44)+sin(78*p.getY(i))*.009);
    }
    g.computeVertexNormals();add(g,metal,rnd()>.52?0xa32e22:0x476580,0,h/2,0,0,0,0,t);
    for(const y of [0,h])cyl(t,metal,0xb2b2a6,0,y,0,.0337,.0337,.005);
    cyl(t,raw,0x211a15,.009,h+.003,0,.008,.008,.001,8);
    shadow(frame(x,0,z,a),0,crush?h/2:0,.155,crush?.335:.17);
  }
  for(const [i,[x,z]] of [[-4.24,6.31],[-4.13,6.22],[-3.78,5.28],[5.21,-.91],[5.27,-.83],[4.32,1.54],[-5,-.6],[-5.15,-.73]].entries())can(x,z,rnd(0,tau),i%3!==0);
  // Enamel bucket with steel bail and a shallow stain inside.
  const pail=frame(-5.28,0,-.95,.31);
  shadow(pail,0,0,.94,.86);
  add(new THREE.LatheGeometry([[0,0],[.127,.005],[.166,.294],[.172,.298],[.172,.31],[.156,.312],[.156,.291],[.12,.024],[0,.024]].map(a=>new THREE.Vector2(...a)),28),metal,0x9a9888,0,0,0,0,0,0,pail);
  cyl(pail,glass,0x403725,0,.065,0,.125,.125,.002,24);
  for(const h of [.047,.26,.305])add(new THREE.TorusGeometry(.126+h*.13,.005,6,32),metal,0x855334,0,h,0,PI/2,0,0,pail);
  line(pail,metal,0x433e34,[[-.165,.265,0],[-.18,.25,.092],[-.13,.211,.147],[0,.195,.185],[.13,.211,.147],[.18,.25,.092],[.165,.265,0]],.004);
  colliders.push({minX:-5.44,maxX:-5.11,minZ:-1.11,maxZ:-.79});
  function page(x,y,z,angle,w=.245,d=.34) {
    const t=frame(x,y,z,angle), curl=rnd(0,.059);
    textile(t,news,rnd()>.5?0xf3f2eb:0xd1c3a7,7,9,(u,v)=>[(u-.5)*w,.005*sin(6*v+u)+curl*(u**5)*((1-v)**3)+abs(u-.5)*.012,(v-.5)*d]);
    shadow(t,0,0,w*1.52,d*1.62,-.005);
  }
  page(5.04,.482,-.48,-.73);
  for(const [x,z] of [[4.67,-.87],[4.66,-1.1],[4.38,-.69],[-3.86,5.93],[-3.7,6.16],[-3.58,6.19],[-4.83,-1.27],[-4.4,-1.65],[4.64,3.67],[3.8,4.08],[-2.94,7.55]])page(x,.015+rnd(0,.012),z,rnd(-PI,PI),rnd(.18,.335),rnd(.24,.4));
  // Coiled, abandoned extension lead. Interrupt its regularity at the free end.
  const lead=frame(-5.87,0,.87,.285);
  const coil=[];
  for(let i=0;i<=88;i++){
    const t=i/88,a=t*tau*3.28,r=.185+t*.16;
    coil.push([r*cos(a)+.02*sin(3*a),.016+.042*t,r*sin(a)*.78]);
  }
  coil.push([-.44,.023,.43],[-.18,.011,.72],[.31,.012,.91],[.94,.012,.71],[1.25,.012,.89],[1.66,.012,1.19]);
  line(lead,raw,0x292425,coil,.012,150);
  box(lead,raw,0x322821,1.687,.027,1.21,.091,.046,.052,0,-.58);
  for(const [m,b] of buckets) {
    const geo=new THREE.BufferGeometry();
    for(const attr of ['position','normal','color','uv'])geo.setAttribute(attr,new THREE.Float32BufferAttribute(b[attr],attr==='uv'?2:3));
    geo.setIndex(b.index);geo.computeBoundingSphere();
    const mesh=new THREE.Mesh(geo,m);mesh.name=m.name;
    mesh.castShadow=m!==ao && m!==news;mesh.receiveShadow=m!==ao;group.add(mesh);
  }
  buckets.clear();
  // Four site-specific wall paintings. Broken edges and bare patches are
  // transparent so plaster and lighting read through the pigment.
  function graffiti(name,x,y,z,angle,w,h,design) {
    const tex=paint(1024,512,(c,width,height)=>{
      const ink='#191e23', chalk='#dfd2b8', orange='#c5502c',blue='#1a4da3';
      function stroke(d,col,size,fill){
        const p=new Path2D(d);c.lineJoin='round';c.lineCap='round';
        if(fill){c.fillStyle=fill;c.fill(p);}
        if(size){c.strokeStyle=col;c.lineWidth=size;c.stroke(p);}
      }
      function dot(x,y,r,col){c.beginPath();c.fillStyle=col;c.arc(x,y,r,0,tau);c.fill();}
      function mist(x,y,w,h,col,n) {
        c.fillStyle=col;
        for(let j=0;j<n;j++){
          const a=rnd(0,tau),r=rnd()**.64;
          c.globalAlpha=.54*(1-r);
          c.fillRect(x+cos(a)*r*w,y+sin(a)*r*h,rnd(.5,4),rnd(1,3));
        }
        c.globalAlpha=1;
      }
      function signed(x,y,sc,col) {
        c.save();c.translate(x,y);c.rotate(-.14);c.scale(sc,sc);
        stroke('M4 23Q80 -10 64 18L0 90L82 54L118 5L76 86Q129 52 141 16Q124 91 151 79L181 11L162 93L239 22M157 55L212 78L259 43M26 111Q264 39 268 98L211 88',col,7);
        stroke('M96 -7L100 -35L124 -17L145 -40L150 -11L185 -25L181 0Z',col,5);c.restore();
      }
      if(design===0){
        // Kingfisher diving through an old safety mark.
        mist(518,251,470,230,blue,8800);
        c.save();c.translate(488,239);c.rotate(-.34);c.scale(1.23,1);
        dot(0,0,183,orange); dot(0,0,167,'#9d3f27');
        c.globalCompositeOperation='destination-out';dot(0,0,158,ink);c.restore();
        stroke('M92 399L342 296L148 315L428 217L142 219L343 182L83 122L414 155',blue,7);
        stroke('M196 409L405 325L587 219Q683 121 776 231L972 265L739 275Q542 447 387 364Z',ink,13,orange);
        stroke('M127 357L406 247L166 200L369 204L114 92L445 131L248 35Q535 28 615 203Q695 132 766 226L866 249L730 247Q611 335 466 324Z',ink,14,blue);
        stroke('M360 77Q518 77 599 228M242 134Q459 236 561 231M297 220L537 249M287 310L585 261M455 294L595 280',chalk,7);
        stroke('M377 106Q475 150 521 202L403 156M196 116L437 202M237 239L398 253M404 65L577 192',ink,9);
        stroke('M606 243Q630 172 709 201Q661 201 670 224L716 238Q671 229 655 269L584 327Z',ink,6,chalk);
        stroke('M712 224L970 265L723 250L677 229Z',ink,4,ink);
        dot(697,216,17,ink);dot(701,211,5,chalk);
        stroke('M459 347Q551 369 601 326M579 371L627 328M646 302L670 278',chalk,7);
        signed(728,379,.74,ink);
        for(const [x,y] of [[318,344],[492,369],[465,377],[367,332],[535,344],[585,341],[265,357],[658,320],[316,227],[803,252]]){
          const d=rnd(25,101);stroke('M'+x+' '+y+'l1 '+d,ink,rnd(1.5,5));dot(x+1,y+d,2.6,ink);
        }
      } else if (design===1){
        mist(499,284,448,166,orange,4800);
        signed(101,173,1.45,orange);signed(624,225,1.22,blue);
        const paths=[
          'M88 337L210 142L168 111L321 123L259 220L325 191L284 263L215 282L163 365Z',
          'M249 371L342 155L448 127L370 288L446 237L390 347Z',
          'M383 359L486 140L582 118L563 177L498 213L578 202L540 254L480 268L465 303L548 271L517 342Z',
          'M517 354L624 228L588 127L696 98L699 182L789 105L865 141L746 239L799 338L685 371L680 292L620 359Z'];
        c.save();c.translate(15,26);for(const p of paths)stroke(p,ink,26,ink);c.restore();
        for(const p of paths)stroke(p,chalk,35,ink);
        for(const p of paths)stroke(p,ink,16,'#738b9b');
        stroke('M196 135L287 140M355 170L402 156M485 158L554 137M617 139L673 121M773 136L814 146',chalk,7);
        signed(699,361,.85,orange);
        for(let i=0;i<18;i++){
          const x=rnd(165,774),y=rnd(281,333);stroke('M'+x+' '+y+'l2 '+rnd(30,114),ink,rnd(1,3));
        }
      }else if(design===2){
        c.save();c.rotate(-.027);c.font='900 110px sans-serif';c.fillStyle='#4b4540';
        c.fillText('BAINS  03',83,235);c.font='bold 38px monospace';c.fillText('DOUCHES   /   VESTIAIRES',96,298);c.restore();
        stroke('M730 198H937L846 111M937 198L844 278','#474640',26);
        signed(381,279,1.73,ink);signed(82,377,.84,orange);
        mist(512,293,245,130,ink,1300);
      }else{
        mist(482,246,360,178,ink,3000);
        stroke('M170 317Q337 32 487 277Q653 32 784 269L856 135M100 410L746 75L598 311L781 360',orange,12);
        signed(192,185,2.41,ink);signed(681,353,.92,blue);
        stroke('M404 164Q468 47 536 164M444 124L452 90M489 118L513 65',ink,8);
      }
      c.globalCompositeOperation='destination-out';
      for(let i=0;i<1370;i++){
        c.globalAlpha=rnd(.27,1);
        const x=rnd(0,1024),y=rnd(0,512),r=pow(rnd(),6)*7+.5;
        c.fillRect(x,y,r*1.3,r);
        if(r>4)for(let j=0;j<5;j++)c.fillRect(x+rnd(-r,r),y+rnd(-r,r),rnd(1,r),rnd(2,r));
      }
      const data=c.getImageData(0,0,width,height);
      for(let i=3;i<data.data.length;i+=4) if(data.data[i]) data.data[i]*=rnd(.65,1);
      c.putImageData(data,0,0);
    });
    if(!tex)return;
    const m=new THREE.MeshStandardMaterial({name,map:tex,roughness:1,transparent:true,depthWrite:false,alphaTest:.045,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m);
    mesh.name=name;mesh.position.set(x,y,z);mesh.rotation.y=angle;mesh.receiveShadow=true;
    group.add(mesh);
  }
  graffiti('Diving bird',-6.988,2.22,5.91,PI/2,5.2,2.8,0);
  graffiti('Blue throw-up',-6.989,1.92,-.21,PI/2,5.57,2.98,1);
  graffiti('Vestiaires',-1.12,2.77,-9.988,0,5.1,2.7,2);
  graffiti('Tags at inlet',6.988,2.42,-6.34,-PI/2,5.38,2.29,3);
  return colliders;
}
