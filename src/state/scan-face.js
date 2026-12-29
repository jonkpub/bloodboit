import {migrateFaceParts} from '../head/eye-migration.js'
import {faceSettings} from '../head/catalog.js'
import {engine,withBytes,withText,receive} from '../blood.js'
import {response,decoder} from './transfer.js'

// The HFIT writer validates the five part lengths and checks coordinates
// before quantization. This temporary array is independent of the rig.
const parts={joints:870,head:24049,teeth:4246,eyeLeft:770,eyeRight:770}
const size=3*Object.values(parts).reduce((a,b)=>a+b)
export function writeScanFace(snapshot,generated=false,eyes=false){
  const values=new Float64Array(size+5)
  if(!eyes||generated){
    let start=5,index=0
    for(const [key,count] of Object.entries(parts)){
      const data=snapshot[key]
      values[index++]=data?.length??0
      if(data?.length!==count*3)break
      if(ArrayBuffer.isView(data))values.set(data,start)
      else for(let i=0;i<data.length;i++)values[start+i]=typeof data[i]==='number'?data[i]:NaN
      start+=count*3
    }
  }
  return withBytes(new Uint8Array(values.buffer),(ptr,len)=>receive(16+size*4,
    (out,n)=>engine.humanoit_state_write_scan_face(ptr,len/8,(generated?1:0)|(eyes?2:0),out,n),
    result=>response(result).slice(),()=>Error('Invalid fitted face attachment')))
}

export async function importScanFace(b,input,metadata={}){
  const bytes=new Uint8Array(input)
  const flags=(b.head.migrateDental?1:0)|(b.head.migrateEye?2:0)
  const expected=metadata.id?(typeof metadata.id==='string'?metadata.id:'\0'):''
  const name=withBytes(bytes,(ptr,len)=>withText(expected,(id,count)=>receive(128,
    (out,n)=>engine.humanoit_state_import_scan_face(ptr,len,flags,id,count,out,n),
    result=>decoder.decode(response(result)),()=>Error('Invalid fitted face attachment'))))
  const data=new Float32Array(bytes.buffer,bytes.byteOffset+8,size)
  const snapshot={}
  let start=0
  for(const [key,count] of Object.entries(parts)){
    snapshot[key]=data.subarray(start,start+count*3)
    start+=count*3
  }
  const fit=await migrateFaceParts(b.head,snapshot,bytes[4])
  const id=b.head.registerNeutral(name,fit)
  return {id,head:faceSettings(id),name:metadata.name}
}
