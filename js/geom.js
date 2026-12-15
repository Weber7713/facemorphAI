// 臉部特徵點索引與幾何工具（MediaPipe FaceMesh 468+10 點）
export const OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
export const EYES=[
  {ring:[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],top:[33,246,161,160,159,158,157,173,133],iris:468},
  {ring:[263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249],top:[263,466,388,387,386,385,384,398,362],iris:473}];
// 眉毛由外側到內側
export const BROWS=[{up:[70,63,105,66,107],low:[46,53,52,65,55]},{up:[300,293,334,296,336],low:[276,283,282,295,285]}];
export const LIP_OUT=[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146];
export const LIP_IN=[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];

export const add=(a,b,k=1)=>({x:a.x+b.x*k,y:a.y+b.y*k});
export const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
export const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const unit=v=>{const l=Math.hypot(v.x,v.y)||1;return {x:v.x/l,y:v.y/l};};
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// 由特徵點算出臉的座標系與表情量
export function faceFrame(p){
  const r=unit(sub(p[454],p[234])), up=unit(sub(p[10],p[152]));
  const w=dist(p[234],p[454]), h=dist(p[10],p[152]);
  const c=mid(mid(p[234],p[454]),mid(p[10],p[152]));
  const eyeOpen=e=>clamp((dist(p[e?386:159],p[e?374:145])/dist(p[e?263:33],p[e?362:133])-.08)/.22,0,1);
  const dl=dist(p[1],p[234]), dr=dist(p[1],p[454]);
  return {r,up,w,h,c,angle:Math.atan2(r.y,r.x),
    yaw:(dl-dr)/(dl+dr),
    eye:[eyeOpen(0),eyeOpen(1)],
    mouth:clamp(dist(p[13],p[14])/w*5,0,1),
    smile:clamp((dist(p[61],p[291])/w-.36)*7,0,1),
    brow:clamp((dist(p[105],p[159])+dist(p[334],p[386]))/2/h*9-1,-.3,1)};
}
// 臉部座標(以臉寬為 1)轉畫面座標
export const local=(f,x,y)=>add(add(f.c,f.r,x*f.w),f.up,-y*f.w);

export function path(ctx,pts,close=true){
  ctx.beginPath();pts.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));if(close)ctx.closePath();
}
// 柔邊填色：用陰影模擬模糊（iOS Safari 不支援 ctx.filter）
export function soft(ctx,blur,color,draw){
  const OFF=4000;ctx.save();
  ctx.shadowColor=color;ctx.shadowBlur=blur;ctx.shadowOffsetX=OFF;
  const m=ctx.getTransform();ctx.setTransform(m.a,m.b,m.c,m.d,m.e-OFF,m.f);
  ctx.fillStyle='#000';ctx.strokeStyle='#000';draw(ctx);ctx.restore();
}
export const rgba=(hex,a)=>{const n=parseInt(hex.slice(1),16);return `rgba(${n>>16},${n>>8&255},${n&255},${a})`;};
export const mix=(h1,h2,t)=>{const a=parseInt(h1.slice(1),16),b=parseInt(h2.slice(1),16);
  return '#'+[16,8,0].map(s=>Math.round((a>>s&255)*(1-t)+(b>>s&255)*t).toString(16).padStart(2,'0')).join('');};
