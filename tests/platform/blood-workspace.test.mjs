import test from 'node:test'
import assert from 'node:assert/strict'
import {engine,request} from '../../src/blood.js'
import {estimated,fitBounds,forgetEstimate,pinned} from '../../src/app/fit-targets.js'
import {editorFileSize} from '../../src/app/editor-file-size.js'
import {measurementRows,measurementReport} from '../../src/app/measurement-report.js'

test('Blood slider snaps exactly like range controls, including negative ties and decimal steps',()=>{
  const slider=engine.humanoit_slider
  assert.equal(slider(-.875,-1,1,.25,false),-.75)
  assert.equal(slider(.3,0,.30000000000000004,.2,false),.30000000000000004)
  assert.equal(slider(.875,0,1,.1,true),.875)
  assert.equal(engine.humanoit_fraction(1,0,2),.5)
  assert.equal(engine.humanoit_fraction(-2,0,1),0)
  let seed=0x1347
  for(const step of [.0001,.001,.01,.02,.025,.05,.1,.25,1,5]){
    for(let i=0;i<120;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const v=seed/2**32*300-140
      const expected=Math.min(100,Math.max(-100,+((step*Math.round(v/step)).toFixed(6))))
      const result=slider(v,-100,100,step,false)
      assert.equal(result||0,expected||0)
    }
  }
})

test('control metadata preserves provenance and dynamic limits',()=>{
  const state={targets:{0:170,1:20,3:0},fitTargets:{0:170,1:10}}
  assert(estimated(state,0))
  assert(!pinned(state,0))
  assert(pinned(state,1))
  assert(!pinned(state,2))
  assert(pinned(state,3))
  forgetEstimate(state,0)
  assert(pinned(state,0))
  forgetEstimate(state,1)
  assert.equal(state.fitTargets,undefined)
  const bounds={min:140,max:180,step:.1}
  assert.deepEqual(fitBounds(205,bounds),{min:140,max:205,step:.1})
  assert.deepEqual(fitBounds(130,bounds),{min:130,max:180,step:.1})
  assert.deepEqual(bounds,{min:140,max:180,step:.1})
  const shared={pack:'common',compressed:400}
  assert.deepEqual(editorFileSize([{id:'maps',sources:[shared]},{id:'head',sources:[shared]}],[{bytes:20}]),
    {total:420,needsPython:true})
})

test('posed vertex and barycentric landmarks share the same millimetre coordinates as the editor',()=>{
  const ctx={
    body:{
      controls:[{id:'height',group:'Body',label:'Height',metric:true,min:140,max:190}],
      head:{measure:()=>[{id:'lips',label:'Lip "width"',value:42}],markers:()=>[{id:'eye',label:'Eye',vertex:2}]},
      landmarks:{neck:{a:1,b:77},jaw:2},
      keypoints:[{name:'centre',anchor:[0,1,2,.25,.5,.25]}]
    },
    model:{positions:Float32Array.of(0,0,0,2,1,0,-1,0,.25),values:{height:169},creatorValues:{height:168}},
    library:{landmarks:{origin:0}},s:{engine:'momentum',targets:{height:170},globalScale:1.5},
    bounds:{height:{min:150}}
  }
  const report=measurementReport(ctx)
  assert.equal(report.space,'posed')
  assert.equal(report.unit,'mm')
  assert.equal(report.up,'Y')
  assert.deepEqual(report.measurements,measurementRows(ctx))
  assert.deepEqual(report.measurements[0],{
    id:'body.height',label:'Height',group:'Body',unit:'cm',target:170,fitted:168,value:169,
    min:150,max:190,readOnly:false
  })
  assert.deepEqual(report.landmarks.map(({id})=>id),['region.origin','body.neck.a','body.jaw','body.centre','face.eye'])
  assert.deepEqual(report.landmarks[3],{id:'body.centre',label:'centre',x:750,y:500,z:62.5})
  assert.equal(report.measurements[2].value,253.5)
  assert.equal(report.measurements[1].min,null)
  const csv=request('workspace.csv',report.measurements)
  assert.match(csv,/"Body","Height","cm","170","168","169","150","190","false"\r\n/)
  assert.match(csv,/"Face","Lip ""width""","mm","","42","42","","","true"\r\n/)
  assert.ok(csv.endsWith('"Output","Scaled height","cm","","","253.5","","","true"\r\n'))
})

test('file, browser and draft selections remain distinct across tabs',()=>{
  const file={path:'/editor.html',file:'A.humanoit',folderId:'F',id:2,browser:true}
  const draft={path:'/editor.html',engine:'epic',preset:'evan',name:'Imported',study:'unknown'}
  assert.deepEqual(request('workspace.identity',file),['/editor.html','file','F','A.humanoit'])
  assert.deepEqual(request('workspace.identity',{...file,file:undefined}),['/editor.html','browser',2])
  assert.deepEqual(request('workspace.identity',draft),['/editor.html','draft','epic','evan'])
  assert.deepEqual(request('workspace.selection',draft),{draft:true,engine:'epic',preset:'evan',fresh:false})
  assert.equal(request('workspace.selection',{...draft,fresh:true,study:'footsie'}).study,'footsie')
  assert.equal(request('workspace.visit',{...file,id:String(file.id)}),'file:F:A.humanoit')
  const base={...file,versioned:true,sameFolder:true,busy:false}
  assert.equal(request('workspace.destination',base).create,false)
  assert(request('workspace.destination',{...base,sameFolder:false}).error)
  assert(request('workspace.destination',{...base,versioned:false,checkpoint:true,name:'Copy'}).error)
  assert.equal(request('workspace.destination',{...base,name:'Copy'}).file,'Copy.humanoit')
})

test('navigation retains lab playback, isolated hand framing and feature crops',()=>{
  const launch=request('editor.launch',{entry:'editor',path:'/editor',coffee:'thanks',web:true})
  assert.deepEqual(launch,{editor:true,returned:true,thanks:true,welcome:true,target:'./editor.html'})
  assert(!request('editor.launch',{entry:'editor',path:'/',query:true}).welcome)
  assert.deepEqual(request('editor.pages',{engine:'momentum'}).Style,['Skin','Scene'])
  assert.deepEqual(request('editor.pages',{engine:'epic'}).Body,['Params','Sculpt','Blend','Measure'])
  const n={engine:'epic',tab:'Body',page:'Params',next:'Face',sub:'Features'}
  assert.equal(request('editor.tab',{...n,engine:'momentum'}).allowed,false)
  assert.equal(request('editor.tab',n).focus,'mouth')
  assert.equal(request('editor.tab',{...n,lashes:true}).focus,'eyes')
  assert.equal(request('editor.tab',{...n,next:'Hands',isolated:true}).focus,'')
  const hop=request('editor.tab',{tab:'Animation',page:'Voice',next:'Dynamics'})
  assert.equal(hop.stopVoice,true)
  assert.equal(hop.preserve,true)
  assert.equal(hop.resetTime,false)
  assert.equal(engine.humanoit_marker_range(1,0,0,0,1),0)
  assert.equal(engine.humanoit_marker_range(0,0,1,0,1),-1)
  assert.equal(engine.humanoit_marker_range(0,1,1,0,0),90)
})

test('catalog sorting returns original host objects, including equal-time browser and file rows',async()=>{
  const {ordered}=await import('../../src/app/project-library.js')
  const one={file:'A.humanoit',folderId:'one',updated:10},two={file:'A.humanoit',folderId:'two',updated:35}
  const local={id:12,updated:35}
  one.handle=one
  const rows=[one,two,local]
  const recent=ordered(rows,{'file:one:A.humanoit':37,'browser:12':16})
  assert.equal(recent[0],one)
  assert.equal(recent[1],two)
  assert.equal(recent[2],local)
  assert.equal(ordered(rows)[2],one)
  const file="my portrait / 'a' #1?猫!.humanoit"
  const {url,method,content}=request('workspace.endpoint',{file,mesh:true})
  assert.equal(url,'/api/humanoit/projects?file='+encodeURIComponent(file)+'&mesh=1')
  assert.equal(content,'application/octet-stream')
  assert.equal(method,'GET')
  assert.equal(request('workspace.project_extension','older.FORMA'),true)
  assert.equal(request('workspace.project_extension','older.FORMA.jpg'),false)
})

test('ordinary project data preserves valid fields and filters reserved object properties at every depth',()=>{
  const ordinary=data=>request('editor.ordinary',data)
  const document=JSON.parse('{"name":"🦉","__proto__":{"x":1},"list":[{"ok":"yes","prototype":1,"constructor":{}}]}')
  assert.deepEqual(ordinary(document),{source:{name:'🦉',list:[{ok:'yes'}]}})
  assert.equal(Object.getPrototypeOf(ordinary(document).source),Object.prototype)
  assert.deepEqual(ordinary({label:'🦉'.repeat(1024)}).source.label.length,2048)
  assert.equal(ordinary({label:'🦉'.repeat(1024)+'a'}).error,'Unexpected data in project')
  let nested=1
  for(let i=0;i<18;i++)nested={nested}
  assert.deepEqual(ordinary(nested),{source:nested})
  assert.equal(ordinary([nested]).error,'Project nesting is too deep')
  const large={rigFace:{bytes:100e6}}
  assert.deepEqual(ordinary({attachments:large}).source.attachments,large)
  for(const invalid of [large,{attachments:{rigFace:{bytes:100e6+1}}},{mesh:[1e7+1]}])
    assert.equal(ordinary(invalid).error,'Invalid project value')
  assert.equal(request('editor.document_limit',0),2_000_032)
  assert.equal(request('editor.document_limit',null),2_000_000)
  assert.equal(request('editor.max_document'),2_700_000)
})

test('imported and built-in preset selection follow the saved engine version',()=>{
  for(const [engine,version,preset,key,native,builtIn] of [
    ['epic',3,'petite','asian',false,true],
    ['epic',4,'ue:Model-1','ue:Model-1',true,false],
    ['epic',4,'ue:bad/path','ue:bad/path',false,false],
    ['momentum',3,'ue:Model-1','ue:Model-1',false,false],
    ['momentum',4,'','neutral',false,true],
  ])assert.deepEqual(request('editor.select_preset',{engine,version,preset}),{key,native,builtIn})
  assert.equal(request('editor.imported_look',true).hairColor,'#61372b')
  assert.equal(request('editor.imported_look',false).shorts,'#41424c')
})
