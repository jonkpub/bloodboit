import {request} from '../../blood.js'

// The browser prompts only in response to a click. A failed network probe
// says nothing about the user's decision in the permissions UI.
export function companionAccess(probe){
  const events=new EventTarget()
  const {local}=request('webcompanion.access.location',{
    has_location:typeof location!=='undefined',hostname:globalThis.location?.hostname??'',
  })
  let status,checking
  let state={local,has_status:false,unknown:!local,needed:false,denied:false}
  const apply=(operation,extra)=>request('webcompanion.access.'+operation,{
    local,has_status:state.has_status,state:state.state,checking:!!checking,...extra,
  })
  function update(){
    state=apply('apply_status',{next:status.state})
    if(state.changed)events.dispatchEvent(new Event('change'))
  }
  async function query(){
    if(local||!navigator.permissions?.query)return
    try{
      const next=await navigator.permissions.query({name:'loopback-network'})
      status?.removeEventListener?.('change',update)
      status=next
      status.addEventListener?.('change',update)
    }catch{return} // Unsupported browsers still use ordinary Companion detection.
    update()
  }
  function refresh(){
    return checking??=query().finally(()=>{checking=null})
  }
  const ready=refresh()
  if(!local&&typeof window!=='undefined'){
    window.addEventListener('focus',()=>{if(status)refresh()})
    document.addEventListener('visibilitychange',()=>{if(status&&!document.hidden)refresh()})
  }
  return {
    ready,
    get needed(){return state.needed},
    get denied(){return state.denied},
    get unknown(){return state.unknown},
    watch(fn,signal){events.addEventListener('change',fn,{signal})},
    async request(signal){
      const plan=apply('request_plan')
      if(plan.probe){
        try{await probe(AbortSignal.any([signal,AbortSignal.timeout(plan.timeout_ms)]))}catch{}
      }
      if(plan.refresh_after)await refresh()
    }
  }
}
