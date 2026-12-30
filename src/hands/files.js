// Native and browser exports share the same Blood writers. Keep GLBs binary
// on the way out and only accept validated design data on the way back in.
import {engine,request,withBytes,withText,receive} from '../blood.js'

const decoder=new TextDecoder('utf-8',{fatal:true})
const encoder=new TextEncoder()
const copy=bytes=>bytes.slice()
export const inputLimit=32*1024*1024
const fileError=()=>Error('Open a Bloodboit hand recipe or a GLB with embedded hand settings.')
const renderError=()=>Error('Could not build the hand. Check the controls or use a larger cell size.')

export function readHand(bytes){return readHandProject(bytes).design}

export function readHandProject(bytes){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>inputLimit)throw fileError()
  return withBytes(bytes,(ptr,len)=>receive(4096,(out,cap)=>engine.humanoit_hand_open(ptr,len,out,cap),
    data=>JSON.parse(decoder.decode(data)),fileError))
}

export function animatedHand(design,target){
  if(typeof target!=='string'||target.length>16)throw Error('Choose a gesture preset.')
  return withText(JSON.stringify(design),(p,n)=>withText(target,(key,len)=>
    receive(4*1024*1024,(o,l)=>engine.humanoit_hand_animate(p,n,key,len,o,l),copy,renderError)))
}

export function handFile(design,format,name='hand_study',namespace='studio',target){
  if(format==='gesture')return animatedHand(design,target)
  if(format==='blood')return encoder.encode(request('hands.blood',{design,name,package_name:namespace}))
  return withText(JSON.stringify(design),(p,n)=>{
    switch(format){
      case 'recipe':return receive(4096,(o,l)=>engine.humanoit_hand_read(p,n,o,l),copy,fileError)
      case 'glb':return receive(4*1024*1024,(o,l)=>engine.humanoit_hand_glb(p,n,o,l),copy,renderError)
      case 'png':return receive(2*1024*1024,(o,l)=>engine.humanoit_hand_png(p,n,o,l),copy,renderError)
      case 'motion':{
        if(typeof target!=='string'||target.length>16)throw Error('Choose a gesture preset.')
        return withText(name,(key,len)=>withText(target,(to,size)=>receive(8*1024*1024,
          (o,l)=>engine.humanoit_hand_motion_bundle(p,n,key,len,to,size,o,l),copy,renderError)))
      }
      case 'bundle':return withText(name,(key,len)=>receive(4*1024*1024,
        (o,l)=>engine.humanoit_hand_bundle(p,n,key,len,o,l),copy,renderError))
      default:throw Error('Unknown hand format.')
    }
  })
}

// Treat one continuous slider drag or color selection as a single edit.
// The native library owns all control, preset and validation rules.
export function handHistory(initial=request('hands.new')){
  const past=[],future=[]
  let current=initial,group=null
  function replace(next,gesture){
    if(JSON.stringify(next)===JSON.stringify(current))return false
    if(!gesture||group!==gesture){
      past.push(current)
      if(past.length>64)past.shift()
    }
    group=gesture
    future.length=0
    current=next
    return true
  }
  function travel(src,dest){
    if(!src.length)return false
    dest.push(current)
    group=null
    current=src.pop()
    return true
  }
  return {
    get design(){return current},
    get canUndo(){return past.length>0},
    get canRedo(){return future.length>0},
    change:(edit,gesture)=>replace(request('hands.change',{design:current,edit}),gesture),
    open(bytes){
      const {design,target}=readHandProject(bytes)
      replace(design)
      return target
    },
    finish(){group=null},
    undo:()=>travel(past,future),redo:()=>travel(future,past)
  }
}
