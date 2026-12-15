// 畫風濾鏡：套在「最後合成畫面」上，人物、飾品、毛髮一起處理，看起來是同一張圖
// shape=五官變形、smooth=磨皮、shine=眼神光、fx=著色器參數、ai=AI 寫實生成用的畫風描述
export const STYLES={
  none:{n:'原本',fx:{}},
  star:{n:'明星大片 (Be A Star)',smooth:75,fx:{bloom:.22,sat:.95,contrast:1.18,warm:.25,vig:.55,grain:.03},
    ai:'好萊塢時尚雜誌明星大片（Be A Star）：專業棚拍光線、精緻妝髮、電影感色調、淺景深'},
  cg3d:{n:'3D卡通 (3D Cartoon)',smooth:100,shine:1,fx:{paint:.92,sat:1.25,contrast:1.06,bloom:.12,warm:.32,rim:.22},
    ai:'高品質 3D 動畫電影角色（3D Cartoon）：大而有神的眼睛、柔滑皮膚、立體光影與柔和輪廓光'},
  fantasy:{n:'奇幻頭像 (Fantasy Avatar)',smooth:85,shine:1,fx:{paint:.5,sat:1.22,contrast:1.16,bloom:.22,duo:.82,sparkle:.55,vig:.5},
    ai:'奇幻史詩插畫頭像（Fantasy Avatar）：魔法光暈、華麗服飾、藍紫色氛圍光、漂浮光點'},
  sketch:{n:'鉛筆素描 (Pencil Sketch)',smooth:20,fx:{sketch:1},ai:'細膩的鉛筆素描肖像（Pencil Sketch）：清楚的線條與明暗層次、純白紙張紋理、黑白'},
  handdrawn:{n:'手繪動畫 (吉卜力風)',smooth:100,shine:1,fx:{paint:1,levels:7,sat:1.05,lift:.1,edge:.55,warm:.3,paper:.5},
    ai:'日式手繪動畫電影風格（吉卜力風）：水彩背景、溫暖自然光、簡潔柔和的線條與平塗上色'},
  kpop:{n:'K-Pop 獵魔動畫',smooth:100,shine:1,fx:{paint:.85,levels:5,sat:1.3,contrast:1.14,edge:.5,rim:.55,duo:.45,bloom:.12},
    ai:'時尚動作動畫電影風格的韓流偶像（K-Pop Demon Hunters）：銳利精緻五官、霓虹紫紅與青藍輪廓光、舞台氛圍'},
  classic:{n:'經典3D動畫 (Classic 3D)',smooth:100,shine:1,fx:{paint:.95,sat:1.2,lift:.08,bloom:.12,warm:.58},
    ai:'經典童話 3D 動畫電影角色（Classic Cartoon 3D）：大眼、小鼻、圓潤柔和的臉、溫暖夢幻光線'},
  toon2d:{n:'2D卡通 (2D Cartoon)',smooth:100,fx:{paint:1,levels:4,sat:1.32,edge:.9,lift:.06},
    ai:'2D 向量卡通插畫（2D Cartoon）：粗黑輪廓線、平塗色塊、簡潔明快'},
  painting:{n:'美顏油畫 (Beauty Painting)',smooth:85,shine:1,fx:{paint:1,sat:1.14,contrast:1.08,warm:.42,paper:.85,vig:.35,bloom:.1},
    ai:'唯美古典油畫肖像（Beauty Painting）：細膩筆觸、柔亮膚質與光影、畫布質感'},
  hero:{n:'超級英雄 (漫威風)',smooth:40,fx:{paint:.6,levels:5,sat:1.15,contrast:1.35,edge:.9,halftone:1,rim:.7,vig:.45},
    ai:'美式超級英雄漫畫與電影海報風格：強烈明暗對比、原創英雄戰衣、戲劇性光線（不使用任何既有角色或標誌）'}
};
export const styleNames=Object.fromEntries(Object.entries(STYLES).map(([k,v])=>[k,v.n]));

const KEYS=['paint','levels','edge','sat','contrast','lift','warm','bloom','vig','grain','duo','rim','sparkle','sketch','halftone','paper'];
let R=null;
function setup(){
  const canvas=document.createElement('canvas'), gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,premultipliedAlpha:false});
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);
    if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));return o;};
  const pr=gl.createProgram();
  gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0,1);}'));
  gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,`precision highp float;varying vec2 v;uniform sampler2D img;
  uniform vec2 res;uniform float amt,time,trans;${KEYS.map(k=>`uniform float ${k};`).join('')}
  uniform vec3 muS,sdS,muR,sdR;
  float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  vec3 tex(vec2 o){return texture2D(img,v+o/res).rgb;}
  // Kuwahara：取四個象限中變化最小者，得到筆刷般的色塊
  vec3 kuwahara(float st){
    vec3 best=vec3(0.);float bv=1e9;
    for(int q=0;q<4;q++){
      vec2 dir=vec2(q==1||q==3?1.:-1.,q>=2?1.:-1.)*st;
      vec3 s=vec3(0.),s2=vec3(0.);
      for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec3 c=tex(vec2(float(i),float(j))*dir);s+=c;s2+=c*c;}
      s/=16.;float var=dot(s2/16.-s*s,vec3(1.));
      if(var<bv){bv=var;best=s;}
    }
    return best;
  }
  // 雙邊濾波：抹平膚色但保留輪廓，動畫上色用（比直接切色階乾淨）
  vec3 bilateral(float st){
    vec3 c=tex(vec2(0.)),s=c;float tw=1.;
    for(int i=0;i<40;i++){float a=float(i)*2.39996,d=sqrt(float(i)+.5)*st;
      vec3 q=tex(vec2(cos(a),sin(a))*d);float w=exp(-dot(q-c,q-c)*22.);s+=q*w;tw+=w;}
    return s/tw;
  }
  vec3 blurred(float r){vec3 s=vec3(0.);for(int i=0;i<20;i++){float a=float(i)*2.39996,d=sqrt(float(i)+.5)/4.5*r;s+=tex(vec2(cos(a),sin(a))*d);}return s/20.;}
  void main(){
    vec4 src=texture2D(img,v);vec3 o=src.rgb;
    float unit=clamp(res.y/720.,.8,1.15);   // 高解析畫面不放大筆刷半徑，避免整張糊掉
    vec3 c=o;
    if(trans>0.) c=clamp((c-muS)*clamp(sdR/max(sdS,vec3(.04)),.5,2.2)+muR,0.,1.)*trans+o*(1.-trans);
    vec3 adj=c-o;
    if(paint>0.) c=mix(c,(levels>0.?bilateral(1.9*unit):mix(kuwahara(.8*unit),bilateral(1.4*unit),.5))+adj,paint);
    if(levels>0.){float l=lum(c),x=l*levels,q=(floor(x)+smoothstep(.25,.75,fract(x)))/levels;
      c*=mix(1.,clamp(q/max(l,.04),.8,1.25),.7);}
    c=mix(vec3(lum(c)),c,sat>0.?sat:1.);
    c=(c-.5)*(contrast>0.?contrast:1.)+.5;
    c+=lift*(1.-c);
    c*=mix(vec3(1.),vec3(1.07,1.0,.92),warm);
    if(duo>0.){float l=lum(c);c=mix(c,c*mix(vec3(.62,.70,1.35),vec3(1.22,.93,1.05),smoothstep(.1,.85,l)),duo*.75);}
    if(bloom>0.){vec3 b=blurred(14.*unit);c=1.-(1.-clamp(c,0.,1.))*(1.-max(b-.45,0.)*bloom*1.5);c=mix(c,max(c,b),bloom*.18);}
    float gx=lum(tex(vec2(1.6,0.)*unit))-lum(tex(vec2(-1.6,0.)*unit)), gy=lum(tex(vec2(0.,1.6)*unit))-lum(tex(vec2(0.,-1.6)*unit));
    float e=length(vec2(gx,gy));
    if(rim>0.){float g2=lum(tex(vec2(7.,0.)*unit))-lum(tex(vec2(-7.,0.)*unit));
      c+=vec3(1.,.25,.75)*smoothstep(.12,.45,g2)*rim*.45+vec3(.2,.85,1.)*smoothstep(.12,.45,-g2)*rim*.45;}
    if(edge>0.) c=mix(c,vec3(.10,.06,.09),smoothstep(.10,.30,e)*edge*.8);
    if(halftone>0.){vec2 q=mat2(.707,-.707,.707,.707)*(v*res)/(5.*unit);float dot_=length(fract(q)-.5);
      float shade=1.-smoothstep(.15,.55,lum(c));c*=1.-halftone*.45*step(dot_,shade*.55);}
    if(sketch>0.){
      float g=lum(o), bl=0.;
      for(int i=0;i<24;i++){float a=float(i)*2.39996,d=sqrt(float(i)+.5)*1.5*unit;bl+=lum(tex(vec2(cos(a),sin(a))*d));}
      bl/=24.;
      float line=clamp((g+.035)/(bl+.035),0.,1.);line=pow(line,5.);
      float hatch=step(.5,fract((v.x*res.x+v.y*res.y)/(4.*unit)+hash(floor(v*res/3.))*.6));
      float tone=1.-(1.-smoothstep(.05,.62,g))*(.34+.3*hatch);
      float grainP=hash(floor(v*res))*.09;
      vec3 pencil=vec3(clamp(line*tone*.97+.02-grainP*(1.-g),0.,1.))*vec3(.98,.97,.94);
      c=mix(c,pencil,sketch);
    }
    if(paper>0.){vec2 q=floor(v*res/(2.*unit));c*=1.+((hash(q)-.5)*.07+sin(v.x*res.x*1.3/unit)*sin(v.y*res.y*1.3/unit)*.025)*paper;}
    if(sparkle>0.){vec2 g=v*res/(46.*unit);g.y+=time*.35;vec2 id=floor(g),f=fract(g)-.5;
      float h=hash(id);if(h>.86){vec2 off=vec2(hash(id+3.)-.5,hash(id+7.)-.5)*.6;vec2 d=f-off;
        float star=max(0.,1.-length(d)*9.)+max(0.,1.-abs(d.x)*40.)*max(0.,1.-abs(d.y)*4.)+max(0.,1.-abs(d.y)*40.)*max(0.,1.-abs(d.x)*4.);
        c+=vec3(.9,.85,1.)*star*(.55+.45*sin(time*4.+h*40.))*sparkle;}}
    if(vig>0.){vec2 d=(v-.5)*vec2(1.,.9);c*=1.-vig*smoothstep(.28,.75,length(d));}
    if(grain>0.) c+=(hash(v*res+time)-.5)*grain;
    gl_FragColor=vec4(mix(o,clamp(c,0.,1.),amt),src.a);
  }`));
  gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS)) throw new Error('畫風著色器連結失敗');
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(pr,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const U={};for(const n of ['res','amt','time','trans','muS','sdS','muR','sdR',...KEYS]) U[n]=gl.getUniformLocation(pr,n);
  R={canvas,gl,U};
}

// 圖片的顏色平均與標準差（色調轉移用）
const probe=document.createElement('canvas');probe.width=probe.height=48;
const pc=probe.getContext('2d',{willReadFrequently:true});
export function colorStats(source){
  pc.clearRect(0,0,48,48);pc.drawImage(source,0,0,48,48);const d=pc.getImageData(0,0,48,48).data;
  const mu=[0,0,0],sd=[0,0,0];let n=0;
  for(let i=0;i<d.length;i+=4){if(d[i+3]<128) continue;n++;for(let c=0;c<3;c++){mu[c]+=d[i+c]/255;sd[c]+=(d[i+c]/255)**2;}}
  for(let c=0;c<3;c++){mu[c]/=n||1;sd[c]=Math.sqrt(Math.max(0,sd[c]/(n||1)-mu[c]**2));}
  return {mu,sd};
}

// 回傳套好畫風的畫布；不需處理時回傳原畫布
let live=null, frames=0;
export function applyStyle(source,style,amount,tone,toneAmt){
  const s=STYLES[style]||STYLES.none, hasTone=!!tone&&toneAmt>0;
  if(style==='none'&&!hasTone) return source;
  if(!R) setup();
  const {canvas,gl,U}=R, W=source.width,H=source.height;
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
  gl.viewport(0,0,W,H);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  gl.uniform2f(U.res,W,H);gl.uniform1f(U.time,(performance.now()/1000)%100);
  gl.uniform1f(U.amt,style==='none'?1:Math.max(.0,amount));
  for(const k of KEYS) gl.uniform1f(U[k],s.fx[k]||0);
  gl.uniform1f(U.trans,hasTone?toneAmt:0);
  if(hasTone){
    if(!live||frames++%10===0) live=colorStats(source);
    gl.uniform3fv(U.muS,live.mu);gl.uniform3fv(U.sdS,live.sd);gl.uniform3fv(U.muR,tone.mu);gl.uniform3fv(U.sdR,tone.sd);
  }
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  return canvas;
}
