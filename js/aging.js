// 老化效果：在標準臉部 UV 上繪製皺紋、眼袋、法令紋、斑點，再貼合到即時臉部網格
import {UV,TRIS} from './data/facemesh.js';
import {OVAL,soft} from './geom.js';

const N=1024;
const canvas=()=>{const c=document.createElement('canvas');c.width=c.height=N;return c;};
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const P=(i,dx=0,dy=0)=>({x:UV[i][0]*N+dx,y:UV[i][1]*N+dy});

// 一條皺紋：深色溝＋下方亮邊，形成立體凹凸；線條帶不規則抖動
function crease(g,ids,{depth=.6,width=6,dy=0,jit=3,offset=[0,0]}={}){
  const base=ids.map(i=>typeof i==='number'?P(i,offset[0],offset[1]+dy):i), pts=[];
  for(let s=0;s<base.length-1;s++) for(let k=0;k<6;k++){
    const t=k/6;pts.push({x:base[s].x+(base[s+1].x-base[s].x)*t+(rnd()-.5)*jit,y:base[s].y+(base[s+1].y-base[s].y)*t+(rnd()-.5)*jit});}
  pts.push(base[base.length-1]);
  const run=(color,w,blur,oy)=>{                 // 兩端漸細
    for(let i=0;i<pts.length-1;i++){const taper=Math.sin(Math.PI*(i+.5)/(pts.length-1))**.6;
      soft(g,blur,color,c=>{c.lineWidth=Math.max(.6,w*taper);c.lineCap='round';c.beginPath();c.moveTo(pts[i].x,pts[i].y+oy);c.lineTo(pts[i+1].x,pts[i+1].y+oy);c.stroke();});}};
  run(`rgba(0,0,0,${depth*.28})`,width*2.4,width*2.2,-width*.3);
  run(`rgba(0,0,0,${depth*.55})`,width*.55,width*.5,0);
  run(`rgba(255,255,255,${depth*.33})`,width*1.1,width,width*1.15);
}
function shade(g,i,rx,ry,value,alpha,dx=0,dy=0){       // 大面積凹陷或受光
  const q=P(i,dx,dy);g.save();g.translate(q.x,q.y);g.scale(rx,ry);
  const gr=g.createRadialGradient(0,0,0,0,0,1);gr.addColorStop(0,`rgba(${value},${value},${value},${alpha})`);gr.addColorStop(1,`rgba(${value},${value},${value},0)`);
  g.fillStyle=gr;g.beginPath();g.arc(0,0,1,0,7);g.fill();g.restore();
}
function paintDetail(){
  const c=canvas(), g=c.getContext('2d');g.fillStyle='#808080';g.fillRect(0,0,N,N);
  for(const [a,b] of [[50,205],[280,425]]){shade(g,b,85,110,0,.26,0,20);shade(g,a,75,45,255,.14,0,-25);}   // 臉頰凹陷與顴骨
  shade(g,127,70,120,0,.25,35);shade(g,356,70,120,0,.25,-35);                  // 太陽穴
  for(const i of [159,386]){shade(g,i,85,45,0,.22,0,-18);}                       // 眼窩
  // 抬頭紋
  for(const [dy,d,a,b] of [[18,.75,[103,67,109],[10,338,297,332]],[58,.6,[104,69,108],[151,337,299,333]],[96,.45,[105,66],[107,9,336,296,334]]])
    crease(g,[...a,...b],{depth:d,width:6,dy:dy-22,jit:7});
  crease(g,[107,55],{depth:.65,width:5,offset:[8,-4]});crease(g,[336,285],{depth:.65,width:5,offset:[-8,-4]});   // 眉間
  // 眼周：眼袋、淚溝、魚尾紋、眼皮摺
  for(const [lower,corner,side,inner] of [[[33,7,163,144,145,153,154,155,133],33,-1,133],[[263,249,390,373,374,380,381,382,362],263,1,362]]){
    crease(g,lower,{depth:.5,width:4,dy:20});
    crease(g,lower,{depth:.5,width:7,dy:50,jit:4});
    shade(g,lower[4],62,26,255,.09,0,32);shade(g,lower[4],74,30,0,.14,0,58);
    for(const [ex,ey] of [[62,-26],[74,2],[66,30],[46,50]]) crease(g,[P(corner,side*14,ey*.25),P(corner,side*(14+ex*.55),ey*.75),P(corner,side*(14+ex),ey*1.25)],{depth:.6,width:3.5,jit:3});
  }
  for(const ids of [[33,246,161,160,159,158,157],[263,466,388,387,386,385,384]]) crease(g,ids,{depth:.5,width:4,dy:-20});
  // 法令紋、木偶紋、下唇溝
  for(const ids of [[129,203,206,216,212],[358,423,426,436,432]]){crease(g,ids,{depth:1,width:11,jit:2});}
  crease(g,[61,146,194,32],{depth:.7,width:8,offset:[-10,8]});crease(g,[291,375,418,262],{depth:.7,width:8,offset:[10,8]});
  crease(g,[182,83,18,313,406],{depth:.4,width:6,dy:18});
  for(const i of [185,40,39,37,267,269,270,409,91,181,84,314,405,321])          // 唇紋
    crease(g,[P(i,(rnd()-.5)*6,i===91||i>=300&&i<330||i===181||i===84?6:-4),P(i,(rnd()-.5)*14,[91,181,84,314,405,321].includes(i)?40:-36)],{depth:.45,width:2.6});
  // 細紋與毛孔
  for(let i=0;i<2600;i++){const x=rnd()*N,y=rnd()*N,len=6+rnd()*22,a=(rnd()-.5)*(y<380?.5:2.6);
    g.strokeStyle=rnd()<.62?'rgba(0,0,0,.13)':'rgba(255,255,255,.11)';g.lineWidth=1+rnd()*1.6;
    g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+len/2,y+(rnd()-.5)*8,x+len*Math.cos(a),y+len*Math.sin(a));g.stroke();}
  return c;
}
function paintSpots(){                  // 老人斑（透明背景，紅色通道=濃度）
  const c=canvas(), g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,N,N);
  const zones=[[50,120],[280,120],[151,160],[127,70],[356,70],[4,40]];
  for(let i=0;i<150;i++){const [z,r]=zones[i%zones.length], q=P(z,(rnd()-.5)*r*1.6,(rnd()-.5)*r), big=rnd()<.1;
    for(let k=0;k<(big?5:2);k++) soft(g,big?7:3,`rgba(255,0,0,${.18+rnd()*.35})`,x=>{x.beginPath();x.arc(q.x+(rnd()-.5)*10,q.y+(rnd()-.5)*10,(big?6:2)+rnd()*3,0,7);x.fill();});}
  return c;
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
    uniform sampler2D img,detail,spots;uniform vec2 px;uniform float k;
    void main(){
      vec3 c=texture2D(img,s).rgb, blur=vec3(0.);
      for(int i=0;i<8;i++){float a=float(i)*.785;blur+=texture2D(img,s+vec2(cos(a),sin(a))*px*3.).rgb;}
      blur/=8.;
      c+=clamp(c-blur,-.12,.12)*1.1*k;                          // 加強原有膚質紋理
      float d=texture2D(detail,v).r-.502;
      c*=1.+d*1.5*k;                                            // 皺紋與陰影
      c=mix(c,c*vec3(.70,.50,.36),texture2D(spots,v).r*k*k*.7);      // 老人斑
      float l=dot(c,vec3(.3,.59,.11));
      c=mix(c,mix(vec3(l),c,.82)*vec3(1.0,.955,.88),k);         // 膚色偏黃、血色減少
      gl_FragColor=vec4(c*fade,fade);
    }`));
  gl.linkProgram(pr);gl.useProgram(pr);
  const buf=(data,type=gl.ARRAY_BUFFER)=>{const b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,data,gl.STATIC_DRAW);return b;};
  const attr=(n,size,b)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);const l=gl.getAttribLocation(pr,n);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,size,gl.FLOAT,false,0,0);};
  attr('uv',2,buf(new Float32Array(UV.flat())));
  const edge=new Set(OVAL);                       // 臉部邊緣漸淡，避免接縫
  attr('a',1,buf(new Float32Array(UV.map((_,i)=>edge.has(i)?0:1))));
  const pb=buf(new Float32Array(UV.length*2));attr('pos',2,pb);
  buf(new Uint16Array(TRIS),gl.ELEMENT_ARRAY_BUFFER);
  const tex=(u,src)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,t);
    for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    if(src)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);return t;};
  const video=tex(0);tex(1,paintDetail());tex(2,paintSpots());
  ['img','detail','spots'].forEach((n,i)=>gl.uniform1i(gl.getUniformLocation(pr,n),i));
  R={cv,gl,pb,video,pos:new Float32Array(UV.length*2),k:gl.getUniformLocation(pr,'k'),px:gl.getUniformLocation(pr,'px')};
}
export function drawAging(ctx,p,k){
  if(k<=0) return;
  if(!R) setup();
  const {cv,gl,pos}=R, W=ctx.canvas.width,H=ctx.canvas.height;
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  for(let i=0;i<UV.length;i++){pos[i*2]=p[i].x/W;pos[i*2+1]=p[i].y/H;}
  gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindBuffer(gl.ARRAY_BUFFER,R.pb);gl.bufferSubData(gl.ARRAY_BUFFER,0,pos);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,R.video);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ctx.canvas);
  gl.uniform1f(R.k,k);gl.uniform2f(R.px,1/W,1/H);
  gl.drawElements(gl.TRIANGLES,TRIS.length,gl.UNSIGNED_SHORT,0);
  ctx.drawImage(cv,0,0);
}
