import {request} from '../blood.js'
import {savedEngine} from './studio-presets.js'
import {identityKey,rigSignature,validateRig} from '../rig/schema.js'
import {referenceSlots} from './reference-data.js'

async function verifiedRig(doc){
  if(doc.rig.signature!==await rigSignature(doc))throw Error('The saved rig does not match this character.')
  const copy=structuredClone(doc)
  const opts=copy.rig.options
  // Old full-face exports already requested an expression review reel.
  // Do not translate partial or unknown animation ranges.
  if(request('workspace.legacy_reel',{mode:copy.rig.mode,reel:opts?.reel,
    clip:opts?.clip?.id,start:opts?.clip?.start,end:opts?.clip?.end}))opts.clip=null
  validateRig(copy)
  return copy
}

// A fitted rig is a snapshot of the user's actual character. Preserve its
// sources after unlocking the rig. Never guess an identity from the label.
export async function recoverSources(project,donor){
  savedEngine(project)
  savedEngine(donor)
  const compatible=request('workspace.can_recover',{
    version:project.version??0,engine:project.engine??'',preset:project.preset??'',
    donorVersion:donor.version??0,donorEngine:donor.engine??'',rigVersion:donor.rig?.version??0,
    body:!!project.attachments?.body,face:!!project.attachments?.face,
    sameScale:project.scale===donor.scale,sameParametric:project.parametric===donor.parametric,
    sameSolved:JSON.stringify(project.solved)===JSON.stringify(donor.solved)
  })
  if(!compatible||identityKey(project)!==identityKey(donor))throw Error('Choose a rigged copy of the same character with identical shape settings.')
  const copy=await verifiedRig(donor)
  const doc=project===donor?copy:structuredClone(project)
  const {rigBody,rigFace}=donor.attachments
  const sources=request('workspace.saved_sources',{head:doc.head.preset,body:rigBody.id,face:rigFace?.id})
  doc.preset=sources.preset
  doc.attachments.body=sources.body
  if(sources.face){
    doc.head.preset=sources.head
    doc.attachments.face=sources.face
  }
  return doc
}

export async function normalizeSavedProject(doc,library,normalize){
  const native=typeof doc?.preset==='string'&&request('workspace.native_preset',doc.preset)
  const action=request('workspace.migration',{version:doc?.version,engine:doc?.engine,preset:doc?.preset,
    installed:!!(native&&library?.get(doc.preset)),rig:!!doc?.rig,rigVersion:doc?.rig?.version})
  if(action==='current')return normalize(doc,library)
  const legacyRig=action==='verify'||action==='recover'
  if(legacyRig){
    // The original signature must match before changing any signed fields.
    doc=action==='recover'?await recoverSources(doc,doc):await verifiedRig(doc)
  }else if(action==='missing'){
    throw Error('This project needs its original character. Use projects:recover with a rigged copy of the same shape.')
  }
  for(const slot of referenceSlots){
    const item=doc.attachments?.[slot],c=item?.camera
    // Older orthographic records implicitly pivoted at the local origin.
    // Frame affects only perspective projection.
    if(c?.ortho===true&&c.pivot===undefined&&c.frame===undefined)
      item.camera={...c,pivot:0,frame:Math.max(.05,item.height)}
  }
  const state=normalize(doc,library)
  if(legacyRig)state.rig.signature=await rigSignature(state)
  return state
}
