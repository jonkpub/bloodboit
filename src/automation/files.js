import {request} from '../blood.js'
import {CommandError} from './errors.js'
import {projectStore} from '../app/project-catalog.js'
import {isRigged} from '../rig/modes.js'

function decide(operation,data){
  const result=request('autofiles.'+operation,data)
  if(result?.ok===false)throw new CommandError(result.error)
  return result
}

export async function run(ctx,name,args,{signal,progress,guard}){
  signal.throwIfAborted()
  decide('file_store',{connected:!!projectStore&&projectStore.connected!==false})
  const folderId=projectStore.id
  const current=()=>ctx.origin.folderId===folderId?ctx.origin.file??null:null
  switch(name){
    case 'humanoit_import_beard_fit':{
      const {importBeard}=await import('./import-beard.js')
      const {groomRevision,forgetBrushView}=await import('./face-groom.js')
      guard()
      decide('file_face',{epic:ctx.s.engine==='epic',body:!!ctx.body?.head,model:!!ctx.model?.head})
      const result=await importBeard(ctx,args,guard,groomRevision)
      if(result.applied)forgetBrushView(ctx)
      return result
    }
    case 'humanoit_list_projects':{
      const rows=await projectStore.list()
      return decide('project_page',{rows:rows.map(row=>row.file),offset:args.offset??0,current:current()})
    }
    case 'humanoit_open_project':{
      progress('Opening project…')
      const opened=await ctx.files.open({file:args.name,folderId},signal)
      return {file:decide('file_open',{name:args.name,opened:!!opened,current:current()})}
    }
    case 'humanoit_save_project':{
      const plan=decide('save_plan',{...args,current:current(),versioned:!!ctx.origin.version})
      progress(plan.action==='autosave'?'Checking project recovery…':'Saving project…')
      let status
      try{
        if(plan.action==='autosave')status=await ctx.files.queueSave(signal)
        else if(plan.action==='checkpoint')await ctx.files.checkpoint(plan.name,signal)
        else await ctx.files.saveProject(plan.name??undefined,signal)
      }catch(error){
        return decide('save_finish',{...plan,failed:true,conflict:error.status===409})
      }
      return decide('save_finish',{...plan,current:current(),status})
    }
    case 'humanoit_export':return exportGlb(ctx,args,folderId,signal,progress)
    default:throw new CommandError('Unknown file operation.')
  }
}

async function exportGlb(ctx,{preset,name,textureSize=ctx.resolution,textures,boneNames,hair,cards},folderId,signal,progress){
  const capabilities={preset,epic:ctx.s.engine==='epic',rigged:preset==='animation'&&isRigged(ctx.s)}
  const format=decide('export_check',capabilities)
  const {pendingExportTerms}=await import('../app/download.js')
  signal.throwIfAborted()
  const terms=pendingExportTerms(ctx,format)
  if(terms.length){
    // Show the first notice without waiting so MCP can immediately report the blocker.
    terms[0]()
    decide('export_check',{...capabilities,terms:terms.map(term=>term.title)})
  }
  const result=await ctx.task('Preparing GLB export…',async()=>{
    const {exportAsset}=await import('../app/export.js')
    signal.throwIfAborted()
    const resolution=ctx.resolution
    try{
      ctx.resolution=textureSize
      progress('Preparing GLB…')
      return await exportAsset(ctx,format,async(data,suggested)=>{
        const file=decide('export_name',{name,suggested})
        const bytes=data instanceof Uint8Array?data:new Uint8Array(data)
        signal.throwIfAborted()
        progress('Writing GLB to Projects…')
        const saved=await projectStore.saveGlb(file,bytes,folderId,signal)
        const receipt=decide('export_finish',{
          file,bytes:bytes.byteLength,preset,textures,textureSize,hair,cards,
          saved:saved.file,versioned:!!saved.version,
        })
        ctx.notify('Exported '+file+' to Projects.')
        return receipt
      },{names:boneNames,textures:textures!=='none',hair,cards})
    }catch(error){
      if(error instanceof CommandError)return error
      if(error.status===409||error.status===413)
        return new CommandError(request('autofiles.export_error',{kind:'status',status:error.status}).error)
      throw error
    }finally{ctx.resolution=resolution}
  })
  if(result instanceof CommandError)throw result
  if(!result)return decide('export_error',{kind:result===false?'cancelled':'missing'})
  return result
}
