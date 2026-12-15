// 常見臉型、眼型、鼻型、耳型：以局部變形與光影呈現（會跟著表情一起動）
import {S} from './state.js';
import {add,mid,soft} from './geom.js';

const names=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,v.n]));
// 臉型：w=[額頭,顴骨,下顎,下巴兩側] 寬度增減(臉寬比例)，chin/top=下巴與額頭長度
export const FACE_TYPES={none:{n:'原本'},
  oval:{n:'橢圓形',w:[-.005,-.01,-.04,-.02],chin:.02,top:.015},
  round:{n:'圓形',w:[.01,.04,.055,.04],chin:-.045,top:-.015},
  heart:{n:'心形',w:[.035,.005,-.06,-.055],chin:.035,top:.01},
  long:{n:'長形',w:[-.025,-.035,-.03,-.01],chin:.075,top:.055},
  square:{n:'方形',w:[.015,.01,.075,.065],chin:-.02,top:0},
  diamond:{n:'菱形',w:[-.035,.04,-.035,-.03],chin:.035,top:.02},
  triangle:{n:'三角形（梨形）',w:[-.045,0,.08,.05],chin:-.01,top:0},
  invtri:{n:'倒三角形',w:[.04,.015,-.058,-.046],chin:.045,top:.01}};
// 眼型：u=橫向、v=縱向縮放，tilt=眼尾上揚量，size=整體大小
export const EYE_TYPES={none:{n:'原本'},
  peach:{n:'桃花眼',u:.09,v:.02,tilt:.014,size:.05},
  almond:{n:'杏眼',u:.08,v:.12,tilt:.008,size:.04},
  round:{n:'圓眼',u:-.03,v:.36,size:.05},
  droop:{n:'垂眼',v:.06,tilt:-.034},
  willow:{n:'柳葉眼',u:.2,v:-.14,tilt:.012},
  phoenix:{n:'丹鳳眼',u:.17,v:-.16,tilt:.034},
  ruifeng:{n:'瑞鳳眼',u:.12,v:-.24,tilt:.022},
  narrow:{n:'眯縫眼',v:-.4,size:-.05},
  upslant:{n:'上斜眼',u:.07,tilt:.046}};
// 鼻型：bridge=鼻樑光影(正=挺)，tip=鼻頭大小，ala=鼻翼寬，up=鼻頭上移(臉寬比例)，hump=駝峰
export const NOSE_TYPES={none:{n:'原本'},
  high:{n:'挺鼻',bridge:1,ala:-.012},
  low:{n:'低鼻樑',bridge:-1,tip:-.06},
  garlic:{n:'蒜頭鼻',tip:.36,ala:.018},
  upturn:{n:'朝天鼻',up:.036,tip:.08},
  short:{n:'短鼻',up:.045},
  wide:{n:'寬鼻',ala:.036,tip:.1},
  thin:{n:'窄鼻',ala:-.03,tip:-.14,bridge:.5},
  hook:{n:'鷹勾鼻',bridge:.8,hump:1,up:-.035,tip:.06},
  drooptip:{n:'鼻頭下垂',up:-.048,tip:.1}};
export const EAR_TYPES={none:{n:'原本'},
  square:{n:'方形耳'},pointed:{n:'尖耳（貓耳）'},slim:{n:'細長耳（窄耳）'},stick:{n:'招風耳'},
  flat:{n:'貼面耳'},nolobe:{n:'耳朵薄無耳垂'},full:{n:'耳朵厚實飽滿'},protrude:{n:'耳骨突出'}};
export const faceNames=names(FACE_TYPES), eyeNames=names(EYE_TYPES), noseNames=names(NOSE_TYPES), earNames=names(EAR_TYPES);

// 產生變形控制點（加入 D）
export function featureDeformers(D,p,f){
  const w=f.w, up=f.up, down={x:-up.x,y:-up.y}, right=f.r, left={x:-right.x,y:-right.y};
  const move=(c,r,dir,amt)=>amt&&D.push({x:c.x,y:c.y,r:r*w,dx:dir.x*amt*w,dy:dir.y*amt*w});
  const scale=(c,r,s)=>s&&D.push({x:c.x,y:c.y,r:r*w,s});
  const stretch=(c,r,su,sv)=>(su||sv)&&D.push({x:c.x,y:c.y,r:r*w,ux:right.x,uy:right.y,su,sv});

  const face=FACE_TYPES[S.faceType];
  if(face?.w){
    [[103,332,.36],[234,454,.42],[172,397,.38],[148,377,.24]].forEach(([l,r,rad],i)=>{
      move(p[l],rad,left,face.w[i]);move(p[r],rad,right,face.w[i]);});
    move(p[152],.36,down,face.chin);move(p[10],.45,up,face.top);
  }
  const eye=EYE_TYPES[S.eyeType];
  if(eye&&S.eyeType!=='none') for(const [o,i] of [[33,133],[263,362]]){
    const c=mid(p[o],p[i]);
    stretch(c,.2,(eye.u||0)*1.15,eye.v||0);scale(c,.2,eye.size||0);
    move(p[o],.085,up,eye.tilt||0);
  }
  const nose=NOSE_TYPES[S.noseType];
  if(nose&&S.noseType!=='none'){
    const tip=p[4];
    scale(tip,.13,nose.tip||0);
    move(p[129],.11,left,nose.ala||0);move(p[358],.11,right,nose.ala||0);
    move(tip,.17,up,nose.up||0);
  }
  if(S.earType!=='none') for(const [i,out] of [[234,left],[454,right]]){
    const c=add(add(p[i],out,w*.075),down,w*.07);          // 耳朵中心
    const top=add(c,up,w*.1), lobe=add(c,down,w*.12);
    switch(S.earType){
      case 'square': stretch(c,.2,.12,-.06);break;
      case 'pointed': move(add(top,up,w*.015),.14,up,.05);move(add(top,up,w*.015),.14,out,.02);break;
      case 'slim': stretch(c,.22,-.22,.24);break;
      case 'stick': move(add(top,out,w*.01),.21,out,.04);move(c,.19,out,.022);break;
      case 'flat': move(c,.2,{x:-out.x,y:-out.y},.03);break;
      case 'nolobe': scale(lobe,.14,-.45);move(lobe,.12,up,.025);break;
      case 'full': scale(c,.25,.22);scale(lobe,.14,.45);move(lobe,.13,down,.02);break;
      case 'protrude': move(add(c,up,w*.03),.11,out,.045);break;
    }
  }
}

// 鼻樑光影（在變形前畫上，之後一起變形）
export function drawNoseShade(ctx,p,f){
  const n=NOSE_TYPES[S.noseType];
  if(!n||(!n.bridge&&!n.hump)) return;
  const w=f.w, side=(q,d)=>add(q,f.r,d*w);
  const line=(pts,width,color,blur)=>soft(ctx,blur,color,c=>{c.lineWidth=width;c.lineCap='round';c.lineJoin='round';
    c.beginPath();pts.forEach((q,i)=>i?c.lineTo(q.x,q.y):c.moveTo(q.x,q.y));c.stroke();});
  const b=n.bridge||0, k=Math.min(1,Math.abs(b)), mids=[p[168],p[197],p[5]];
  ctx.save();ctx.globalCompositeOperation='soft-light';
  if(b>0){
    line(mids,w*.028,`rgba(255,255,255,${.95*k})`,w*.025);
    for(const d of [-1,1]) line([side(p[168],d*.05),side(p[197],d*.055),side(p[5],d*.065)],w*.035,`rgba(0,0,0,${.8*k})`,w*.04);
  } else {        // 低鼻樑：鼻樑不反光、兩側陰影變淡
    line(mids.slice(0,2),w*.06,`rgba(0,0,0,${.55*k})`,w*.05);
    for(const d of [-1,1]) line([side(p[168],d*.06),side(p[197],d*.065)],w*.04,`rgba(255,255,255,${.6*k})`,w*.04);
  }
  if(n.hump){const q=mid(p[6],p[197]);
    line([side(q,-.012),side(q,.012)],w*.055,'rgba(255,255,255,.55)',w*.035);
    line([side(p[5],-.03),side(p[5],.03)],w*.022,'rgba(0,0,0,.6)',w*.025);}
  ctx.restore();
}
