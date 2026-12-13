import * as T from 'three';

function sample(texture, srgb=false) {
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  if (srgb) texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Async file transport, synchronous material graph. Map scale lives in architecture.js.
export function buildMaterials() {
  const maps = new Map(), jobs = [], m = {};
  const loader = new T.TextureLoader();
  function scanned(name) {
    if (!maps.has(name)) {
      const set = {};
      for (const [prop, kind] of [['map','diff'], ['normalMap','nor_gl'], ['roughnessMap','rough']]) {
        const url = new URL('./materials/'+name+'-'+kind+'.jpg',import.meta.url).href;
        jobs.push(new Promise((resolve,reject)=>{
          set[prop] = sample(loader.load(url,resolve,undefined,()=>reject(new Error('Texture missing: '+url))),prop==='map');
        }));
      }
      maps.set(name,set);
    }
    return maps.get(name);
  }
  const slab=scanned('concrete_floor_damaged_01'), iron=scanned('rusty_metal_04');
  function add(name,set,color,roughness,normal,metalness=0) {
    const mat = m[name] = new T.MeshStandardMaterial({...set,roughness,metalness,normalScale:new T.Vector2(normal,normal)});
    mat.name='Bathhouse / '+name;
    mat.color.setRGB(...color);
    return mat;
  }
  add('floor',scanned('worn_tile_floor'),[1.52,1.63,1.80],.98,1.25);
  add('wall',scanned('damaged_plaster'),[1.03,1.19,1.38],.98,.72);
  add('ceiling',slab,[2.25,2.49,2.86],1,1.54);
  add('cement',slab,[1.89,2.29,2.90],1,1.24);
  add('cut',slab,[1.31,1.34,1.39],1,1.89);
  add('steel',iron,[.48,.61,.69],.85,.78,.54);
  add('rust',iron,[1.18,.86,.67],1,.97,.23);
  add('wood',scanned('rough_wood'),[1.19,.89,.64],1,.85);
  add('dark',iron,[.13,.17,.21],1,.65,.28);
  const field=surfaceField(), wear=bitmap(field,512);
  add('tile',glazed(field),[1,1,1],1,.9);
  for(const [name,kind] of Object.entries({floor:'FLOOR', wall:'WALL', ceiling:'CEILING', tile:'TILE', rust:'IRON', steel:'IRON'})){
    weather(m[name],kind,wear);
  }
  Object.defineProperty(m,'ready',{value:Promise.all(jobs)});
  return m;
}

// A single periodic field supplies potholes, flaking edges, dust and hairline cracks.
// Seeded by channel rather than screen coordinate, so details never swim with the camera.
function surfaceField() {
  let seed=182759;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const n=512, mask=n-1, data=new Uint8Array(n*n*4), lut=new Float32Array(128*128);
  for(let i=0;i<lut.length;i++)lut[i]=random();
  function noise(x,y,size) {
    x*=size/n; y*=size/n;
    const i=x|0, j=y|0, k=(i+1)&(size-1), l=(j+1)&(size-1);
    let u=x-i,v=y-j;
    u=u*u*(3-2*u);v=v*v*(3-2*v);
    return (lut[j*128+i]*(1-u)+lut[j*128+k]*u)*(1-v)+(lut[l*128+i]*(1-u)+lut[l*128+k]*u)*v;
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(x+n*y)*4;
    const a=noise(x,y,8),b=noise(x,y,16),c=noise(x,y,32),d=noise(x,y,64),e=noise(x,y,128);
    data[i]=255*(a*.45+b*.27+c*.15+d*.08+e*.05);
    data[i+1]=255*(c*.32+d*.28+e*.24+random()*.16);
    data[i+2]=255*random();data[i+3]=0;
  }
  // A fork grows from stressed points, not from every seam.
  function fissure(x,y,dx,dy,length,width,depth){
    for(let j=0;j<length;j++){
      const px=x+(random()-.53)*1.21, py=y+(random()-.53)*1.21;
      const strength=(1-j/length)*.65+.35;
      for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
        const u=Math.round(px)+a,v=Math.round(py)+b;
        const t=4*((u&mask)+n*(v&mask))+3;
        const edge=Math.max(0,1-(Math.abs(px-u)+Math.abs(py-v))/(width+.3));
        data[t]=Math.max(data[t],Math.round(255*edge*strength));
      }
      if(depth&&j>7&&random()<.023) {
        const q=random()<.5?-1:1;
        fissure(x,y,dx*.6+dy*q*.8,dy*.6-dx*q*.8,length*.43,width*.75,depth-1);
      }
      if(random()<.16){
        const a=(random()-.5)*1.2,c=Math.cos(a),s=Math.sin(a);
        [dx,dy]=[dx*c+dy*s,dy*c-dx*s];
      }
      x+=dx*.72;y+=dy*.72;
    }
  }
  for(let i=0;i<12;i++) {
    const a=random()*Math.PI*2;
    fissure(random()*n,random()*n,Math.cos(a),Math.sin(a),62+random()*154,1+random()*.8,2);
  }
  return data;
}
function bitmap(data,size,srgb=false) {
  const t=sample(new T.DataTexture(data,size,size,T.RGBAFormat),srgb);
  t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
}

// Eight 150 mm pressed tiles per metre-twenty, exactly aligned to the chipped
// silhouettes of the individual courses. Simulate glaze shrinkage against the
// grout line, then differentiate the resulting relief in both tangent directions.
function glazed(field) {
  const n=512, count=n*n;
  const albedo=new Uint8ClampedArray(count*4),normals=new Uint8ClampedArray(count*4);
  const relief=new Float32Array(count),gloss=new Uint8Array(count);
  const sat=x=>Math.max(0,Math.min(1,x));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=x+n*y,k=i*4,u=(x&63)+.5,v=(y&63)+.5;
    const grain=field[k+2]/255, erosion=field[k+1]/255, soak=field[k]/255;
    const d=Math.min(u,64-u,v,64-v)+(erosion-.55)*1.7+(grain-.5)*.55;
    const coat=sat((d-.5)*1.05),lip=sat((d-.7)*.29);
    const spall=sat((.37-erosion)*11)*sat((7-d)*.28);
    const glaze=coat*(1-spall);
    const stripe=(y>>6)===6;
    const chip=field[k+3]/255;
    const salt=field[((x>>6)+8*(y>>6))*4+2]/255;
    const level=.81+salt*.14+grain*.08+(soak-.5)*.35-chip*.86;
    const edge=1+lip*.10;
    const grit=(.47+grain*.38+erosion*.28)*(1-glaze);
    albedo[k]=86*grit+glaze*level*(stripe?60:151)*edge;
    albedo[k+1]=80*grit+glaze*level*(stripe?97:174)*edge;
    albedo[k+2]=70*grit+glaze*level*(stripe?102:166)*edge;
    albedo[k+3]=255;
    relief[i]=glaze*(.39+.53*lip+soak*.12-chip*.45)+(grain-.5)*(.19-glaze*.16);
    gloss[i]=(1-glaze)*238+glaze*(56+erosion*73+salt*12);
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=x+y*n,k=i*4;
    const a=(relief[((x-1)&511)+n*y]-relief[((x+1)&511)+n*y])*.69;
    const b=(relief[x+n*((y-1)&511)]-relief[x+n*((y+1)&511)])*.69;
    const z=127/Math.sqrt(1+a*a+b*b);
    normals[k]=128+a*z;normals[k+1]=128+b*z;normals[k+2]=128+z;normals[k+3]=255;
  }
  // Use one channel on the CPU; Three's standard material samples roughness from G.
  const rgba=new Uint8Array(count*4);
  for(let i=0;i<count;i++){rgba[i*4+1]=gloss[i];rgba[i*4+3]=255;}
  return {map:bitmap(new Uint8Array(albedo.buffer),n,true),normalMap:bitmap(new Uint8Array(normals.buffer),n),roughnessMap:bitmap(rgba,n)};
}

// Sample runoff, oxidization and saturation in room space. Darker capillary fringes
// are intentionally wider than the region reflecting a continuous film of water.
function weather(mat,kind,field){
  mat.defines={...mat.defines,['AL_'+kind]:1};
  mat.customProgramCacheKey=()=> 'surface-v2:'+kind;
  mat.onBeforeCompile=sh=>{
    sh.uniforms.alWear={value:field};
    sh.fragmentShader='uniform sampler2D alWear;\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 swP=cameraPosition-vViewPosition*mat3(viewMatrix);
        float swWet=0.,swBreak=0.;
        #if defined(AL_FLOOR) || defined(AL_CEILING)
          vec2 swU=swP.xz;
        #else
          vec2 swU=vec2(swP.x+swP.z,swP.y);
        #endif
        vec4 swMask=texture2D(alWear,swU*.1783);
        vec4 swChip=texture2D(alWear,swU.yx*.747+vec2(.28,.81));
        float swPatina=swMask.r*.58+swChip.r*.31+swChip.g*.11;
        #ifdef AL_FLOOR
          float swPool=length((swP.xz-vec2(.1,1.58))*vec2(.30,.38));
          float swHumidity=swPatina+.205*(1.-smoothstep(.35,1.6,swPool));
          float swGrout=1.-smoothstep(.012,.051,min(abs(fract(vMapUv.x*4.+.5)-.5),abs(fract(vMapUv.y*4.+.5)-.5)));
          swWet=smoothstep(.642,.714,swHumidity)*(1.-.83*swGrout);
          swBreak=swMask.a*.85+swChip.a*.22;
          diffuseColor.rgb*=mix(vec3(1.04,1.03,1.),vec3(.47,.50,.53),smoothstep(.51,.74,swHumidity));
          diffuseColor.rgb*=1.-swBreak*.75;
        #elif defined(AL_WALL) || defined(AL_TILE)
          vec4 swDrip=texture2D(alWear,swU*vec2(.63,.049));
          float swTide=1.-smoothstep(.14,.75,swP.y+(.49-swMask.r)*.72);
          float swLeak=smoothstep(.53,.76,swDrip.r*.72+swDrip.g*.28+swPatina*.15);
          float swFlake=smoothstep(.56,.69,swPatina+swChip.g*.08);
          float swStain=clamp(swTide*.64+swLeak*.6+swFlake*.23,0.,1.);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.34,.36,.28),swStain);
          swWet=swStain*.54;
          #ifdef AL_WALL
            float swPaint=smoothstep(.32,.58,swPatina+swChip.g*.11);
            diffuseColor.rgb*=mix(vec3(.52,.43,.31),vec3(1.15,1.17,1.14),swPaint);
            diffuseColor.rgb*=1.-swMask.a*.78;
          #endif
        #elif defined(AL_IRON)
          swBreak=smoothstep(.43,.62,swPatina);
          diffuseColor.rgb*=mix(vec3(.51,.59,.63),vec3(1.53,1.05,.87),swBreak);
        #else
          diffuseColor.rgb*=mix(.64,1.24,swPatina)*(1.-.67*swMask.a);
        #endif
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(clamp(roughnessFactor+.11*(swChip.g-.5),.15,1.),.114+.09*swChip.r,swWet);
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        #ifdef AL_IRON
          metalnessFactor*=1.-.82*swBreak;
          roughnessFactor=mix(roughnessFactor,.89,swBreak*.72);
        #endif
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        #ifdef AL_FLOOR
          normal=normalize(mix(normal,nonPerturbedNormal,swWet*.78));
        #endif
      `);
  };
}
