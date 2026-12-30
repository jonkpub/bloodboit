import {calfReplay} from '../dynamics/calf-solid.js'

// A cold recorded volume needs one basis per binding. Keep only that job.
// On completion the inspector paints the latest frame.
export function replayFit(refresh){
  let worker,binding
  function cancel(){
    const previous=worker
    worker=binding=null
    previous?.terminate()
  }
  function start(input,accept){
    if(worker){
      if(binding.points===input.points&&binding.section===input.section&&binding.basis===input.basis&&
        binding.layout===input.layout&&binding.padding===input.padding)return true
      cancel()
    }
    if(typeof Worker==='undefined')return false
    const {shape,finish}=calfReplay(input)
    try{
      const job=worker=new Worker(new URL('./calf-replay-worker.js',import.meta.url),{type:'module',name:'Calf skin projection'})
      binding=input
      function complete(data){
        if(worker!==job)return
        cancel()
        let fit
        try{fit=finish(data)}
        catch(error){
          // Treat an unreadable transfer the same as a message error.
          if(data===undefined)throw error
          fit=finish()
        }
        accept(fit)
        refresh()
      }
      job.onmessage=e=>complete(e.data)
      job.onerror=e=>{e.preventDefault();complete()}
      job.addEventListener('messageerror',job.onerror)
      job.postMessage(shape)
      return true
    }catch{
      cancel()
      return false
    }
  }
  return {start,cancel}
}
