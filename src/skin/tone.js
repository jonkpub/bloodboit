import {Color} from 'three'
import {engine,invoke,output,request} from '../blood.js'

function optics(s){
  return {
    skin_melanin:s.skinMelanin,skin_pheo:s.skinPheo,skin_epidermis:s.skinEpidermis,
    skin_blood:s.skinBlood,skin_oxygen:s.skinOxygen,skin_warmth:s.skinWarmth,
    skin_olive:s.skinOlive,skin_saturation:s.skinSaturation
  }
}

export function toneSwatch(warmth,depth){
  if(!Number.isFinite(warmth)||!Number.isFinite(depth))throw Error('Invalid tone coordinates')
  return request('skin.swatch',{warmth,depth})
}

function checkTarget(target){
  if(typeof target!=='string'||!/^#[0-9a-f]{6}$/i.test(target))throw Error('Invalid target swatch')
}

export function estimateTone(target){
  checkTarget(target)
  return request('skin.estimate',{target})
}

export function restSwatch(base,s){
  if(typeof base!=='string'||!/^#(?:[0-9a-f]{3}){1,2}$/i.test(base))base='#'+new Color(base).getHexString()
  return request('skin.rest',{base,optics:optics(s)})
}

export function matchTone(target,s){
  checkTarget(target)
  return request('skin.match',{target,optics:optics(s)})
}

export function tonePicker(edit){
  const root=document.createElement('div')
  root.className='sk-picker'
  root.innerHTML=`<div><span>Rose</span><span>Gold</span></div>
    <div class="sk-palette">
      <canvas width="320" height="112" tabindex="0" aria-label="Base tone. Use left and right for warmth, up and down for depth."></canvas>
      <i></i>
    </div>
    <div><span class="sk-position"></span></div>
    <div class="sk-tone sk-match" title="Estimate the closest base tone with the current pigment settings, before local edits and lighting.">
      <label>Match color <input type="color" aria-label="Target complexion"></label><output></output>
    </div>`
  const canvas=root.querySelector('canvas'),marker=root.querySelector('i')
  const label=root.querySelector('.sk-position'),match=root.querySelector('input'),readout=root.querySelector('output')
  const {width,height}=canvas,g=canvas.getContext('2d'),chart=g.createImageData(width,height)
  invoke(engine.humanoit_skin_palette,width,height,output(Uint8Array,chart.data))
  g.putImageData(chart,0,0)
  let target,point,pointer,settings
  function refresh(color,s){
    settings=s
    const tone=restSwatch(color,s)
    if(readout.value!=='≈ '+tone.toUpperCase()){
      match.value=tone
      readout.value='≈ '+tone.toUpperCase()
    }
    if(target===color)return
    target=color
    point=estimateTone(color)
    const {warmth,depth,swatch}=point
    marker.style.left=100*warmth+'%'
    marker.style.top=100*depth+'%'
    marker.style.background=swatch
    label.textContent='Warmth '+Math.round(warmth*100)+'% · Depth '+Math.round(depth*100)+'%'
    if(point.error>=1)label.textContent+=' · Nearest'
  }
  match.onchange=()=>{
    const requested=match.value
    const fitted=matchTone(requested,settings)
    edit(look=>look.skin=fitted.base)
    match.value=requested
  }
  function set(x,y,phase){
    const color=toneSwatch(x,y)
    edit(look=>look.skin=color,phase)
  }
  canvas.onpointermove=e=>{
    if(e.pointerId!==pointer)return
    const r=canvas.getBoundingClientRect()
    set((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height,'drag')
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||pointer!==undefined)return
    pointer=e.pointerId
    canvas.setPointerCapture(pointer)
    canvas.onpointermove(e)
  }
  canvas.onlostpointercapture=e=>{
    if(e.pointerId!==pointer)return
    pointer=undefined
    const color=target
    edit(look=>look.skin=color,'end')
  }
  canvas.onkeydown=e=>{
    const step=e.shiftKey?.1:.025
    const d={ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[e.key]
    if(!d)return
    e.preventDefault()
    e.stopPropagation()
    set(point.warmth+d[0],point.depth+d[1],'commit')
  }
  return {root,refresh}
}
