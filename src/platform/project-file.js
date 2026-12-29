import {engine,withText,withBytes} from '../blood.js'
import {unpackProject} from './project-archive.js'

const limit=256e6
const extensions=/\.(humanoit|ultrahuman|forma)$/i
const problem=(status,message)=>Object.assign(Error(message),{status})
const conflict=()=>problem(409,'The project changed on disk. Reopen it or save a copy with a different name.')
function filename(file,asset){
  return typeof file==='string'&&file.length<=255&&
    !!withText(file,(start,n)=>engine.humanoit_filename(start,n,Number(asset)))
}
const valid=file=>filename(file,false)
export const validAsset=file=>filename(file,true)
export function validateGlb(file,bytes){
  if(!validAsset(file)||!file.endsWith('.glb')||!(bytes instanceof Uint8Array)||bytes.byteLength<20)
    throw problem(400,'Choose a valid GLB export.')
  if(bytes.byteLength>limit)throw problem(413,'GLB exceeds the 256 MB limit. Reduce texture size.')
  if(!withBytes(bytes.subarray(0,20),(start,n)=>engine.humanoit_glb(start,n,bytes.byteLength)))
    throw problem(400,'Incomplete GLB export.')
}

function thumbnail(bytes){
  const jpg=bytes['thumbnail.jpg']
  if(jpg&&(jpg.length>512000||!withBytes(jpg,engine.humanoit_thumbnail)))
    throw problem(400,'Invalid project thumbnail.')
  return jpg
}

// A failed or incomplete transfer must never replace a working project.
// Match the archive budgets and attachment checks in src/app/storage.js.
async function validate(bytes,digest){
  try{
    const files=unpackProject(bytes,{store:true})
    const doc=JSON.parse(new TextDecoder().decode(files['project.json']))
    if(!doc.preset&&!doc.targets)throw Error()
    for(const [file,key] of [['faces.json','faceLibraryHash'],['lips.json','lipLibraryHash'],['wardrobe.json','wardrobeHash']]){
      if((files[file]||doc[key]!==undefined)&&await digest(files[file])!==doc[key])throw Error()
    }
    for(const {id} of Object.values(doc.attachments||{})){
      if(!/^[0-9a-f]{64}$/.test(id)||await digest(files['assets/'+id])!==id)throw Error()
    }
    return !!thumbnail(files)
  }catch{throw problem(400,'The project bundle is incomplete or invalid. Nothing was saved.')}
}

export {valid,validate,thumbnail,limit,extensions,problem,conflict}
