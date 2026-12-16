import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'../dist');
const manifest=JSON.parse(fs.readFileSync(new URL('./assets-v1.sha256.json',import.meta.url),'utf8'));
assert.equal(Object.keys(manifest).length,23);
for(const [file,expected] of Object.entries(manifest)){
  const content=fs.readFileSync(path.join(root,file));
  assert.equal(createHash('sha256').update(content).digest('hex'),expected,file);
}
console.log('Asset bundle v1: 23 SHA-256 checks passed');
const checked=[];
function local(p){assert.ok(fs.statSync(path.join(root,p)).size>0,p);checked.push(p);}
for(const p of ['index.html','style.css','main.js','lighting.js','walk.js','props.js','architecture.js','materials.js','vendor/three.module.js','vendor/three.core.min.js','vendor/LICENSE','vendor/addons/objects/Reflector.js','vendor/addons/loaders/HDRLoader.js','env/reinforced-concrete-02.hdr','gi/bake.json'])local(p);
const bake=JSON.parse(fs.readFileSync(path.join(root,'gi/bake.json'),'utf8'));assert.equal(bake.meta.bounces,4);
for(const k of ['floor','ceiling','west','east','north','south','probes']){
 const {w,h,d=1,data}=bake[k];assert.equal(data.length,w*h*d*3,k);
 assert.ok(data.every(v=>Number.isFinite(v)&&v>=0),k);assert.ok(data.some(v=>v>.12),k);
}
assert.equal(bake.probes.w*bake.probes.h*bake.probes.d,560);
const materials=fs.readdirSync(path.join(root,'materials')).filter(x=>x.endsWith('.jpg'));assert.ok(materials.length>=12);
for(const f of materials)local('materials/'+f);
const doc=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert.ok(!doc.includes('https://')&&doc.includes('three.module.js'));
if(process.argv.includes('--hero'))local('hero.jpg');
console.log('Payload checked:',checked.length,'assets; four-bounce maps have valid dimensions and 560 volume probes');
