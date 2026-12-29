import test from 'node:test'
import assert from 'node:assert/strict'
import {request} from '../../src/blood.js'
import {companionAccess} from '../../src/platform/web/companion-access.js'
import {requiresUpdate} from '../../src/platform/web/companion-compatibility.js'
import {newGrant,validGrant} from '../../src/platform/web/companion-grant.js'
import {companionProjects,companionFolder,projectsRoute} from '../../src/platform/web/companion-projects.js'

const route=(key,url)=>request('webcompanion.companion.route',{key,url})
const probe=(key,grant)=>request('webcompanion.companion.probe',{key,has_grant:grant})

test('Companion preserves legacy revisions and checks individual service requirements',()=>{
  for(const key of ['packages','wizard','mcp','motion']){
    assert.equal(requiresUpdate(key,undefined),false)
    assert.equal(requiresUpdate(key,{}),false)
    assert.equal(requiresUpdate(key,{api:2,security:0}),key==='packages')
    for(const api of [null,0,-1,'1',1.5,2**53,Infinity,NaN,false])
      assert.equal(requiresUpdate(key,{api}),true)
  }
  assert.equal(requiresUpdate('packages',{api:1,security:null}),true)
  assert.equal(requiresUpdate('packages',{api:1,security:1}),false)
})

test('access is local without a browser location and only an explicit prompt requests a probe',async()=>{
  let sent=0
  const access=companionAccess(()=>{sent++})
  await access.ready
  assert.equal(access.needed,false)
  assert.equal(access.unknown,false)
  await access.request(new AbortController().signal)
  assert.equal(sent,0)
  for(const hostname of ['localhost','preview.LOCALHOST','[::1]','127.0.0.1'])
    assert.equal(request('webcompanion.access.local_hostname',{hostname}).local,true)
  for(const hostname of ['localhost.example','127.1','host.example','[::2]'])
    assert.equal(request('webcompanion.access.local_hostname',{hostname}).local,false)
  for(const next of ['granted','prompt','denied']){
    const args={local:false,has_status:false,checking:false,next}
    const first=request('webcompanion.access.apply_status',args)
    assert.equal(first.changed,true)
    assert.equal(first.needed,next!=='granted')
    assert.equal(first.denied,next==='denied')
    const same=request('webcompanion.access.apply_status',{...args,state:first.state,has_status:true})
    assert.equal(same.changed,false)
    const plan=request('webcompanion.access.request_plan',same)
    assert.equal(plan.probe,next==='prompt')
    assert.equal(plan.timeout_ms,next==='prompt'?60000:null)
  }
})

test('route selection keeps package capabilities separate and scopes mesh queries to Projects',()=>{
  assert.deepEqual(route('garment','./api/clothing/nedo/metal'),{path:'/api/clothing/nedo/garment',allowed:true})
  assert.equal(route('cloth','./api/clothing/nedo/metal').allowed,false)
  assert.equal(route('projects',projectsRoute+'?file=A%20B.glb&mesh=1').allowed,true)
  assert.equal(route('projects',projectsRoute+'/hairstyles?file=cut.hair').allowed,true)
  assert.equal(route('projects',projectsRoute+'/unknown').allowed,false)
  assert.equal(route('voice','/api/voice/bake?extra=1').allowed,false)
  assert.equal(route('voice','/api/voice/bake').allowed,true)
  assert.deepEqual(probe('motion',true),{feature:'connection',timeout_ms:2500})
  assert.equal(probe('wizard',true).timeout_ms,45000)
  assert.equal(probe('wizard',false).timeout_ms,2500)
})

test('grant lifetime remains bounded without sending stored credentials to the engine',()=>{
  const start=Date.now(),temporary=newGrant('synthetic',false),duration=12*60*60*1000
  assert.ok(temporary.expires>=start+duration&&temporary.expires<=Date.now()+duration)
  assert.ok(validGrant(temporary))
  assert.ok(validGrant(newGrant('synthetic',true)))
  for(const grant of [null,{}, {expires:NaN},{expires:start-1},{expires:'9999999999999'}])
    assert.equal(validGrant(grant),false)
  assert.equal(request('webcompanion.grant.timing',{now_ms:start,expires:start+duration+1}).restorable,false)
})

test('Companion sends the original project body with escaped filenames, versions and abort signals',async()=>{
  const calls=[],version='v7',signal=new AbortController().signal
  const body=Uint8Array.of(1,2,3),file='Study + 影.humanoit'
  const files=companionProjects('local',async(path,options)=>{
    calls.push({path,...options})
    if(options.method==='POST')return Response.json({version})
    if(path.endsWith('hairstyles'))return Response.json({hairstyles:[{file:'Cut.hair',version}]})
    if(path.includes('thumbnail=1'))return new Response(Uint8Array.of(255,216,255,217))
    return new Response(body,{headers:{'X-Project-Version':version,'X-Project-Updated':'21'}})
  })
  assert.equal(files.folder,companionFolder+'/')
  assert.deepEqual(await files.save(file,body,version,signal),{version})
  assert.equal(calls[0].path,projectsRoute+'?file='+encodeURIComponent(file))
  assert.equal(calls[0].method,'POST')
  assert.equal(calls[0].headers['X-Project-Version'],version)
  assert.equal(calls[0].body,body)
  assert.equal(calls[0].signal,signal)
  assert.deepEqual(await files.read(file),{bytes:body,version,updated:21})
  assert.equal(calls[1].method,'GET')
  const [row]=await files.listHairstyles()
  assert.equal(row.folderId,'local')
  assert.deepEqual(await files.readHairstyle(row,true),Uint8Array.of(255,216,255,217))
  assert.equal(calls.at(-1).headers['X-Project-Version'],version)
  assert.equal(calls.at(-1).path,projectsRoute+'/hairstyles?file=Cut.hair&thumbnail=1')
  await assert.rejects(files.readHairstyle({file:'../invalid.hair',version}),/Choose a hairstyle/)
  await assert.rejects(files.save(file,{byteLength:256000001},version,signal),{status:413})
  assert.equal(calls.length,4)
})

test('Companion preserves missing version, conflict and invalid response diagnostics',async()=>{
  const make=response=>companionProjects('local',async()=>response)
  await assert.rejects(make(new Response('')).read('A.humanoit'),/did not return a project version/)
  await assert.rejects(make(Response.json({error:'reopen'},{status:409})).list(),{message:'reopen',status:409})
  await assert.rejects(make(new Response('not JSON',{status:500})).list(),{
    message:'Companion could not access its Projects folder.',status:500,
  })
})
