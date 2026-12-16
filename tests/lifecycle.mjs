import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import * as Three from '../dist/vendor/three.module.js';

// Exercise the real loop and event bindings with Three's scene graph, a
// counted draw sink and controlled context events, without a physical GPU.
const source=readFileSync(new URL('../dist/main.js',import.meta.url),'utf8').replace(/^import .*$/gm,'');
function setup({unsupported=false}={}){
  const els=new Map();
  const element=()=>({
    classList:{add(){},remove(){}},setAttribute(){},getContext(){return unsupported?null:{}},
    close(){this.open=false},showModal(){this.open=true},getBoundingClientRect:()=>({width:800,height:600}),
    addEventListener(k,f){this[k]=f}
  });
  const get=id=>{if(!els.has(id))els.set(id,element());return els.get(id)};
  const window=element(),document={...element(),getElementById:get};
  const stats={draw:0,updates:0,reload:0,disposed:0};
  class Renderer{
    extensions={has:()=>false};shadowMap={};
    setPixelRatio(){}setSize(){}setAnimationLoop(f){stats.tick=f}
  }
  const ready=runInNewContext(source,{
    window,document,console,location:{reload(){stats.reload++}},DOMException,
    navigator:{hardwareConcurrency:4},innerWidth:800,devicePixelRatio:1,performance,matchMedia:()=>({matches:false}),
    T:{...Three,WebGLRenderer:Renderer},sunDirection:new Three.Vector3(1,0,0),
    HDRLoader:class{async loadAsync(){return null}},
    irradiance:async()=>({apply(){},gain:{}}),buildMaterials:()=>({}),buildArchitecture(){},buildProps(){},
    createWalker:()=>({start(){},stop(){},setMuted(){},reset(){},update(){stats.updates++},dispose(){stats.disposed++}}),
    compose:()=>({uniforms:new Proxy({},{get:()=>({})}),mapShadows(){},resize(){},draw(){stats.draw++}})
  });
  return {get,stats,window,ready};
}
test('pause holds the last image; resize, settings and reset invalidate once, continue resumes',async()=>{
  const {get,window,stats,ready}=setup();await ready;
  const advance=n=>{const before=stats.draw;for(let i=0;i<n;i++)stats.tick(i*16);return stats.draw-before};
  assert.equal(advance(60),60);get('enter').onclick();assert.equal(advance(60),60);assert.equal(stats.updates,60);
  window.keydown({key:'Escape'});assert.equal(advance(120),0);
  window.resize();assert.equal(advance(30),1);
  get('lighting').onchange({target:{value:'sun',selectedOptions:[{textContent:'Sun'}]}});assert.equal(advance(30),1);
  get('reset').onclick();assert.equal(advance(30),1);get('enter').onclick();assert.equal(advance(60),60);
});
for(const stage of ['loading','walk','settings']){
  test('context interruption during '+stage+' allows reload even before restoration',async()=>{
    const {get,stats,ready}=setup();
    if(stage!=='loading'){await ready;get('enter').onclick();if(stage==='settings')get('settings').onclick()}
    let prevented=false;
    get('view').webglcontextlost({preventDefault(){prevented=true}});
    await ready;
    assert.ok(prevented);assert.ok(!stats.tick);assert.equal(stats.disposed,stage==='loading'?0:1);
    assert.equal(get('options').open,false);assert.equal(get('gate').hidden,false);
    assert.equal(get('enter').disabled,false);assert.match(get('hint').textContent,/interrupted/);
    get('view').webglcontextrestored();assert.match(get('hint').textContent,/restored/);
    get('enter').onclick();assert.equal(stats.reload,1);
  });
}
test('an unsupported browser still gets the still preview, not a reload loop',async()=>{
  const {get,ready}=setup({unsupported:true});await ready;
  assert.equal(get('enter').disabled,true);assert.match(get('enter').textContent,/WebGL 2/);
});
