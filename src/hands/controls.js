import {createElement,RotateCcw} from 'lucide'
import {request} from '../blood.js'

const $=selector=>document.querySelector(selector)
const make=(tag,cls)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  return el
}

// These small pose icons are projections of the actual preset landmarks.
export function poseGlyph(joints){
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 38 38')
  svg.setAttribute('width','34')
  svg.setAttribute('height','34')
  svg.setAttribute('aria-hidden','true')
  const marks=joints.map(p=>[p.x+.4*p.z,p.y-.18*p.z])
  const xs=marks.map(([x])=>x),ys=marks.map(([,y])=>y)
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys)
  const s=29/Math.max(maxX-minX,maxY-minY)
  const xy=i=>`${19+s*(xs[i]-(minX+maxX)*.5)} ${19-s*(ys[i]-(minY+maxY)*.5)}`
  for(let i=1;i<joints.length;i+=4){
    const path=document.createElementNS(ns,'path')
    path.setAttribute('d',`M ${xy(0)} L ${xy(i)} ${xy(i+1)} ${xy(i+2)} ${xy(i+3)}`)
    path.setAttribute('fill','none')
    path.setAttribute('stroke','currentColor')
    path.setAttribute('stroke-width','2.6')
    path.setAttribute('stroke-linejoin','round')
    path.setAttribute('stroke-linecap','round')
    svg.append(path)
  }
  return svg
}

export function sliders({apply,finish}){
  const {hands,fingers}=request('hands.editor')
  const presets=request('hands.preset_values')
  const groups=new Map(),rows=[]
  function slider(parent,{id,label,min,max,step,unit,group},control){
    const row=make('div','control'),text=make('label'),amount=make('input'),range=make('input')
    const suffix=make('span'),key=group?`${group}: ${label}`:label
    const reset=make('button')
    text.htmlFor=id
    text.textContent=label
    range.id=id
    range.type='range'
    amount.type='number'
    suffix.textContent=unit
    for(const el of [range,amount]){
      el.min=min
      el.max=max
      el.step=el===range?step:'any'
      el.setAttribute('aria-label',key+(el===amount?' value':''))
      el.setAttribute('title',`${min} to ${max} ${unit}`)
    }
    const change=(value,gesture)=>apply(control?{field:'set',text:id,value}:{field:id,value},gesture)
    range.oninput=()=>change(range.valueAsNumber,id)
    range.onchange=finish
    range.onblur=finish
    amount.onchange=()=>{
      if(amount.validity.valid&&Number.isFinite(amount.valueAsNumber))change(amount.valueAsNumber)
      else amount.value=amount.dataset.last
    }
    amount.onkeydown=event=>{
      if(event.key==='Enter')amount.blur()
      if(event.key==='Escape'){amount.value=amount.dataset.last;amount.blur()}
    }
    row.append(text,amount,suffix,range)
    if(control){
      reset.type='button'
      reset.title='Reset '+key
      reset.setAttribute('aria-label',reset.title)
      reset.append(createElement(RotateCcw,{width:12,height:12,'aria-hidden':true}))
      reset.onclick=()=>apply({field:'reset',text:id})
      row.append(reset)
    }
    parent.append(row)
    const item={row,search:`${key} ${id}`.toLowerCase(),id,
      update(d){
        const override=control&&Object.hasOwn(d.controls,id)
        const value=control?d.controls[id]??presets[d.preset][id]??0:d[id]
        range.value=value
        amount.value=value
        amount.dataset.last=String(value)
        range.setAttribute('aria-valuetext',`${value}${unit}`)
        reset.disabled=!override
        row.classList.toggle('changed',override)
      }
    }
    rows.push(item)
    return item
  }
  for(const spec of [...hands,...fingers]){
    const {group}=spec
    if(!groups.has(group)){
      const section=make('details'),heading=make('summary'),count=make('small')
      const body=make('div','sliders')
      section.open=group==='Gesture'||group==='Wrist'
      heading.append(group,count)
      section.append(heading,body)
      $('#controls').append(section)
      groups.set(group,{section,count,body,rows:[]})
    }
    const groupRows=groups.get(group)
    groupRows.rows.push(slider(groupRows.body,spec,true))
  }
  slider($('#nail-size'),{id:'nail_edge',label:'Free edge',min:-2,max:12,step:.1,unit:'mm'})
  slider($('#nail-size'),{id:'nail_taper',label:'Taper',min:0,max:.8,step:.01,unit:''})
  slider($('#geometry'),{id:'scale',label:'Scale',min:.25,max:4,step:.01,unit:'×'})
  slider($('#geometry'),{id:'resolution',label:'Cell size',min:1,max:3,step:.1,unit:'mm'})
  let filtering=false
  $('#search').oninput=event=>{
    const term=event.target.value.trim().toLowerCase()
    let total=0
    for(const group of groups.values()){
      const {section,rows}=group
      if(!filtering&&term)group.wasOpen=section.open
      let matches=0
      for(const item of rows){
        item.row.hidden=!item.search.includes(term)
        if(!item.row.hidden)matches++
      }
      section.hidden=!matches
      if(term)section.open=true
      else if(filtering)section.open=group.wasOpen
      total+=matches
    }
    filtering=!!term
    $('#empty').hidden=!!total
    $('.inspect').scrollTop=0
  }
  return {update(d){
    for(const row of rows)row.update(d)
    for(const group of groups.values()){
      const changes=group.rows.filter(row=>Object.hasOwn(d.controls,row.id)).length
      group.count.textContent=changes?`${changes} edited`:''
    }
  }}
}
