import {createExportConsent,epicExportNotice} from '../epic/export-terms.js'
import {characterNotice} from '../character/export-source.js'
import {exportGroom,hairExportConsent,includeHairNotice} from '../hair-studio/export-terms.js'

export const confirmExport=createExportConsent()

export function pendingExportTerms(ctx,kind){
  const terms=[]
  const notice=characterNotice(ctx.runtime?.root,ctx.s,kind)
  if(notice&&!confirmExport.accepted())terms.push(Object.assign(()=>confirmExport(notice),{title:confirmExport.title}))
  const studio=ctx.stage?.figure?.studio
  const hair=hairExportConsent(exportGroom(ctx.s.look,studio,kind),studio?.asset,studio?.assetId)
  if(hair&&!hair.accepted())terms.push(hair)
  return terms
}

export async function download(data,name,type='application/octet-stream',{kind,covered=/\.(?:glb|gltf|obj|zip|face|body|mhb|mha|uhmotion)$/i.test(name)||type==='application/zip'}={}){
  if(/\.dna$/i.test(name))return false
  if(covered&&!await confirmExport(kind))return false
  const blob=data instanceof Blob?data:new Blob([data],{type})
  const a=document.createElement('a')
  a.download=name
  a.href=URL.createObjectURL(blob)
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  return true
}

// Export callers have already checked the character and hair permissions.
// Keep both notices with the original binary and the generated film.
export async function saveFilm(save,glb,title,{notice,groom,studio,recording}){
  const {shotBundle,shotName}=await import('../bloodshot.js')
  const id=shotName(title)
  const files={}
  includeHairNotice(files,groom,studio?.asset,studio?.assetId)
  const terms=[notice?epicExportNotice.join('\n').trim():'',
    files['TERMS.txt']?new TextDecoder().decode(files['TERMS.txt']):''].filter(Boolean).join('\n\n')
  const archive=shotBundle(glb,id,terms?new TextEncoder().encode(terms):undefined,recording)
  return save(archive,id+'.zip','application/zip',{covered:!!notice,kind:notice})
}
