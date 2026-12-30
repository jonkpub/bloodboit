import {createElement,ArrowLeft,Undo2,Redo2,FolderOpen,Save,Download,RotateCcw,Scan,
  Plus,Minus,Bone,Box,Search,X,Play,Pause} from 'lucide'
import {request} from '../blood.js'
import {handHistory,inputLimit,handFile} from './files.js'
import {viewer} from './viewer.js'
import {motionBar} from './motion.js'
import {sliders,poseGlyph} from './controls.js'

const $=query=>document.querySelector(query)
const all=query=>document.querySelectorAll(query)
const title=s=>s==='ok'?'OK':s.charAt(0).toUpperCase()+s.slice(1)
const icons={ArrowLeft,Undo2,Redo2,FolderOpen,Save,Download,RotateCcw,Scan,Plus,Minus,Bone,Box,Search,X,Play,Pause}
for(const el of all('[data-icon]')){
  const size=el.closest('.tools')||el.id==='reset-all'?15:17
  el.prepend(createElement(icons[el.dataset.icon],{width:size,height:size,'aria-hidden':true,'stroke-width':1.8}))
}
const doc=handHistory()
const canvas=$('#hand')
const viewport=$('.viewport')
const status=$('#status')
const dialog=$('#export-dialog')
const form=$('#export-form')
const name=$('#name')
let view,worker,version=0,dirty=false,rendering=false,exporting=false,stillUrl,sequence=0
let saved=JSON.stringify(doc.design)
const waiting=new Map()
const motion=motionBar({
  rebuild(){
    error('')
    version++
    dirty=true
    preview()
  },
  seek:t=>view?.seek(t)
})
const pending=()=>viewport.setAttribute('aria-busy',String(exporting||rendering))

function error(message,field=$('#error')){
  field.textContent=message
  field.hidden=!message
}

function stopWorker(){
  worker?.terminate()
  worker=null
  for(const {reject} of waiting.values())reject(Error('Could not load the mesh worker. Try again.'))
  waiting.clear()
}

function render(design,format,name,namespace,target){
  if(!worker)return Promise.resolve(handFile(design,format,name,namespace,target))
  const id=++sequence
  return new Promise((resolve,reject)=>{
    waiting.set(id,{resolve,reject})
    worker.postMessage({id,design,format,name,namespace,target})
  })
}

function service(){
  try{
    worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
    worker.onmessage=({data:{id,error,bytes}})=>{
      const job=waiting.get(id)
      if(!job)return
      waiting.delete(id)
      if(error)job.reject(Error(error))
      else job.resolve(bytes)
    }
    worker.onerror=event=>{
      event.preventDefault()
      stopWorker()
      refresh()
    }
  }catch{stopWorker()}
}

function fallback(){
  motion.reset()
  $('#motion').hidden=true
  view?.close()
  view=null
  canvas.hidden=true
  $('#still').hidden=false
  for(const el of all('.tools'))el.hidden=true
  $('#guide').textContent='Still preview · 3D export available'
  $('#metrics').textContent='Dorsal view · WebGL unavailable'
}

// While a mesh is building keep only the newest pending gesture. Finishing a
// drag triggers a final build, even if the previous one was still in flight.
async function preview(){
  if(rendering)return
  rendering=true
  pending()
  try{
    while(dirty){
      dirty=false
      const id=version,d=doc.design
      const clip=motion.active
      status.textContent=clip?'Building gesture…':view?'Building mesh…':'Rendering still…'
      const bytes=await render(d,clip?'gesture':view?'glb':'png',undefined,undefined,motion.target)
      if(id!==version||dirty)continue
      if(view){
        const {triangles,bounds}=await view.show(bytes)
        if(id!==version)continue
        if(clip)motion.loaded()
        $('#metrics').textContent=`${bounds.join(' × ')} mm  ·  ${triangles.toLocaleString()} triangles`
      }else{
        if(stillUrl)URL.revokeObjectURL(stillUrl)
        stillUrl=URL.createObjectURL(new Blob([bytes],{type:'image/png'}))
        $('#still').src=stillUrl
      }
      $('#caption').textContent=`${title(d.side)} hand · ${title(d.preset)}`+(clip?` → ${title(motion.target)}`:'')
      status.textContent=JSON.stringify(d)===saved?'Up to date':'Unsaved changes'
      $('#loading').hidden=true
    }
  }catch(e){
    status.textContent='Preview unavailable'
    $('#loading').hidden=true
    if(!dirty){motion.reset();error(e.message)}
  }finally{
    rendering=false
    pending()
    if(dirty)preview()
  }
}

function apply(edit,gesture){
  try{
    if(doc.change(edit,gesture))refresh()
  }catch{
    inspector.update(doc.design)
    error('That value is outside the supported range.')
  }
}
const inspector=sliders({apply,finish:()=>doc.finish()})
function refresh(){
  const d=doc.design
  motion.reset(d.preset)
  error('')
  version++
  dirty=true
  inspector.update(d)
  $('#undo').disabled=!doc.canUndo
  $('#redo').disabled=!doc.canRedo
  $('#reset-all').disabled=!Object.keys(d.controls).length
  for(const el of all('[data-preset]'))el.setAttribute('aria-pressed',String(el.dataset.preset===d.preset))
  for(const el of all('[data-side]'))el.setAttribute('aria-pressed',String(el.dataset.side===d.side))
  $('#poses').classList.toggle('left',d.side==='left')
  $('#nails').checked=d.nails
  $('#nail-options').hidden=!d.nails
  for(const key of ['skin','polish']){
    $('#'+key).value=d[key]
    $('#'+key+'Hex').textContent=d[key].toUpperCase()
  }
  preview()
}

for(const preset of request('hands.presets')){
  $('#destination').append(new Option(title(preset),preset,false,preset==='pinch'))
  $('#target').append(new Option(title(preset),preset,false,preset==='pinch'))
  const button=document.createElement('button')
  button.type='button'
  button.dataset.preset=preset
  const {joints}=request('hands.inspect',{...doc.design,preset})
  button.append(poseGlyph(joints),title(preset))
  button.onclick=()=>apply({field:'preset',text:preset})
  $('#poses').append(button)
}
for(const el of all('[data-side]'))el.onclick=()=>apply({field:'side',text:el.dataset.side})
for(const key of ['skin','polish']){
  const input=$('#'+key)
  input.oninput=()=>apply({field:key,text:input.value},key)
  input.onchange=()=>doc.finish()
}
$('#nails').onchange=event=>apply({field:'nails',enabled:event.target.checked})
$('#reset-all').onclick=()=>apply({field:'reset_controls'})
$('#undo').onclick=()=>{if(doc.undo())refresh()}
$('#redo').onclick=()=>{if(doc.redo())refresh()}

for(const b of all('[data-view]'))b.onclick=()=>view?.orient(b.dataset.view,doc.design.side)
$('#plus').onclick=()=>view?.zoom(1.25)
$('#minus').onclick=()=>view?.zoom(.8)
for(const [key,mode] of [['landmarks','joints'],['wire','wire']]){
  const button=$('#'+key)
  button.onclick=()=>{
    const active=button.getAttribute('aria-pressed')!=='true'
    button.setAttribute('aria-pressed',String(active))
    view?.[mode](active)
  }
}

async function open(file){
  if(!file)return
  try{
    if(file.size>inputLimit)throw Error('Choose a hand file up to 32 MiB.')
    const target=doc.open(new Uint8Array(await file.arrayBuffer()))
    const base=file.name.replace(/(\.hand)?\.json$|\.glb$/i,'')
    name.value=/^[a-z][a-z0-9_]{0,47}$/.test(base)?base:'hand_study'
    saved=JSON.stringify(doc.design)
    view?.orient('reset')
    refresh()
    if(target)motion.target=target
  }catch(e){error(e.message)}
}
$('#open').onclick=()=>$('#file').click()
$('#file').onchange=event=>{
  open(event.target.files[0])
  event.target.value=''
}
window.addEventListener('dragover',event=>{
  if(!event.dataTransfer.types.includes('Files'))return
  event.preventDefault()
  if(!dialog.open)$('.drop').hidden=false
})
window.addEventListener('dragleave',event=>{if(!event.relatedTarget)$('.drop').hidden=true})
window.addEventListener('drop',event=>{
  event.preventDefault()
  $('.drop').hidden=true
  if(!dialog.open)open(event.dataTransfer.files[0])
})

const formats={
  recipe:['hand.json','application/json'],blood:['blood','text/plain'],bundle:['zip','application/zip'],
  glb:['glb','model/gltf-binary'],gesture:['glb','model/gltf-binary'],png:['png','image/png'],motion:['zip','application/zip']
}
async function save(format){
  if(exporting)return
  const design=doc.design
  const id=name.validity.valid?name.value:'hand_study'
  const ns=$('#namespace').value
  const button=dialog.open?$('#download'):$('#save')
  const message=dialog.open?$('#export-error'):$('#error')
  const label=button.lastChild
  const previous=label.textContent
  try{
    error('',message)
    exporting=true
    pending()
    button.disabled=true
    label.textContent='Preparing…'
    if(['blood','bundle','motion'].includes(format)){
      try{request('hands.blood',{design,name:id,package_name:format==='blood'?ns:'studio'})}
      catch{throw Error('Use lowercase identifiers. Avoid reserved words and device names.')}
    }
    const bytes=await render(design,format,id,ns,$('#target').value)
    const [ext,type]=formats[format]
    const link=document.createElement('a')
    link.download=`${id}.${ext}`
    link.href=URL.createObjectURL(new Blob([bytes],{type}))
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    if(['recipe','glb','bundle','motion','gesture'].includes(format))saved=JSON.stringify(design)
    if(design===doc.design)status.textContent=`Prepared ${link.download}`
    if(dialog.open)dialog.close()
  }catch(e){error(e.message,message)}
  finally{
    exporting=false
    button.disabled=false
    label.textContent=previous
    pending()
  }
}
$('#save').onclick=()=>save('recipe')
$('#export').onclick=()=>{
  if(exporting)return
  error('',$('#export-error'))
  motion.pause()
  const target=$('#target')
  for(const option of target.options)option.disabled=option.value===doc.design.preset
  target.value=motion.target
  if(motion.active){
    form.elements.format.value='motion'
    form.onchange()
  }
  dialog.showModal()
  name.select()
}
$('#close').onclick=()=>dialog.close()
form.onchange=()=>{
  const showingTarget=['motion','gesture'].includes(form.elements.format.value)
  $('#target-row').hidden=!showingTarget
  $('#target').disabled=!showingTarget
  if(showingTarget)motion.target=$('#target').value
  const native=form.elements.format.value==='blood'
  $('#namespace-row').hidden=!native
  $('#namespace').disabled=!native
  error('',$('#export-error'))
}
form.onsubmit=event=>{
  event.preventDefault()
  save(form.elements.format.value)
}

window.addEventListener('keydown',event=>{
  if(dialog.open||!(event.ctrlKey||event.metaKey)||event.altKey)return
  const key=event.key.toLowerCase()
  if(key==='s'||key==='o'){
    event.preventDefault()
    $(key==='s'?'#save':'#open').click()
  }
  if(event.target.matches('input[type=number],input[type=search],input[type=text]'))return
  if(key==='z'||key==='y'){
    event.preventDefault()
    $(key==='y'||event.shiftKey?'#redo':'#undo').click()
  }
})
window.addEventListener('beforeunload',event=>{
  if(JSON.stringify(doc.design)===saved)return
  event.preventDefault()
  event.returnValue=true
})
window.addEventListener('pagehide',event=>{
  motion.pause()
  if(event.persisted)return
  stopWorker()
  view?.close()
  if(stillUrl)URL.revokeObjectURL(stillUrl)
})
canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();fallback();refresh()})
try{view=viewer(canvas)}catch{view=null}
if(!view)fallback()
service()
refresh()
