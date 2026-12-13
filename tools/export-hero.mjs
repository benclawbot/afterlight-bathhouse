// Run from repository root with Node 22+ and @napi-rs/canvas installed (optional).
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import * as T from '../dist/vendor/three.module.js';
const output = process.argv[2] || '.hero-cache';
fs.mkdirSync(output,{recursive:true});
let canvas;
try{
  canvas=createRequire(import.meta.url)('@napi-rs/canvas');
  globalThis.document={createElement:()=>canvas.createCanvas(2,2)};
  globalThis.Path2D=canvas.Path2D;
}catch{console.warn('DOM paint unavailable: skipping paper and graffiti textures.');}
const moduleFile=async name=>{
  const src=fs.readFileSync('dist/'+name+'.js','utf8')
    .replace("'three'",JSON.stringify(pathToFileURL('dist/vendor/three.module.js').href))
    .replaceAll('import.meta.url',JSON.stringify(pathToFileURL('dist/'+name+'.js').href));
  return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
};
T.TextureLoader.prototype.load=function(url,done){const t=new T.Texture();t.userData.source=new URL(url).pathname;done?.(t);return t;};
const scene=new T.Scene(),mats=(await moduleFile('materials')).buildMaterials();
(await moduleFile('architecture')).buildArchitecture(scene,mats);
(await moduleFile('props')).buildProps(scene,mats);
scene.updateMatrixWorld(true);
const objects=[], texs=new Map();
function texture(tex){
  if(!tex)return null;
  if(tex.userData.source)return tex.userData.source;
  if(!canvas)return null;
  if(!texs.has(tex)){
    const path=output+'/paint-'+texs.size+'.png';
    let im=tex.image;
    if(ArrayBuffer.isView(im.data)){
      const c=canvas.createCanvas(im.width,im.height),cx=c.getContext('2d');
      const pixels=cx.createImageData(im.width,im.height);
      for(let y=0;y<im.height;y++)for(let x=0;x<im.width;x++){
        const i=4*(x+im.width*y),j=4*(x+im.width*(im.height-1-y));
        pixels.data.set(im.data.subarray(j,j+4),i);
      }
      cx.putImageData(pixels,0,0);im=c;
    }
    fs.writeFileSync(path,im.toBuffer('image/png'));texs.set(tex,path);
  }
  return texs.get(tex);
}
scene.traverse(obj=>{
  if(!obj.isMesh||obj.name==='Contact dirt'||obj.name==='Hall · glint')return;
  const m=obj.material,g=obj.geometry.clone().applyMatrix4(obj.matrixWorld);
  const arr=(k)=>g.attributes[k]?Array.from(g.attributes[k].array,v=>Math.round(v*1e6)/1e6):null;
  objects.push({name:obj.name,p:arr('position'),u:arr('uv'),c:arr('color'),i:g.index?Array.from(g.index.array):Array.from({length:g.attributes.position.count},(_,i)=>i),
    diffuse:texture(m.map),rough:texture(m.roughnessMap),normal:texture(m.normalMap),power:m.normalScale?.x||1,tint:m.color.toArray(),roughness:m.roughness,metallic:m.metalness,alpha:m.transparent});
});
fs.writeFileSync(output+'/scene.json',JSON.stringify(objects));
console.log(objects.map(o=>o.name+' '+o.i.length/3));
