import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {request} from '../../src/blood.js'
import {commands as fit} from '../../src/automation/fit-protocol.js'
import {variations} from '../../src/automation/controls-protocol.js'

const binary=fileURLToPath(new URL('../../output/humanoit'+(process.platform==='win32'?'.exe':''),import.meta.url))
function both(operation,data){
  const web=request(operation,data)
  const cli=execFileSync(binary,['invoke',operation],{input:JSON.stringify(data),encoding:'utf8'})
  assert.deepEqual(JSON.parse(cli),web)
  return web
}

const authorization=(name,input)=>({
  access:'control',flags:{},options:{files:true,capture:true},name,input,
})

test('native and browser authorization require a schema and the appropriate grants',()=>{
  const op='autofiles.editor_authorize'
  const mesh=authorization('humanoit_fit_mesh',{file:'scan.obj'})
  assert.deepEqual(both(op,mesh),{ok:true,grant:'files',handler:'fit'})
  assert.equal(both(op,{...mesh,options:{}}).ok,false)
  assert.equal(both(op,{...mesh,access:'inspect'}).ok,false)
  assert.equal(both(op,authorization('humanoit_groom_hair',{})).ok,false)
  assert.equal(both(op,authorization('humanoit_vary',{seed:2})).grant,'capture')
})

test('the native fit and variation schemas agree with the editor on boundary inputs',()=>{
  const file='Example scan.glb'
  const id='6f1c5a8e-2d6f-4a0c-9e4b-0d0f3a2e1b7c'
  const points=Array.from({length:103},(_,index)=>({index,position:[0,1,2]}))
  const cases={
    humanoit_fit_mesh:[
      {file},{file,axis:'negative',units:'mm',heightCm:380,turn:270,variant:'body',fitFace:false},
      {file,keypoints:points.slice(0,102)},{file,keypoints:points},{file,keypoints:[]},
      {file,keypoints:[{name:'hand-L_1',position:[-100000,300,100000]}]},
      {file,keypoints:[{name:'chin',index:0,position:[1,2,3]}]},
      {file,keypoints:[{index:54411,position:[1,2,3]}]},
      {file,keypoints:[{index:54412,position:[1,2,3]}]},
      {file:'../scan.obj'},{file:'scan.humanoit'},{file,turn:60},{file,fitFace:null},
    ],
    humanoit_apply_fit:[{fitId:id},{fitId:'unknown'},{fitId:id,other:1}],
    humanoit_vary:[{seed:0},{seed:4294967295},{seed:-1},{seed:1,strength:0},{}],
    humanoit_apply_variation:[{proposal:id},{proposal:'bad'},{}],
  }
  for(const [name,inputs] of Object.entries(cases)){
    const {inputSchema}=fit[name]??variations[name]
    for(const input of inputs){
      const actual=request('autofiles.editor_authorize',authorization(name,input))
      assert.equal(actual.ok,inputSchema.safeParse(input).success,`${name}: ${JSON.stringify(input).slice(0,110)}`)
    }
  }
})

test('mesh conversion rejects unusable faces and keeps the next request functional',()=>{
  const leg='catalog.convert_leg'
  const surface={name:'test',vertices:[[0,0,0],[1,0,0],[0,1,0]],indices:[0,1,2]}
  for(const indices of [[0,1,3],[0,1],[Number.MAX_SAFE_INTEGER,1,2]]){
    assert.match(both(leg,{surfaces:[{...surface,indices}]}).error,/index/)
  }
  const result=both(leg,{surfaces:[surface]})
  assert.equal(Buffer.from(result.base64,'base64').length,result.bytes)
  const eye=sign=>({name:'sphere',vertices:[[11*sign,0,0],[10*sign,1,0],[10*sign,-1,0],
    [10*sign,0,1],[10*sign,0,-1]],indices:[]})
  const surfaces=[eye(1),eye(-1),surface]
  const simplified=[{name:'test',indices:[0,1,4000000]}]
  assert.match(both('catalog.convert_atlas',{surfaces,simplified}).error,/indices/)
  simplified[0].indices[2]=2
  assert.equal(both('catalog.convert_atlas',{surfaces,simplified}).data.test[0],3)
})
