// 化妝、眉毛、年齡紋理（畫在原始影像上，之後一起變形，所以會跟著表情動）
import {S} from './state.js';
import {drawAging} from './aging.js';
import {drawNoseShade} from './features.js';
import {STYLES} from './styles.js';
import {OVAL,EYES,BROWS,LIP_OUT,LIP_IN,add,sub,mid,dist,unit,path,soft,rgba,mix,clamp,local} from './geom.js';

export const ageK=()=>S.age>40?clamp((S.age-40)/45,0,1):0;

// 皮膚遮罩：臉部輪廓扣掉眼睛與嘴巴
export function skinMask(ctx,p,f,W,H){
  const k=ctx.canvas.width/W;
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  ctx.setTransform(k,0,0,k,0,0);
  soft(ctx,f.w*k*.04,'#fff',c=>{path(c,OVAL.map(i=>p[i]));c.fill();});
  ctx.globalCompositeOperation='destination-out';
  for(const e of [...EYES.map(e=>e.ring),LIP_OUT]) soft(ctx,f.w*k*.03,'#000',c=>{path(c,e.map(i=>p[i]));c.fill();});
  ctx.globalCompositeOperation='source-over';ctx.setTransform(1,0,0,1,0,0);
}

function sample(ctx,q){
  const d=ctx.getImageData(Math.round(q.x)-3,Math.round(q.y)-3,6,6).data;
  let r=0,g=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}
  const n=d.length/4;return '#'+[r,g,b].map(v=>Math.round(v/n).toString(16).padStart(2,'0')).join('');
}

function drawBrows(ctx,p,f){
  const old=S.age>55?clamp((S.age-55)/25,0,1):0;
  const style=S.brow;
  if(style==='own'&&(old||S.gender!=='male')) return;   // 年長白眉由 segfx.js 沿著原眉毛上色
  for(const B of BROWS){
    const up=B.up.map(i=>p[i]), low=B.low.map(i=>p[i]);
    const cover=()=>{      // 用周圍膚色蓋掉原眉
      const skin=sample(ctx,add(up[2],f.up,f.w*.07));
      soft(ctx,f.w*.035,skin,c=>{const pts=[...up.map(q=>add(q,f.up,f.w*.018)),...low.slice().reverse().map(q=>add(q,f.up,-f.w*.012))];
        path(c,pts);c.fill();c.lineWidth=f.w*.02;c.stroke();});
    };
    const color=mix(S.browColor,'#c9c6c2',old);
    if(style==='own'){     // 保留原眉，只做加粗或染白
      soft(ctx,f.w*.012,rgba(color,.45),c=>{path(c,[...up,...low.slice().reverse()]);c.fill();});
      continue;
    }
    cover(); if(style==='none') continue;
    const c0=up.map((q,i)=>mid(q,low[i]));                  // 眉毛中線：外 → 內
    const out=c0[0], inn=c0[4], len=dist(out,inn);
    const at=(t,h)=>add(add(inn,sub(out,inn),t),f.up,h*len); // t=0 內側
    const shapes={               // [內, 中, 峰, 尾] 高度與粗細
      flat:[[0,.02,.03,0],.15], moon:[[-.02,.12,.17,0],.11], sword:[[-.05,.06,.15,.13],.15],
      willow:[[-.02,.09,.12,-.04],.07], arch:[[-.02,.08,.26,.02],.11]};
    const [hs,th]=shapes[style];
    const spine=[at(0,hs[0]),at(.34,hs[1]),at(.68,hs[2]),at(1.05,hs[3])];
    const w=[th,th*1.05,th*.8,th*.08].map(x=>x*len/2);
    const top=spine.map((q,i)=>add(q,f.up,w[i])), bot=spine.map((q,i)=>add(q,f.up,-w[i])).reverse();
    soft(ctx,f.w*.012,rgba(color,.88),c=>{path(c,[...top,...bot]);c.fill();});
  }
}

function drawEyes(ctx,p,f){
  EYES.forEach((e,n)=>{
    const top=e.top.map(i=>p[i]), center=mid(top[0],top[8]), ew=dist(top[0],top[8]);
    if(S.shadow){
      const lid=top.map((q,i)=>add(q,f.up,f.w*.075*Math.sin(Math.PI*(i*.8+1)/9)));
      soft(ctx,f.w*.05,rgba(S.shadowColor,S.shadow/170),c=>{path(c,[...top,...lid.reverse()]);c.fill();});
    }
    if(S.lens&&f.eye[n]>.2){        // 瞳孔放大片
      const r=dist(p[e.iris],p[e.iris+1]);
      ctx.save();path(ctx,e.ring.map(i=>p[i]));ctx.clip();
      const g=ctx.createRadialGradient(p[e.iris].x,p[e.iris].y,r*.3,p[e.iris].x,p[e.iris].y,r*1.05);
      g.addColorStop(0,rgba(S.lensColor,0));g.addColorStop(.45,rgba(S.lensColor,S.lens/110));g.addColorStop(.9,rgba(S.lensColor,S.lens/140));g.addColorStop(1,rgba(S.lensColor,0));
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(p[e.iris].x,p[e.iris].y,r*1.05,0,7);ctx.fill();ctx.restore();
    }
    if(S.liner){
      ctx.strokeStyle=rgba('#1a0f12',S.liner/100);ctx.lineWidth=f.w*.009;ctx.lineCap='round';
      const out=unit(sub(top[0],center));
      path(ctx,[...top].reverse(),false);ctx.lineTo(top[0].x+out.x*ew*.16+f.up.x*ew*.07,top[0].y+out.y*ew*.16+f.up.y*ew*.07);ctx.stroke();
    }
    if(S.lashes!=='none'){          // 假睫毛：沿上眼瞼放射
      const cfg={natural:[1,.17,1.1],long:[2,.3,.9],doll:[2,.24,1.3],wing:[2,.34,1]}[S.lashes];
      ctx.strokeStyle='rgba(20,12,14,.9)';ctx.lineWidth=cfg[2]*f.w*.004;ctx.lineCap='round';
      for(let i=0;i<8;i++)for(let j=0;j<=cfg[0];j++){
        const t=j/(cfg[0]+1), a=add(top[i],sub(top[i+1],top[i]),t), k=(i+t)/8;  // k=0 外眼角
        const out=unit(sub(a,center)), dir=unit(add(add(out,f.up,1.1),out,.3));
        let L=ew*cfg[1]*(S.lashes==='wing'?1.35-k:S.lashes==='doll'?.6+Math.sin(Math.PI*k):.7+.4*Math.sin(Math.PI*k));
        L*=.55+.45*f.eye[n];
        const end=add(a,dir,L), ctl=add(a,out,L*.55);
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(ctl.x,ctl.y,end.x,end.y);ctx.stroke();
      }
    }
  });
}

// 動畫風格的眼神光：虹膜加深並點上高光
function drawEyeShine(ctx,p,f,k){
  EYES.forEach((e,n)=>{
    if(f.eye[n]<.25) return;
    const q=p[e.iris], r=dist(q,p[e.iris+1])*1.05;
    ctx.save();path(ctx,e.ring.map(i=>p[i]));ctx.clip();
    const g=ctx.createRadialGradient(q.x,q.y,0,q.x,q.y,r);
    g.addColorStop(0,rgba('#140b12',.75*k));g.addColorStop(.7,rgba('#3a2430',.45*k));g.addColorStop(1,rgba('#3a2430',0));
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(q.x,q.y,r,0,7);ctx.fill();
    for(const [dx,dy,s] of [[-.32,-.3,.19],[.3,.3,.1]]){
      ctx.fillStyle=rgba('#ffffff',.82*k);ctx.beginPath();ctx.arc(q.x+dx*r,q.y+dy*r,r*s,0,7);ctx.fill();}
    ctx.restore();
  });
}
function drawLips(ctx,p,f){
  const male=S.gender==='male', female=S.gender==='female';
  const amt=S.lip||(female?35:0), old=ageK();
  if(!amt&&!old&&!male) return;
  ctx.save();
  ctx.beginPath();
  for(const ring of [LIP_OUT,LIP_IN]) ring.forEach((i,n)=>n?ctx.lineTo(p[i].x,p[i].y):ctx.moveTo(p[i].x,p[i].y)), ctx.closePath();
  if(amt){ctx.globalCompositeOperation='multiply';ctx.fillStyle=rgba(S.lipColor,amt/115);ctx.fill('evenodd');}
  else {ctx.globalCompositeOperation='saturation';ctx.fillStyle=rgba('#808080',.25+old*.4);ctx.fill('evenodd');}
  ctx.restore();
}

export function retouch(ctx,p,f){
  const w=f.w;
  drawAging(ctx,p,ageK());                       // 先做老化，再上妝
  if(S.foundation){
    ctx.save();ctx.globalCompositeOperation='soft-light';
    soft(ctx,w*.08,rgba('#ffe6d2',S.foundation/100),c=>{path(c,OVAL.map(i=>p[i]));c.fill();});ctx.restore();
  }
  if(S.blush) for(const i of [50,280]){
    const q=p[i], r=w*.15, g=ctx.createRadialGradient(q.x,q.y,0,q.x,q.y,r);
    g.addColorStop(0,rgba(S.blushColor,S.blush/170));g.addColorStop(1,rgba(S.blushColor,0));
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(q.x,q.y,r,0,7);ctx.fill();
  }
  if(S.gender==='male'&&!(S.age&&S.age<18)){      // 鬍渣
    const up=[61,185,40,39,37,0,267,269,270,409,291].map(i=>p[i]);
    soft(ctx,w*.035,'rgba(60,62,70,.28)',c=>{path(c,[...up,...up.slice().reverse().map(q=>add(q,f.up,w*.05))]);c.fill();});
    soft(ctx,w*.06,'rgba(60,62,70,.24)',c=>{path(c,[61,146,91,181,84,17,314,405,321,375,291,397,365,379,378,400,377,152,148,176,149,150,136,172].map(i=>p[i]));c.fill();});
  }
  drawBrows(ctx,p,f);
  drawNoseShade(ctx,p,f);
  drawEyes(ctx,p,f);
  drawLips(ctx,p,f);
  if(STYLES[S.style]?.shine) drawEyeShine(ctx,p,f,S.styleAmt/100);
}
