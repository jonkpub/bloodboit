import {request as decide} from '../../blood.js'
import {problem} from '../project-file.js'
import {hairstyleBytes} from '../hairstyles.js'
import {companion} from './companion.js'

export const {route:projectsRoute,folder:companionFolder}=decide('webcompanion.projects.info')

// Companion owns the path. Blood plans the request from file metadata;
// project bodies, AbortSignals and the authorization header stay in the host.
export function companionProjects(id,request=(path,options)=>companion.request('projects',path,options)){
  async function send(kind,{file,bytes,version,thumbnail,signal}={}){
    const plan=decide('webcompanion.projects.request',{
      kind,file,version,thumbnail,byte_length:bytes?.byteLength,has_signal:!!signal,
    })
    if(!plan.ok){
      if(plan.error_status)throw problem(plan.error_status,plan.error_message)
      throw Error(plan.error_message)
    }
    const headers=Object.fromEntries(plan.headers.map(({name,value})=>[name,value]))
    const response=await request(plan.path,{method:plan.method,headers,body:bytes,signal})
    if(response.ok)return response
    const body=await response.text().catch(()=>null)
    const error=decide('webcompanion.projects.response_error',{status:response.status,ok:false,body})
    throw problem(error.status,error.message)
  }
  return {
    id,folder:companionFolder+'/',
    async authorize(){},
    async list(){return (await (await send('list')).json()).projects},
    async read(file){
      const response=await send('read',{file})
      const version=response.headers.get('X-Project-Version')
      const bytes=version?new Uint8Array(await response.arrayBuffer()):null
      const reply=decide('webcompanion.projects.read_result',{
        version,updated:response.headers.get('X-Project-Updated'),byte_length:bytes?.byteLength??0,
      })
      if(!reply.ok)throw Error(reply.error_message)
      return {bytes,version:reply.version,updated:reply.updated??undefined}
    },
    async readMesh(file){return new File([await (await send('read_mesh',{file})).blob()],file)},
    async saveGlb(file,bytes,signal){return (await send('save_glb',{file,bytes,signal})).json()},
    async save(file,bytes,version,signal){return (await send('save',{file,bytes,version,signal})).json()},
    async listHairstyles(){
      const {hairstyles}=await (await send('hairstyles')).json()
      return hairstyles.map(row=>({...row,folderId:id}))
    },
    async readHairstyle({file,version},thumbnail){
      const response=await send('read_hairstyle',{file,version,thumbnail:!!thumbnail})
      return hairstyleBytes(new Uint8Array(await response.arrayBuffer()),thumbnail)
    }
  }
}
