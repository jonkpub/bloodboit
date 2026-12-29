import {request as ask} from '../blood.js'
import {web} from '../platform/host.js'
import {validHairstyle,hairstyleBytes} from '../platform/hairstyles.js'
import {communityCharacters} from './community.js'
import {presetPreview} from '../epic/package-reader.js'
import {bodyPreset,names,presetsFor,engines} from './studio-presets.js'
import {listProjects,projectKey,ordered} from './project-library.js'

const endpoint=input=>ask('workspace.endpoint',input)
const unavailable='Open Humanoit on its local server to use the Projects folder.'

async function request({file,bytes,version,styles=false,preview=false,mesh=false}={}){
  const headers={'X-Humanoit':'projects'}
  if(bytes)headers['Content-Type']='application/octet-stream'
  if(version)headers['X-Project-Version']=version
  const {url,method,content}=endpoint({file,styles,preview,mesh,write:!!bytes})
  const res=await fetch(url,{method,cache:'no-store',mode:'same-origin',redirect:'error',headers,body:bytes})
  if(!res.ok){
    const message=(await res.json().catch(()=>null))?.error
    throw Object.assign(Error(message||unavailable),{status:res.status})
  }
  if(!res.headers.get('content-type')?.includes(content))throw Error(unavailable)
  return res
}

// One store per running editor. Hosted mode never falls back to HTTP.
export let projectStore=web?null:{
  folder:'~/Humanoit/Projects/',
  async list(){
    const {projects}=await (await request()).json()
    return projects.map(row=>({...row,thumb:row.hasThumbnail?endpoint({file:row.file,preview:true}).url:null}))
  },
  async read(file){
    const response=await request({file})
    const version=response.headers.get('X-Project-Version')
    if(!version)throw Error('The server did not return a project version.')
    const updated=Number(response.headers.get('X-Project-Updated'))||undefined
    return {bytes:new Uint8Array(await response.arrayBuffer()),version,updated}
  },
  async readMesh(file){
    const response=await request({file,mesh:true})
    return new File([await response.blob()],file)
  },
  async saveGlb(file,bytes){return (await request({file,bytes})).json()},
  async listHairstyles(){
    try{return (await (await request({styles:true})).json()).hairstyles}
    catch(e){if(e.status===404)return [];throw e}
  },
  async readHairstyle({file,version},thumbnail=false){
    if(!validHairstyle(file)||!version)throw Error('Choose a hairstyle from the Projects folder.')
    const response=await request({file,version,styles:true,preview:thumbnail})
    return hairstyleBytes(new Uint8Array(await response.arrayBuffer()),thumbnail)
  },
  async save(file,bytes,version){return (await request({file,bytes,version})).json()}
}
export function mountProjects(store){
  if(projectStore)throw Error('A workspace is already open.')
  projectStore=store
}

const recentKey='humanoit.recent'
function visits(){
  try{return JSON.parse(localStorage.getItem(recentKey))||{}}catch{return {}}
}
export function recordVisit(origin){
  try{
    const recent=ask('workspace.record_visit',{origin:projectKey(origin),recent:visits(),now:Date.now()})
    if(recent)localStorage.setItem(recentKey,JSON.stringify(recent))
  }catch{}
}

// Resolve optional thumbnail URLs only after the workspace has mounted its package reader.
export const presetThumbnail=(id,engine)=>engine==='epic'?
  bodyPreset(id)?.thumb??presetPreview('epic-'+id):'./thumbs/'+engine+'-'+id+'.jpg'
const templates=()=>Object.keys(engines).flatMap(engine=>presetsFor(engine).map(preset=>({
  engine,preset,name:names[preset],thumb:presetThumbnail(preset,engine),
  path:engines[engine]+(engine==='epic'?' · Full character':' · Body and pose')
})))
export async function catalog(source='recent'){
  if(source==='templates')return [...templates(),...(await communityCharacters()).map(({id,name,author,thumb})=>(
    {community:id,name,thumb,path:'Community · by '+author}))]
  const browser=async()=>(await listProjects()).map(({state,id,thumb,updated})=>({
    id,name:state.name,thumb,updated,path:'Saved in this browser'
  }))
  if(source==='browser'||import.meta.env?.MODE==='petite')return browser()
  const {id:folderId,folder}=projectStore
  const rows=(await projectStore.list()).map(row=>({...row,folderId,path:folder+row.file}))
  rows.push(...await browser().catch(()=>[]))
  return ordered(rows,visits())
}

// A user-selected folder is read-only. Keep File references in memory only.
// Saving an imported character uses the normal, versioned workspace writer.
export async function chooseFolder(){
  const files=[]
  if(window.showDirectoryPicker){
    const dir=await window.showDirectoryPicker({id:'humanoit-import',mode:'read'})
    for await(const handle of dir.values()){
      if(handle.kind==='file'&&ask('workspace.project_extension',handle.name))
        files.push({path:dir.name+'/'+handle.name,external:await handle.getFile()})
    }
  }else{
    const picked=await new Promise(resolve=>{
      const input=document.createElement('input')
      input.type='file';input.webkitdirectory=true
      input.onchange=()=>resolve([...input.files])
      input.oncancel=()=>resolve(null)
      input.click()
    })
    if(!picked)return null
    for(const external of picked){
      if(ask('workspace.project_extension',external.name))files.push({external,path:external.webkitRelativePath})
    }
  }
  return ordered(files.map(({external,path})=>({external,path,name:external.name.replace(/\.[^.]+$/,''),updated:external.lastModified})))
}
