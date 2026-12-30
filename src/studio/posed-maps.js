import * as T from 'three'
import {engine,input,invoke,output} from '../blood.js'
import {posedActions,poseKey} from '../skin/posed-settings.js'

const keys=posedActions.map(poseKey)

// Use a compact list of active groups. Rebuild it from the current pose
// each frame so a dropped channel or neutral frame cannot retain a weight.
export function posedMaps(){
  const rows=()=>keys.map(()=>new T.Vector4(0,0,0,0))
  const uniforms={poseGrid:{value:1},poseCount:{value:0},poseLayers:{value:rows()},poseBlend:{value:rows()}}
  const rowsIn=new Float64Array(11*keys.length),rowsOut=new Float64Array(2+8*keys.length)
  let indices,active=false
  function use(next,grid=1){
    uniforms.poseGrid.value=grid
    indices=next
    active=false
    uniforms.poseCount.value=0
  }
  function update(look,weights){
    uniforms.poseCount.value=0
    active=false
    if(!indices||!weights||look?.faceFidelity!==true||look.posedMaps!==true||look.skinMotion===false)return
    for(let i=0;i<keys.length;i++){
      const key=keys[i],action=posedActions[i],j=11*i
      rowsIn[j]=indices[key+'Color']??-1
      rowsIn[j+1]=indices[key+'Normal']??-1
      rowsIn[j+2]=indices[key+'Mask']??-1
      rowsIn[j+3]=+(look[key+'Enabled']!==false)
      rowsIn[j+4]=look[key+'Strength']??100
      rowsIn[j+5]=+(look[key+'MaskInverted']===true)
      rowsIn[j+6]=+(look[key+'ColorDelta']===true)
      rowsIn[j+7]=+(look[key+'DirectX']===true)
      rowsIn[j+8]=+(look[key+'NormalDelta']===true)
      const left=weights.left?.[action],right=weights.right?.[action]
      rowsIn[j+9]=Number.isFinite(left)?left:0
      rowsIn[j+10]=Number.isFinite(right)?right:0
    }
    const enabled=(look.skinMotionProcedural!==false?1:0)|(look.skinMotionColor!==0?2:0)|(look.skinMotionRelief!==0?4:0)
    invoke(engine.humanoit_skin_layers,enabled,input(Float64Array,rowsIn),output(Float64Array,rowsOut))
    active=!!rowsOut[0]
    uniforms.poseCount.value=rowsOut[1]
    for(let i=0;i<rowsOut[1];i++){
      uniforms.poseLayers.value[i].fromArray(rowsOut,2+8*i)
      uniforms.poseBlend.value[i].fromArray(rowsOut,6+8*i)
    }
  }
  // Export evaluates actions independently, leaving the live inspector intact.
  function fork(){
    const copy=posedMaps()
    copy.use(indices,uniforms.poseGrid.value)
    return copy
  }
  return {uniforms,use,update,fork,get active(){return active}}
}

// Each expression is evaluated against the same surface, independent of
// attachment order. Saturate overlapping weights separately per channel.
// The square chart is the front projection of the neutral face. Positive
// X is the character's left, positive Y points towards the crown.
export const posedMapsGLSL=`
uniform int poseCount;
uniform float poseGrid;
vec4 samplePose(float id,vec2 st,vec2 dx,vec2 dy){
  float layer=floor(id/(poseGrid*poseGrid));
  if(poseGrid==1.)return textureGrad(customLayers,vec3(st,layer),dx,dy);
  // Keep the mip footprint inside this chart, even at the face boundary.
  vec2 tile=vec2(mod(id,poseGrid),mod(floor(id/poseGrid),poseGrid));
  float size=float(textureSize(customLayers,0).x)/poseGrid;
  float radius=clamp(max(length(dx),length(dy)),1./size,.5);
  vec2 uv=(tile+clamp(st,vec2(radius),vec2(1.-radius)))/poseGrid;
  return textureLod(customLayers,vec3(uv,layer),log2(radius*size));
}
uniform vec4 poseLayers[${keys.length}],poseBlend[${keys.length}];
float posedAppearance(vec2 uv,vec2 gains,inout vec3 color,inout vec2 tsSlope,inout vec4 top,inout vec4 lower){
  if(poseCount==0)return 0.;
  vec2 st=vec2(uv.x,1.-uv.y);
  vec2 dx=dFdx(st),dy=dFdy(st);
  vec2 edge=min(st,1.-st);
  float coverage=smoothstep(0.,.025,min(edge.x,edge.y));
  if(coverage<=0.)return 0.;
  vec2 influence=vec2(0.),changeN=vec2(0.);
  vec3 changeC=vec3(0.);
  float side=smoothstep(.45,.55,st.x),proceduralMask=0.;
  for(int i=0;i<poseCount;i++){
    vec4 layers=poseLayers[i],settings=poseBlend[i];
    float amount=mix(settings.y,settings.x,side);
    if(layers.z>=0.){
      vec4 mask=samplePose(layers.z,st,dx,dy);
      float value=mix(mask.r,1.-mask.r,layers.w)*mask.a;
      amount*=value;
      if(layers.x<0.&&layers.y<0.){
        int channel=int(settings.z);
        float gate=mix(1.,value,settings.w*coverage);
        if(channel<4)top[channel]*=gate;
        else lower[channel-4]*=gate;
        proceduralMask=max(proceduralMask,amount);
      }
    }
    if(layers.x>=0.){
      vec4 pigment=samplePose(layers.x,st,dx,dy);
      vec3 delta=settings.z>.5?(pigment.rgb*255.-128.)/127.:sRGBTransferEOTF(pigment).rgb-color;
      changeC+=delta*(amount*pigment.a);
      influence.x+=amount*pigment.a;
    }
    if(layers.y>=0.){
      vec4 normalMap=samplePose(layers.y,st,dx,dy);
      vec3 n=(normalMap.xyz*255.-128.)/127.;
      n.y*=sign(settings.w);
      vec2 delta=abs(settings.w)>1.5?n.xy:n.xy/max(.125,n.z)-tsSlope;
      changeN+=delta*(amount*normalMap.a);
      influence.y+=amount*normalMap.a;
    }
  }
  vec2 scale=coverage*gains/max(vec2(1.),influence);
  if(influence.x>0.&&scale.x>0.)color=clamp(color+scale.x*changeC,0.,1.);
  if(influence.y>0.&&scale.y>0.)tsSlope=clamp(tsSlope+scale.y*changeN,-8.,8.);
  return coverage*min(1.,max(proceduralMask,max(influence.x,influence.y)));
}
`
