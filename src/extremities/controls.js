import {request} from '../blood.js'
import {addFootShapeControls} from './foot-shape-controls.js'
import {responseControls} from './foot-response.js'
import {addNailControls} from './nail-controls.js'
// Left and right DNA joints have mirrored local frames. The same signed
// local rotation therefore creates a visually mirrored gesture.
export const fingers=['thumb','index','middle','ring','pinky']
export const toes=['bigtoe','indextoe','middletoe','ringtoe','littletoe']
export const digitControls=[]
export const toeLabels=['Big toe','Second toe','Third toe','Fourth toe','Little toe']
const labels=['Thumb','Index','Middle','Ring','Little',...toeLabels]
const hands='Hands',feet='Feet'
function control(area,group,kind,id,label,min,max,unit='%',step=1){
  digitControls.push({id,label,area,group,min,max,step,unit,kind})
}
function shape(area,group,id,label,min,max,unit='%',step=1){
  control(area,group,'shape',id,label,min,max,unit,step)
}
function angle(area,group,id,label,min,max){
  control(area,group,'pose',id,label,min,max,'°',1)
}
function action(area,group,id,label,min=0,max=100){
  control(area,group,'pose',id,label,min,max)
}
const catalog=request('hands.editor')
digitControls.push(...catalog.hands,...catalog.feet)
addFootShapeControls(shape)
shape(feet,'Lower leg','calfMass','Muscle bulk',0,100)
shape(feet,'Lower leg','calfFat','Fat padding',0,100)
shape(feet,'Lower leg','calfMedialLength','Medial head length',-100,100)
shape(feet,'Lower leg','calfLateralLength','Lateral head length',-100,100)
shape(feet,'Lower leg','soleusHeight','Soleus junction height',-100,100)
shape(feet,'Ankle','ankleWidth','Width',-15,18)
shape(feet,'Ankle','ankleOffset','Ankle side offset',-5,5,'mm',.1)
shape(feet,'Ankle','ankleDepth','Depth',-15,18)
shape(feet,'Ankle','ankleBone','Ankle bones',-2,2.5,'mm',.1)
shape(feet,'Sole','footResidual','Footsie surface fit',0,100)
shape(feet,'Sole','forefootWidth','Ball width',-14,16)
shape(feet,'Sole','forefootTaper','Forefoot taper',-15,14)
shape(feet,'Sole','innerBall','Inner ball fullness',-4,5,'mm',.1)
shape(feet,'Sole','outerBall','Outer ball fullness',-4,5,'mm',.1)
shape(feet,'Sole','instepFullness','Instep fullness',-5,7,'mm',.1)
shape(feet,'Sole','ballDepth','Ball depth',-16,20)
shape(feet,'Sole','heelWidth','Heel width',-18,20)
shape(feet,'Sole','heelDepth','Heel projection',-5,7,'mm',.1)
shape(feet,'Sole','archHeight','Arch height',-5,11,'mm',.1)
shape(feet,'Sole','archWidth','Midfoot width',-14,16)
shape(feet,'Sole','archBend','Midfoot side offset',-5,5,'mm',.1)
shape(feet,'Sole','toeWebDepth','Toe web depth',-4,7,'mm',.1)
shape(feet,'Sole','toePacking','Close-set toes',0,100)
shape(feet,'Sole','toeJointFullness','Toe joint fullness',-1,2.5,'mm',.1)
shape(feet,'Sole','toeSpacing','Toe spacing',0,2.8,'mm',.1)
digitControls.push(...catalog.toes,...catalog.fingers)
for(const [i,id] of toes.entries()){
  const group=toeLabels[i]
  shape(feet,group,id+'Length','Length',-22,24)
  shape(feet,group,id+'Heading','Resting angle',i?-5:-8,i?5:10,'°',.1)
  shape(feet,group,id+'TipHeading','Tip angle',-18,18,'°',.1)
  if(!i){
    shape(feet,group,'bigtoeProminence','Inner prominence',-1.5,4,'mm',.1)
    shape(feet,group,'bigtoeRestRoll','Resting roll',-10,10,'°',.1)
  }
  shape(feet,group,id+'Width','Width',-20,20)
  shape(feet,group,id+'ShaftWidth','Shaft width',-18,24)
  shape(feet,group,id+'JointWidth','Joint width',-18,24)
  shape(feet,group,id+'JointHeight','Joint crest height',-1.5,2.5,'mm',.1)
  shape(feet,group,id+'JointShift','Crest toward little toe',-2.5,2.5,'mm',.1)
  shape(feet,group,id+'JointTilt','Inner shoulder lift',-3.5,3.5,'mm',.1)
  shape(feet,group,id+'PulpWidth','Tip fullness',-20,32)
  shape(feet,group,id+'PulpBias','Tip bias toward little toe',-20,20)
  shape(feet,group,id+'Depth','Depth',-18,22)
  shape(feet,group,id+'Taper','Tip taper',-18,24)
  shape(feet,group,id+'Offset','Side offset',-1.5,1.5,'mm',.1)
  shape(feet,group,id+'Pad','Tip pad',-1.5,2,'mm',.1)
  shape(feet,group,id+'NailLength','Nail bed length',-20,20)
  shape(feet,group,id+'NailWidth','Nail bed width',-20,20)
}
export const digitPresets={
  ...catalog.presets,
  splayed:{area:feet,label:'Splay',values:{toeFan:86}},
  toesUp:{area:feet,label:'Toes up',values:{toeLift:72}},
  curled:{area:feet,label:'Curl',values:{toeCurl:70}},
  tiptoe:{area:feet,label:'Tiptoe',values:{ankleFlex:-29,ballFlex:26,toeLift:12}},
  pointed:{area:feet,label:'Point',values:{ankleFlex:-35,ballFlex:-6,toeCurl:14}},
  ballet:{area:feet,label:'Turn out',values:{ankleTurn:21,ankleFlex:-6,ballFlex:8}}
}
addNailControls({shape,angle,hands,fingers,feet,toes,labels,action,digitControls})
digitControls.push(...responseControls)
const keys=Object.fromEntries(digitControls.map(c=>[c.id,c]))
export function controlsFor(settings,side,kind){
  const values=Object.create(null)
  const local=settings?.[side]
  let active=false
  for(const id in keys){
    const c=keys[id]
    if((c.fingerPlate?'fingerPlates':c.plate?'plates':c.kind)!==kind)continue
    const raw=local?.[id]??settings?.[id]
    const v=Number.isFinite(raw)?Math.min(c.max,Math.max(c.min,raw)):0
    values[id]=v
    active||=v!==0
  }
  return active?values:null
}
