import {request} from '../blood.js'
// The launcher reads browser saves before loading the character engine.
let dbPromise
function database(){
  dbPromise??=new Promise((resolve,reject)=>{
    const q=indexedDB.open('forma.library',1)
    q.onupgradeneeded=()=>{for(const key of ['projects','assets'])q.result.createObjectStore(key)}
    q.onsuccess=()=>resolve(q.result)
    q.onerror=()=>reject(q.error)
  })
  return dbPromise
}
export async function tx(table,mode,fn,extra=[]){
  const db=await database()
  return new Promise((resolve,reject)=>{
    const t=db.transaction([table,...extra],mode),q=fn(t.objectStore(table),t)
    t.oncomplete=()=>resolve(q.result)
    t.onabort=t.onerror=()=>reject(t.error||Error('Cannot access the project library'))
  })
}
// Pass only sortable metadata. Browser-owned files, thumbnails and mutable
// session objects retain their identity even when rows move.
export function projectKey({file,folderId,id,updated}){
  return {file:file||'',folderId:folderId?String(folderId):'',id:id?String(id):'',updated:Number(updated)||0}
}
export function ordered(rows,recent){
  const order=request('workspace.order',{items:rows.map(projectKey),recent})
  return order.map(i=>rows[i])
}
export async function listProjects(){return ordered(await tx('projects','readonly',t=>t.getAll()))}
