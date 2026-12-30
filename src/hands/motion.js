// Drive the actual exported clip. No browser-side pose interpolation.
// Rebuilding after an edit always returns to the editable hand.
export function motionBar({rebuild,seek}){
  const find=id=>document.getElementById(id)
  const play=find('play'),stop=find('return-pose'),target=find('destination')
  const slider=find('frame'),label=find('time')
  const hz=60
  let active=false,ready=false,playing=false,raf=0,start=0

  function display(frame){
    slider.value=String(frame)
    label.textContent=(frame/hz).toFixed(2)+' s'
    slider.setAttribute('aria-valuetext',`Frame ${frame}, ${label.textContent}`)
    if(ready)seek(frame/hz)
  }
  function pause(){
    cancelAnimationFrame(raf)
    playing=false
    play.title='Play gesture'
    play.setAttribute('aria-label',play.title)
    play.firstElementChild.hidden=false
    play.lastElementChild.hidden=true
  }
  function tick(now){
    if(!playing)return
    const frame=Math.max(0,Math.floor((now-start)*hz/1000))
    if(frame>Number(slider.max)){
      pause()
      display(0)
      return
    }
    if(frame!==slider.valueAsNumber)display(frame)
    raf=requestAnimationFrame(tick)
  }
  function resume(){
    start=performance.now()-1000*slider.valueAsNumber/hz
    raf=requestAnimationFrame(tick)
  }
  function activate(){
    if(active)return
    active=true
    ready=false
    stop.disabled=false
    rebuild()
  }
  function reset(preset){
    pause()
    active=ready=false
    stop.disabled=true
    display(0)
    if(!preset)return
    for(const option of target.options)option.disabled=option.value===preset
    if(!target.value||target.value===preset)target.value=preset==='pinch'?'open':'pinch'
  }
  play.onclick=()=>{
    if(playing){pause();return}
    playing=true
    play.title='Pause gesture'
    play.setAttribute('aria-label',play.title)
    play.firstElementChild.hidden=true
    play.lastElementChild.hidden=false
    if(slider.value===slider.max)display(0)
    if(ready)resume()
    else activate()
  }
  slider.oninput=()=>{
    pause()
    activate()
    display(slider.valueAsNumber)
  }
  stop.onclick=()=>{reset();rebuild()}
  target.onchange=()=>{
    if(!active)return
    ready=false
    cancelAnimationFrame(raf)
    rebuild()
  }
  return {
    get active(){return active},
    get target(){return target.value},
    set target(value){
      if(value===target.value||![...target.options].some(o=>!o.disabled&&o.value===value))return
      target.value=value
      target.onchange()
    },
    loaded(){
      if(!active)return
      ready=true
      display(slider.valueAsNumber)
      if(playing)resume()
    },
    pause,reset
  }
}
