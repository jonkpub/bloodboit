// Share one array sampler between chest, garment, foot and expression maps.
// Blood lays out the atlas; the canvas draws the browser's decoded images.
import {engine,input,invoke,output,request} from '../blood.js'
import {posedSlots} from './posed-settings.js'
import * as T from 'three'

const schema=request('skin.layer_schema')
export const {chest:chestKeys,fabric:fabricKeys,slots:layerSlots}=schema
const allSlots=[...layerSlots,...posedSlots]

export function buildLayers(items,maxSize,attachments={}){
  const images=[]
  for(const id of allSlots){
    if(!items[id])continue
    const {width,height}=items[id]
    images.push({id,width,height,collar:!!attachments[id]?.collar})
  }
  if(!images.length)return {}
  const plan=request('skin.layers',{images,limit:maxSize})
  const {size,grid,depth,indices,regional}=plan
  const pixels=new Uint8Array(plan.pixel_len)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  try{
    const g=canvas.getContext('2d',{alpha:plan.alpha,willReadFrequently:true})
    g.imageSmoothingQuality='high'
    const draw=({key,x,y,width,height})=>g.drawImage(items[key],x,y,width,height)
    for(const slice of plan.slices){
      g.clearRect(0,0,size,size)
      if(slice.fill_black)g.fillRect(0,0,size,size)
      if(slice.layer)draw(slice.layer)
      for(const chart of slice.charts)draw(chart)
      pixels.set(g.getImageData(0,0,size,size).data,slice.pixel_offset)
    }
  }finally{canvas.width=canvas.height=1}
  return {map:layerMap(pixels,size,depth),indices,size,grid,regional,mask:plan.mask??undefined}
}
function layerMap(pixels,size,depth){
  const map=new T.DataArrayTexture(pixels,size,size,depth)
  map.name='Regional surface maps'
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}
// Extra samplers can exceed the WebGL minimum on a fully mapped figure.
// Keep the fitted texture in a separate slice of the existing array. Its
// alpha is height data, so avoid canvas premultiplication when resampling.
function appendField(base,field){
  const source=Math.sqrt(field.length/4)
  if(!source||!Number.isInteger(source))throw RangeError('Invalid fitted field')
  const size=base?.image.width??source
  if(!base)return layerMap(field,size,1)
  const {depth,data}=base.image
  // A mapped project may already have eight 2K layers. Keep one backing
  // store for those bytes. Switching back reuses the original slice.
  const length=size*size*4*(depth+1)
  let pixels
  if(!data.byteOffset&&data.buffer.byteLength===length)pixels=new Uint8Array(data.buffer)
  else{
    pixels=new Uint8Array(length)
    pixels.set(data)
    base.image.data=pixels.subarray(0,data.length)
  }
  base.dispose()
  if(size===source)pixels.set(field,data.length)
  else invoke(engine.humanoit_skin_field,input(Uint8Array,field),output(Uint8Array,pixels.subarray(data.length)))
  return layerMap(pixels,size,depth+1)
}
export function createLayers(){
  const uniforms={
    collarLayer:{value:-1},customLayers:{value:null},footLayer:{value:-1},
    customChest:{value:new T.Vector3(-1,-1,-1)},customKnit:{value:new T.Vector3(-1,-1,-1)},
    customCollar:{value:new T.Vector2(-1,-1)},customBlend:{value:0}
  }
  let current={},extra,combined
  function bind(field){
    combined?.dispose()
    extra=field
    combined=field?appendField(current.map,field):null
    uniforms.customLayers.value=combined??current.map??null
    uniforms.footLayer.value=combined?combined.image.depth-1:-1
  }
  function use(next={}){
    if(current.map!==next.map)current.map?.dispose()
    current=next
    uniforms.collarLayer.value=next.mask??-1
    bind(extra)
    const ids=layerSlots.map(k=>current.indices?.[k]??-1)
    for(const [i,k] of ['customChest','customKnit','customCollar'].entries())
      uniforms[k].value.fromArray(ids,i*3)
  }
  function update(strength,field){
    if(field!==extra)bind(field)
    uniforms.customBlend.value=current.map&&current.regional!==false?strength:0
  }
  function dispose(){extra=undefined;use()}
  return {uniforms,use,update,dispose}
}

export const layerGLSL=`
uniform highp sampler2DArray customLayers;
uniform vec3 customChest,customKnit;
uniform vec2 customCollar;
uniform float customBlend,collarLayer;
vec3 layerRGB(vec2 st,vec2 dx,vec2 dy,float layer){
  return textureGrad(customLayers,vec3(st,layer),dx,dy).rgb;
}
vec3 layerN(vec3 n){
  vec3 t=n*2.-1.;
  return normalize(vec3(t.x,t.y*customGreen,max(.001,t.z)));
}
void customDetail(inout vec3 color,inout float cavity,inout CustomChannels c,float collar){
  if(customBlend<=0.)return;
  vec2 st=vec2(vTileUV.x*2.,1.-vTileUV.y);
  vec2 dx=dFdx(st),dy=dFdy(st);
  if(st.x>=1.)return;
  float chest=customBlend*collar;
  if(chest>0.){
    if(customChest.x>=0.)color=mix(color,sRGBTransferEOTF(vec4(layerRGB(st,dx,dy,customChest.x),1.)).rgb,chest);
    if(customChest.y>=0.){
      c.ts=normalize(mix(c.ts,layerN(layerRGB(st,dx,dy,customChest.y)),chest));
      c.normalAmount=mix(c.normalAmount,1.,chest);
    }
    if(customChest.z>=0.)cavity=mix(cavity,layerRGB(st,dx,dy,customChest.z).r,chest);
  }
}
// Underlayer maps can modulate the garment and its relief. The fitted panel's
// silhouette and opacity are independent of the imported mask.
void customFabric(inout vec3 cloth,inout CustomChannels c,float suit,float collar){
  if(customBlend<=0.)return;
  vec2 st=vec2(vTileUV.x*2.,1.-vTileUV.y);
  vec2 dx=dFdx(st),dy=dFdy(st);
  bool face=st.x<1.;
  vec2 ids=face?customCollar:customKnit.xy;
  float k=customBlend;
  if(face)k*=collar;
  else {
    st.x-=1.;
    if(customKnit.z>=0.)k*=layerRGB(st,dx,dy,customKnit.z).r;
  }
  if(suit*k<=0.)return;
  if(ids.x>=0.)cloth=mix(cloth,sRGBTransferEOTF(vec4(layerRGB(st,dx,dy,ids.x),1.)).rgb,k);
  if(ids.y>=0.){
    c.clothDirection=layerN(layerRGB(st,dx,dy,ids.y));
    c.clothNormal=k;
  }
}
`
