import {engine,input,invoke,output} from '../blood.js'
import {directLibrary} from '../platform/library-cache.js'
import * as T from 'three'
import {contentImage} from '../platform/content.js'
import {libraryId,skinSamples} from './parameters.js'

// Overlap opposite edges in both directions. Layer 0 holds sRGB + roughness,
// layer 1 holds the authored normal XY and a second slope from gray.
export function packSample(color,gray,normal,size,overlap){
  if(!Number.isInteger(size)||size>4096||!Number.isInteger(overlap)||overlap<2||2*overlap>=size||
      [color,gray,normal].some(a=>a.length!==size*size*4))throw Error('Invalid skin sample dimensions.')
  const width=size-overlap
  const data=new Uint8Array(width*width*8),mean=new Array(6)
  invoke(engine.humanoit_skin_sample,size,overlap,input(Uint8Array,color),input(Uint8Array,gray),input(Uint8Array,normal),
    output(Uint8Array,data),output(Float64Array,mean))
  return {data,width,mean}
}

async function readMap(key){
  const image=await createImageBitmap(await contentImage(key),{colorSpaceConversion:'none'})
  try{
    if(image.width!==2048||image.height!==2048)throw Error('Invalid skin map.')
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=2048
    const g=canvas.getContext('2d')
    g.drawImage(image,0,0)
    return g.getImageData(0,0,2048,2048).data
  }finally{image.close()}
}
async function loadSample(item){
  const maps=await Promise.all(item.keys.map(readMap))
  const {data,width,mean}=packSample(...maps,2048,144)
  const texture=new T.DataArrayTexture(data,width,width,2)
  texture.name=item.title
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.generateMipmaps=true
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return {texture,mean}
}

// Share the upload across comparison figures. No files are read for ordinary skin.
const shared=new Map()
function acquire(item){
  const entry=shared.get(item)??{pending:loadSample(item),users:0}
  shared.set(item,entry)
  entry.users++
  return entry.pending.then(sample=>({...sample,release(){
    if(--entry.users===0){sample.texture.dispose();shared.delete(item)}
  }}),error=>{
    if(shared.get(item)===entry)shared.delete(item)
    throw error
  })
}

export function librarySlot(notify,load=acquire){
  const uniforms={skinSampleMap:{value:null},skinSample:{value:new T.Vector4()},
    skinSampleMean:{value:new T.Vector4()},skinSampleMode:{value:new T.Vector4()}}
  let current,requested,settings,selected,retainedItem,disposed=false,failed=false
  function apply(){
    const s=settings
    const active=selected&&current
    uniforms.skinSample.value.set(active?s.skinTileWidth*.001:0,s.skinTileBump*.01,s.skinTileRough*.01,s.skinTileColor*.01)
    uniforms.skinSampleMode.value.setZ(selected?.gray?1:0).setW(s.skinTileTint*.01)
  }
  function clear(){
    current?.release()
    current=null
    uniforms.skinSampleMap.value=null
  }
  function update(id,s){
    if(disposed)return
    selected=skinSamples.get(libraryId(id))
    settings=s
    // Keep the last sample when comparing against procedural skin. A different
    // package supersedes pending loads, even if they finish out of order.
    if(selected&&selected.item!==retainedItem){
      clear()
      requested=null
      failed=false
      retainedItem=selected.item
    }
    apply()
    if(!selected){
      if(failed){failed=false;notify('')}
      return
    }
    if(current||requested||failed)return
    start(selected.item)
  }
  function start(item){
    notify('Loading '+item.title+'…')
    const job=load(item).then(sample=>{
      if(disposed||requested!==job){sample.release();return}
      current=sample
      uniforms.skinSampleMap.value=sample.texture
      uniforms.skinSampleMean.value.fromArray(sample.mean)
      uniforms.skinSampleMode.value.setX(sample.mean[4]).setY(sample.mean[5])
      apply()
      notify('')
    },()=>{
      if(disposed||requested!==job)return
      failed=!!selected
      notify(failed&&directLibrary?'Download failed. Select Procedural, then try again.':failed?item.title+' is missing or invalid. Showing procedural skin. Check Settings → Integrations → Packages.':'')
    }).finally(()=>{if(requested===job)requested=null})
    requested=job
  }
  async function ready(){
    while(requested)await requested
    if(failed&&directLibrary)throw Error('Retry the skin download or choose Procedural before baking.')
    if(failed)throw Error(selected.item.title+' is unavailable. Download it in Packages or choose Procedural before baking.')
  }
  function retry(event){
    if(!failed||event.detail!==selected?.item.id)return
    failed=false
    start(selected.item)
  }
  globalThis.addEventListener?.('humanoit-library-installed',retry)
  function dispose(){
    globalThis.removeEventListener?.('humanoit-library-installed',retry)
    disposed=true
    clear()
  }
  return {uniforms,update,dispose,ready,get failed(){return failed}}
}

export const libraryGLSL=`
uniform highp sampler2DArray skinSampleMap;
uniform vec4 skinSample,skinSampleMean,skinSampleMode;
vec2 sampleSlope(vec2 uv){
  vec4 pair=texture(skinSampleMap,vec3(uv,1.));
  vec2 normal=(pair.rg-skinSampleMode.xy)*vec2(-2.,2.);
  vec2 gray=(pair.ba-128./255.)*(255./180.);
  return mix(normal,gray,skinSampleMode.z);
}
void libraryDetail(vec3 p,float zone,float region,inout MicroSample relief,inout vec3 color,inout float rough){
  if(skinSample.x<=0.)return;
  vec3 uv=p/skinSample.x;
  vec3 weights=abs(cross(dFdx(p),dFdy(p)));
  weights/=max(max(weights.x,weights.y),max(weights.z,1.e-16));
  weights*=weights;weights*=weights;weights/=max(dot(weights,vec3(1.)),.00001);
  vec2 u=uv.zy+vec2(.231,.417),v=uv.xz+.617,w=uv.xy+vec2(.384,.766);
  vec4 tile=weights.x*texture(skinSampleMap,vec3(u,0.))+weights.y*texture(skinSampleMap,vec3(v,0.))+weights.z*texture(skinSampleMap,vec3(w,0.));
  vec2 a=sampleSlope(u),b=sampleSlope(v),c=sampleSlope(w);
  vec3 slope=vec3(0.,a.yx)*weights.x+vec3(b.x,0.,b.y)*weights.y+vec3(c,0.)*weights.z;
  relief.slope=mix(relief.slope,clamp(slope,vec3(-.29),vec3(.29))*relief.fade*region,skinSample.y*zone);
  relief.cavity*=1.-.55*skinSample.y;
  rough=clamp(rough+skinSample.z*zone*(tile.a-skinSampleMean.a),.22,.92);
  vec3 mean=max(skinSampleMean.rgb,vec3(.01));
  color*=exp(skinSample.w*2.25*clamp((tile.rgb-mean)/mean,vec3(-.19),vec3(.19)));
  // Calibrate tint relative to the default Petite swatch in linear light.
  color*=mix(vec3(1.),pow(mean/(vec3(231.,187.,170.)/255.),vec3(2.2)),skinSampleMode.w);
}
`
