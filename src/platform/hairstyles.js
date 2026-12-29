import {request} from '../blood.js'
import {problem} from './project-file.js'

// Personal styles belong to the user's workspace. Both adapters expose the
// same flat, read-only collection without mounting the Projects directory.
export const hairstylesFolder='Hairstyles'
const extension=/\.hair$/i
const styleInfo=file=>request('platform.hairstyle.validate',{file:file.toWellFormed()})
const limits=styleInfo('')
export const hairstylePreview=file=>file.isWellFormed()?styleInfo(file).preview:file.replace(extension,'.jpg')
export const validHairstyle=file=>typeof file==='string'&&file.length<=255&&styleInfo(file).valid
export const hairstyleLimit=preview=>preview?limits.jpg_limit:limits.hair_limit

export const hairstyleChanged=()=>problem(409,'This hairstyle changed. Reopen the hair library to load the latest copy.')

// List metadata only. Opening the library must not read hundreds of MB of
// geometry. A missing preview never hides an otherwise usable style.
export async function hairstyleRows(names,inspect,folderId){
  const rows=[]
  for await(const file of names){
    if(!validHairstyle(file))continue
    const style=await inspect(file)
    if(!style?.size||style.size>hairstyleLimit(false))continue
    const jpg=await inspect(hairstylePreview(file))
    const hasThumbnail=!!jpg?.size&&jpg.size<=hairstyleLimit(true)
    rows.push({file,name:file.replace(extension,''),...style,hasThumbnail,...(folderId?{folderId}:{})})
  }
  return rows.sort((a,b)=>b.updated-a.updated||a.file.localeCompare(b.file))
}

export function checkHairstyle(style,version){
  if(!style)throw problem(404,'Hairstyle not found.')
  if(style.size>hairstyleLimit(false))throw problem(413,'Choose a hairstyle under 130 MB.')
  if(!version||version!==style.version)throw hairstyleChanged()
}

// Full archive, recipe and wig validation belongs to the regular .hair
// importer. Reject obvious file swaps before passing bytes to any decoder.
export function hairstyleBytes(bytes,preview){
  const header=Array.from(bytes.subarray(0,4))
  const {status,message}=request('platform.hairstyle.header',{header,size:bytes.byteLength,preview:!!preview})
  if(status!==200)throw problem(status,message)
  return bytes
}
