import {request} from '../blood.js'
import {eyeMotion} from '../portrait/eye-motion.js'
import {div,span,choose,tool,pressed} from './ui.js'
import './gaze.css'

// The viewport owns the clock and pointer listeners. The transition result
// also determines when to restore the authored pose during a still export.
export function eyePlayback(canvas,draw){
  let step,raf=0,host
  let state=request('digitpanel.eye.init',{hidden:document.hidden})
  const next=(op,args)=>request('digitpanel.eye.'+op,{state,...args})
  const quick=tool('Eye','Animate eyes',()=>set(state.mode==='off'?state.last_mode:'off'),'puck eye-toggle')
  const choices=request('digitpanel.eye.modes').map(({id,label})=>[id,label])
  const modes=choose('Eye motion',choices,state.mode,set,'eye-modes')
  const control=div('eye-playback',span('','Eye motion'),modes)
  control.title='Preview glances and blinks around your gaze. Saved poses stay unchanged.'
  function sync(){
    pressed(quick,state.mode!=='off')
    for(const b of modes.children)pressed(b,b.dataset.id===state.mode)
  }
  function move(e){
    const {left,top,width,height}=host.getBoundingClientRect()
    state=next('move',{pointer:{x:e.clientX,y:e.clientY,left,top,width,height,buttons:!!e.buttons,primary:!!e.isPrimary}})
  }
  function leave(){state=next('leave')}
  function tick(now){
    raf=0
    const plan=next('tick',{now,state:{...state,hidden:document.hidden}})
    state=plan.state
    if(plan.run_step)draw(step(plan.dt,plan.point))
    if(plan.schedule_next)raf=requestAnimationFrame(tick)
  }
  function apply(plan){
    state=plan.state
    if(plan.create_step)step=eyeMotion(plan.seed)
    if(plan.sync_controls)sync()
    const reset=plan.reset
    if(!reset)return
    if(reset.cancel_frame){cancelAnimationFrame(raf);raf=0}
    if(reset.detach_pointer){
      host?.removeEventListener('pointermove',move)
      host?.removeEventListener('pointerleave',leave)
      host=null
    }
    if(reset.attach_pointer){
      host=canvas()
      host.addEventListener('pointermove',move)
      host.addEventListener('pointerleave',leave)
    }
    if(reset.schedule_frame)raf=requestAnimationFrame(tick)
    if(reset.draw_null)draw(null)
  }
  function set(value){
    const start=state.mode==='off'&&value!==state.mode&&choices.some(([id])=>id===value)
    apply(next('set',{value:typeof value==='string'?value:'',random:start?Math.random():0}))
  }
  async function still(fn){
    const plan=next('still_begin')
    if(plan.run_direct)return fn()
    apply(plan)
    try{return await fn()}finally{apply(next('still_end'))}
  }
  document.addEventListener('visibilitychange',()=>apply(next('visibility',{hidden:document.hidden})))
  sync()
  return {control,quick,set,still,get mode(){return state.mode}}
}
