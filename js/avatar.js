// 趣味變臉（動物）：毛皮直接長在臉部 3D 網格上，保留您的光影、表情、眨眼與嘴型
// 耳朵、鼻子為 3D 立體模型（見 fur3d.js），鬍鬚與舌頭依表情擺動
import {UV,TRIS} from './data/facemesh.js';
import {OVAL,LIP_OUT,LIP_IN,add,mix,clamp,soft} from './geom.js';

export const AVATARS={none:'不使用',cat:'貓咪',dog:'狗狗',rabbit:'兔子',tiger:'老虎',panda:'熊貓',fox:'狐狸',bear:'小熊',pig:'小豬'};
// fur=主色 light=口鼻淺色 dark=深色 iris=眼珠色 shape=臉部變形
export const ANIMALS={
  cat:{fur:'#c98a4e',light:'#f6e8d4',dark:'#6e4424',iris:'#9bb53a',shape:{eyeSize:45,noseL:-35,chin:-20,mouthW:-25}},
  dog:{fur:'#b98455',light:'#efdcc2',dark:'#6b4428',iris:'#5a3418',shape:{eyeSize:22,noseL:15,cheek:15}},
  rabbit:{fur:'#ddd5d2',light:'#fbf8f6',dark:'#a99c9a',iris:'#8a2f45',shape:{eyeSize:45,chin:-30,cheek:35,mouthW:-30}},
  tiger:{fur:'#e08a25',light:'#f8efdc',dark:'#2a1a10',iris:'#d09a18',shape:{eyeSize:18,jaw:20,noseW:35}},
  panda:{fur:'#eeeae2',light:'#faf8f3',dark:'#1c1a1d',iris:'#2a1a14',shape:{eyeSize:20,cheek:40,jaw:15}},
  fox:{fur:'#d4641f',light:'#f8f1e6',dark:'#4a2410',iris:'#c28412',shape:{eyeSize:25,jaw:-55,chin:30}},
  bear:{fur:'#7d5133',light:'#caa479',dark:'#3d2616',iris:'#2f1b10',shape:{cheek:35,jaw:20,noseW:30}},
  pig:{fur:'#e7a3a6',light:'#f4c2c0',dark:'#b86670',iris:'#4a2a22',shape:{cheek:55,eyeSize:-8,noseW:60}}};

const N=1024;
const P=i=>[UV[i][0]*N,UV[i][1]*N];
let seed=3;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const rgb=h=>{const n=parseInt(h.slice(1),16);return [n>>16,n>>8&255,n&255];};

// 在標準臉部 UV 上畫出毛色分布與一根根毛
function paintFur(type){
  seed=17;
  const a=ANIMALS[type], color=document.createElement('canvas');color.width=color.height=N;
  const g=color.getContext('2d');g.fillStyle=a.fur;g.fillRect(0,0,N,N);
  const blob=(i,rx,ry,col,dx=0,dy=0,soft=.6,rot=0)=>{const [x,y]=P(i);g.save();g.translate(x+dx,y+dy);g.rotate(rot);g.scale(rx,ry);
    const gr=g.createRadialGradient(0,0,0,0,0,1);gr.addColorStop(0,col);gr.addColorStop(soft,col);gr.addColorStop(1,col.slice(0,7)+'00');
    g.fillStyle=gr;g.beginPath();g.arc(0,0,1,0,7);g.fill();g.restore();};
  const [nx,ny]=P(4);
  // 淺色口鼻、下巴與眼眶
  blob(0,150,115,a.light,0,-20);blob(152,190,150,a.light,0,-40);
  if(type==='fox'||type==='cat'){blob(205,170,130,a.light,0,40);blob(425,170,130,a.light,0,40);}
  if(type==='tiger'||type==='cat'){for(const [i,s] of [[105,-1],[334,1]]) blob(i,52,24,a.light+'b0',s*10,5,.3);}
  if(type==='dog'){blob(9,42,200,a.light,0,20);}
  if(type==='panda'){for(const [i,s] of [[159,-1],[386,1]]) blob(i,108,82,a.dark,s*26,34,.75,s*.6);}
  // 斑紋
  if(type==='tiger'||type==='cat'){
    const stripe=(x,y,x2,y2,w)=>{const mx=(x+x2)/2,my=(y+y2)/2,dx=x2-x,dy=y2-y,L=Math.hypot(dx,dy);
      g.fillStyle=a.dark;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(mx-dy/L*w,my+dx/L*w,x2,y2);g.quadraticCurveTo(mx+dy/L*w*.4,my-dx/L*w*.4,x,y);g.fill();};
    const k=type==='tiger'?1:.55;
    for(const s of [-1,1]){const X=v=>N/2+s*v;
      stripe(X(505),360,X(250),405,30*k);stripe(X(500),455,X(230),490,38*k);stripe(X(495),565,X(270),575,34*k);stripe(X(430),690,X(280),660,28*k);
      stripe(X(190),60,X(70),230,26*k);stripe(X(330),110,X(200),260,22*k);stripe(X(60),40,X(30),215,20*k);}
    stripe(512,30,512,290,32*k);
  }
  // 毛流：由鼻頭向外放射
  const base=g.getImageData(0,0,N,N).data;
  g.lineCap='round';
  for(let i=0;i<15000;i++){
    const x=rnd()*N,y=rnd()*N, k=((y|0)*N+(x|0))*4;
    let dx=x-nx,dy=y-ny;const L=Math.hypot(dx,dy)||1;dx/=L;dy/=L;
    const len=9+rnd()*20*Math.min(1,.35+L/420), v=(rnd()-.45)*95;
    g.strokeStyle=`rgba(${base[k]+v},${base[k+1]+v},${base[k+2]+v},.8)`;g.lineWidth=1+rnd()*2.2;
    g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+dx*len*.5+(rnd()-.5)*5,y+dy*len*.5+(rnd()-.5)*5,x+dx*len,y+dy*len);g.stroke();
  }
  // 鬍鬚點
  if(type!=='pig') for(const s of [-1,1]) for(let r=0;r<3;r++) for(let c=0;c<4;c++){
    g.fillStyle=a.dark;g.beginPath();g.arc(N/2+s*(42+c*24+r*7),ny+58+r*22+c*3,4,0,7);g.fill();}
  // 眼睛與嘴唇處挖空，讓本人眨眼、說話照常呈現
  const hole=(ids,grow,blur)=>{g.save();g.globalCompositeOperation='destination-out';g.shadowColor='#000';g.shadowBlur=blur;g.shadowOffsetX=4000;
    const pts=ids.map(P),cx=pts.reduce((s,q)=>s+q[0],0)/pts.length,cy=pts.reduce((s,q)=>s+q[1],0)/pts.length;
    g.beginPath();pts.forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](cx+(x-cx)*grow-4000,cy+(y-cy)*grow));g.closePath();g.fill();g.restore();};
  const eyes=[[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],[263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]];
  for(const e of eyes){                       // 深色眼線後再挖空眼睛
    g.strokeStyle=a.dark;g.lineWidth=13;g.beginPath();e.map(P).forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](x,y));g.closePath();g.stroke();
    hole(e,1.04,6);
  }
  const lips=[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146];
  g.strokeStyle=a.dark+'99';g.lineWidth=9;g.beginPath();lips.map(P).forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](x,y));g.closePath();g.stroke();
  hole([61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146],.96,10);
  return color;
}

let R=null;
function setup(){
  const cv=document.createElement('canvas'), gl=cv.getContext('webgl',{premultipliedAlpha:true});
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);
    if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));return o;};
  const pr=gl.createProgram();
  gl.attachShader(pr,sh(gl.VERTEX_SHADER,`attribute vec2 pos,uv;attribute float a;varying vec2 v,s;varying float fade;
    void main(){v=uv;s=pos;fade=a;gl_Position=vec4(pos.x*2.-1.,1.-pos.y*2.,0,1);}`));
  gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,`precision mediump float;varying vec2 v,s;varying float fade;
    uniform sampler2D img,fur;uniform vec2 px;uniform float k,mean;
    float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
    void main(){
      vec3 blur=vec3(0.);
      for(int i=0;i<10;i++){float a=float(i)*.628;blur+=texture2D(img,s+vec2(cos(a),sin(a))*px*7.).rgb;}
      float shade=clamp(lum(blur/10.)/mean,.35,1.45);        // 本人臉上的光影
      float detail=lum(texture2D(img,s).rgb)-lum(blur/10.);
      vec4 f=texture2D(fur,v);
      vec3 c=clamp(f.rgb*(.18+.84*shade)+detail*.28,0.,1.);
      float al=f.a*k*fade;
      gl_FragColor=vec4(c*al,al);
    }`));
  gl.linkProgram(pr);gl.useProgram(pr);
  const buf=(data,type=gl.ARRAY_BUFFER)=>{const b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,data,gl.STATIC_DRAW);return b;};
  const attr=(n,size,b)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);const l=gl.getAttribLocation(pr,n);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,size,gl.FLOAT,false,0,0);};
  attr('uv',2,buf(new Float32Array(UV.flat())));
  const edge=new Set(OVAL);
  attr('a',1,buf(new Float32Array(UV.map((_,i)=>edge.has(i)?.25:1))));
  const pb=buf(new Float32Array(UV.length*2));attr('pos',2,pb);
  buf(new Uint16Array(TRIS),gl.ELEMENT_ARRAY_BUFFER);
  const tex=u=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,t);
    for(const q of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,q,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);return t;};
  const video=tex(0), furTex=tex(1);
  gl.uniform1i(gl.getUniformLocation(pr,'img'),0);gl.uniform1i(gl.getUniformLocation(pr,'fur'),1);
  const U=n=>gl.getUniformLocation(pr,n);
  R={cv,gl,pb,video,furTex,type:'',pos:new Float32Array(UV.length*2),k:U('k'),px:U('px'),mean:U('mean'),probe:document.createElement('canvas')};
  R.probe.width=R.probe.height=4;R.pc=R.probe.getContext('2d',{willReadFrequently:true});
}

export function drawFur(ctx,p,type,k){
  if(!ANIMALS[type]||k<=0) return;
  if(!R) setup();
  const {cv,gl,pos}=R, W=ctx.canvas.width,H=ctx.canvas.height;
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  for(let i=0;i<UV.length;i++){pos[i*2]=p[i].x/W;pos[i*2+1]=p[i].y/H;}
  // 臉部平均亮度
  const xs=[p[234].x,p[454].x], ys=[p[10].y,p[152].y];
  R.pc.drawImage(ctx.canvas,Math.min(...xs),Math.min(...ys),Math.abs(xs[1]-xs[0])||1,Math.abs(ys[1]-ys[0])||1,0,0,4,4);
  const d=R.pc.getImageData(0,0,4,4).data;let m=0;for(let i=0;i<d.length;i+=4)m+=(d[i]*.3+d[i+1]*.59+d[i+2]*.11)/16/255;
  gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindBuffer(gl.ARRAY_BUFFER,R.pb);gl.bufferSubData(gl.ARRAY_BUFFER,0,pos);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,R.furTex);
  if(R.type!==type){R.type=type;gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,paintFur(type));}
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,R.video);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ctx.canvas);
  gl.uniform1f(R.k,k);gl.uniform2f(R.px,1/W,1/H);gl.uniform1f(R.mean,clamp(m,.18,.75));
  gl.drawElements(gl.TRIANGLES,TRIS.length,gl.UNSIGNED_SHORT,0);
  ctx.drawImage(cv,0,0);
  // 嘴唇改為深粉色，避免被毛色染得不自然（保留原本的明暗與嘴型）
  ctx.save();ctx.globalCompositeOperation='color';
  soft(ctx,Math.abs(p[454].x-p[234].x)*.015,`rgba(138,88,86,${k*.85})`,c=>{c.beginPath();
    for(const ring of [LIP_OUT,LIP_IN]){ring.forEach((i,n)=>c[n?'lineTo':'moveTo'](p[i].x,p[i].y));c.closePath();}c.fill('evenodd');});
  ctx.restore();
}

// 鬍鬚與舌頭（畫在變形後的最上層）
export function drawExtras(ctx,p,f,type,k){
  const a=ANIMALS[type];if(!a) return;
  const w=f.w, at=(q,x,y)=>add(add(q,f.r,x*w),f.up,y*w);
  if(type==='dog'&&f.mouth>.3){          // 張嘴時吐舌頭
    const top=p[14], len=w*.2*clamp((f.mouth-.3)*2.2,0,1), half=w*.075;
    const end=add(top,f.up,-len), g=ctx.createLinearGradient(top.x,top.y,end.x,end.y);
    g.addColorStop(0,'#8f3548');g.addColorStop(.35,'#e26b80');g.addColorStop(1,'#f39aa6');
    const L=add(top,f.r,-half),Rr=add(top,f.r,half);
    ctx.save();ctx.globalAlpha=k;ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(L.x,L.y);
    ctx.bezierCurveTo(...[add(L,f.up,-len*1.25),add(Rr,f.up,-len*1.25),Rr].flatMap(q=>[q.x,q.y]));ctx.fill();
    ctx.strokeStyle='rgba(150,50,70,.55)';ctx.lineWidth=w*.008;ctx.beginPath();ctx.moveTo(top.x,top.y);
    const e=add(top,f.up,-len*.7);ctx.lineTo(e.x,e.y);ctx.stroke();ctx.restore();
  }
  if(['cat','rabbit','tiger','fox'].includes(type)){
    ctx.save();ctx.lineCap='round';ctx.globalAlpha=k;
    const t=performance.now()/600;
    for(const [i,s] of [[206,-1],[426,1]]) for(let n=0;n<4;n++){
      const o=at(p[i],s*(n%2)*.012,-n*.022+.02), sway=Math.sin(t+n)*.008+f.smile*.03;
      const c=at(o,s*.22,.035-n*.022+sway), e=at(o,s*(.4-n*.025),-.01-n*.06+sway*1.6);
      for(const [col,lw,dy] of [['rgba(40,25,15,.35)',.006,-.004],['rgba(255,252,246,.95)',.004,0]]){
        const q=at(o,0,dy),qc=at(c,0,dy),qe=at(e,0,dy);
        ctx.strokeStyle=col;ctx.lineWidth=Math.max(.8,w*lw);ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.quadraticCurveTo(qc.x,qc.y,qe.x,qe.y);ctx.stroke();
      }
    }
    ctx.restore();
  }
}
export const furColor=type=>ANIMALS[type]&&mix(ANIMALS[type].fur,ANIMALS[type].dark,.05);
