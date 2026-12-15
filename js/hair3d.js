// 3D 髮型：上萬根髮絲幾何＋髮絲光澤著色（程式產生的原創髮型；單位：臉寬 = 1）
import * as THREE from '../vendor/three/three.module.js';
const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);

// 頭皮橢球（依臉部特徵點量測值：額頭前緣 z≈0.5、耳朵 x≈±0.5）
export const C=V3(0,.22,-.07), R=V3(.56,.79,.66);
const onSkull=(dir,lift=1)=>V3(dir.x*R.x,dir.y*R.y,dir.z*R.z).multiplyScalar(lift).add(C);
const normalAt=p=>V3((p.x-C.x)/(R.x*R.x),(p.y-C.y)/(R.y*R.y),(p.z-C.z)/(R.z*R.z)).normalize();
// 髮際線：前額高、鬢角中、後腦低
function hairline(z){
  if(z>.40) return .74;
  if(z>.05) return .36+(z-.05)/.35*.38;
  if(z>-.30) return -.18+(z+.30)/.35*.54;
  return -.18;
}
let seed=1;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const jit=a=>(rnd()-.5)*2*a;

function roots(n,keep=()=>true){          // 均勻分布在頭皮上的髮根
  const out=[];
  for(let i=0;out.length<n&&i<n*4;i++){
    const y=1-2*((i*.7548776662+.13)%1), a=((i*.5698402909)%1)*Math.PI*2+jit(.05), r=Math.sqrt(1-y*y);
    const p=onSkull(V3(Math.cos(a)*r,y,Math.sin(a)*r),1.01);
    if(p.y>hairline(p.z)+jit(.025)&&keep(p)) out.push(p);
  }
  return out;
}
// 讓髮絲留在頭皮外側
function collide(p,lift){
  const d=V3((p.x-C.x)/R.x,(p.y-C.y)/R.y,(p.z-C.z)/R.z), l=d.length();
  if(l<lift&&p.y>-.35){d.multiplyScalar(lift/l);p.set(C.x+d.x*R.x,C.y+d.y*R.y,C.z+d.z*R.z);}
}

// ---------- 各髮型的導引髮束 ----------
function flowing(p0,o){                    // 依重力與分線生長
  const p=p0.clone(), pts=[p.clone()], side=Math.sign(p.x-o.part)||1;
  const lift=1.015+rnd()*o.volume;
  let dir=V3(side*o.out,o.up,o.back);
  if(p.z<-.2) dir=V3(side*.15,-1,-.2);
  const n=normalAt(p);dir.addScaledVector(n,-dir.dot(n)).normalize();
  const length=o.length*(1+jit(o.ragged));
  for(let i=0,len=0;i<60&&len<length&&p.y>o.end+jit(.03);i++){
    const step=.05;
    dir.y-=o.gravity;dir.normalize();p.addScaledVector(dir,step);len+=step;
    collide(p,lift);
    if(p.y<.66&&p.y>-.75&&p.z>.02&&Math.abs(p.x)<.53){p.x=side*.53;dir.x=side*.1;}   // 不遮住臉
    if(o.curl&&p.y<.45){p.x+=Math.sin(len*o.freq+o.phase)*o.curl*side;p.z+=Math.cos(len*o.freq+o.phase)*o.curl;}
    if(o.inward&&p.y<o.end+.22){p.x-=side*.012;}
    pts.push(p.clone());
  }
  return pts;
}
function bangsGuide(p0,kind){             // 瀏海
  const p=p0.clone(), pts=[p.clone()];
  const endY=(kind==='air'?.40:.37)+jit(.025);
  let dir=kind==='side'?V3(.75,-.55,.35):V3(p.x*.25,-.55,.75);
  for(let i=0;i<40&&p.y>endY;i++){
    dir.y-=.16;dir.normalize();p.addScaledVector(dir,.045);
    const d=V3((p.x-C.x)/R.x,(p.y-C.y)/R.y,(p.z-C.z)/R.z);d.multiplyScalar((1.035+(i<6?i*.004:.022))/d.length());
    p.set(C.x+d.x*R.x,C.y+d.y*R.y,C.z+d.z*R.z);
    if(kind==='side') p.y-=Math.max(0,p.x)*.012;
    pts.push(p.clone());
  }
  return pts;
}
function toTie(p0,tie){                    // 沿頭皮梳向髮束點
  const p=p0.clone(), pts=[p.clone()], lift=1.012+rnd()*.03;
  for(let i=0;i<50&&p.distanceTo(tie)>.09;i++){
    p.add(tie.clone().sub(p).normalize().multiplyScalar(.06));collide(p,lift);pts.push(p.clone());}
  pts.push(tie.clone().add(V3(jit(.03),jit(.03),jit(.03))));return pts;
}
function spray(start,dir,length,gravity,curl=0){
  const p=start.clone(), pts=[p.clone()], d=dir.clone().normalize(), ph=rnd()*6;
  const steps=Math.max(3,Math.round(length/.045));
  for(let i=0;i<steps;i++){d.y-=gravity;d.normalize();p.addScaledVector(d,length/steps);
    const q=p.clone();if(curl){q.x+=Math.sin(i*1.9+ph)*curl;q.y+=Math.cos(i*2.3+ph)*curl;q.z+=Math.sin(i*1.7+ph*2)*curl;}pts.push(q);}
  return pts;
}

const BASE={part:0,out:1,up:-.25,back:-.35,gravity:.11,volume:.06,ragged:.08,end:-2,length:3};
// 回傳 [導引髮束陣列, 每束髮絲數, 束內散開半徑, 髮絲寬度]
function guides(style){
  const flow=(n,o,keep)=>roots(n,keep).map(p=>flowing(p,{...BASE,...o,phase:(Math.round((p.x+1)*9)+Math.round((p.z+1)*7))*1.3}));
  switch(style){
    case 'buzz': return [roots(2200).map(p=>spray(p,normalAt(p).add(V3(0,-.4,.2)),.035,0)),5,.03,.004];
    case 'short':return [flow(650,{part:-.14,length:.36,gravity:.14,volume:.09,out:.7,up:0,back:.15,end:.08,ragged:.25}),14,.03,.0052];
    case 'side': return [flow(650,{part:-.24,length:.55,gravity:.07,volume:.11,out:.8,up:.45,back:-.8,end:.05,ragged:.12}),15,.022,.0048];
    case 'bob':  return [flow(560,{end:-.46,volume:.10,inward:true,ragged:.03}),18,.03,.0055];
    case 'long': return [flow(560,{end:-1.35,gravity:.14,volume:.08,ragged:.1}),16,.032,.0058];
    case 'wave': return [flow(520,{end:-1.2,gravity:.11,volume:.13,curl:.022,freq:17,ragged:.12}),16,.042,.0058];
    case 'pony':{const tie=V3(.12,.92,-.55), top=roots(560).map(p=>toTie(p,tie));
      for(let i=0;i<150;i++){const s=tie.clone().add(V3(jit(.07),jit(.06),jit(.07)));
        top.push(spray(s,V3(.55+jit(.22),.35+jit(.15),-.45+jit(.2)),1.25+jit(.2),.13));}
      return [top,14,.028,.0054];}
    case 'bun':{const tie=V3(0,1.02,-.38), all=roots(620).map(p=>toTie(p,tie));
      for(let i=0;i<190;i++){const axis=V3(jit(1),jit(1),jit(1)).normalize(), u=V3(jit(1),jit(1),jit(1)).cross(axis).normalize(), w=axis.clone().cross(u), r=.19+jit(.025);
        all.push(Array.from({length:16},(_,k)=>{const a=k*.3;return tie.clone().add(V3(0,.1,0)).addScaledVector(u,Math.cos(a)*r).addScaledVector(w,Math.sin(a)*r*.9);}));}
      return [all,12,.022,.0052];}
    case 'afro': return [roots(900).map(p=>spray(p,normalAt(p).add(V3(jit(.5),jit(.5),jit(.5))),.30+jit(.08),.02,.035)),14,.05,.0042];
    case 'mohawk':{const ridge=roots(600,p=>Math.abs(p.x)<.13&&p.y>.45).map(p=>spray(p,normalAt(p).add(V3(jit(.12),.5,-.25+jit(.1))),.34+jit(.09),.02));
      return [ridge.concat(roots(900,p=>Math.abs(p.x)>.14).map(p=>spray(p,normalAt(p).add(V3(0,-.5,0)),.025,0))),12,.02,.0042];}
    default: return null;
  }
}
function bangGuides(kind){
  if(kind==='none') return [];
  const n={full:90,side:80,air:30}[kind];
  return Array.from({length:n},(_,i)=>{
    const x=kind==='side'?-.34+i/n*.55:-.36+i/n*.72+jit(.01), y=.80+jit(.05);
    const t=1-(x/R.x)**2-((y-C.y)/R.y)**2;
    return bangsGuide(V3(x,y,C.z+R.z*Math.sqrt(Math.max(.02,t))*1.02),kind);
  });
}

// 髮絲展開成細帶狀三角形
function strandGeometry(list){
  const pos=[],tan=[],nor=[],info=[],idx=[];
  for(const [gs,children,spread,width] of list){
    for(const g of gs){
      if(g.length<2) continue;
      const clumpShade=rnd();
      for(let c=0;c<children;c++){
        const off=V3(jit(spread),jit(spread*.5),jit(spread)), shade=clumpShade*.45+rnd()*.55, grey=rnd();
        const cut=Math.max(2,Math.round(g.length*(1-rnd()*.18))), w=width*(.7+rnd()*.6), depth=rnd();
        const base=pos.length/3;
        for(let i=0;i<cut;i++){
          const u=i/(cut-1), a=g[Math.max(0,i-1)], b=g[Math.min(g.length-1,i+1)];
          const t=b.clone().sub(a).normalize(), p=g[i].clone().addScaledVector(off,1-u*.55), n=normalAt(g[i]);
          p.addScaledVector(n,depth*.014);
          let s=t.clone().cross(n);if(s.lengthSq()<1e-4) s=t.clone().cross(V3(0,0,1));
          s.normalize().multiplyScalar(w*(1-u*u*.85)*.5);
          for(const k of [-1,1]){pos.push(p.x+s.x*k,p.y+s.y*k,p.z+s.z*k);tan.push(t.x,t.y,t.z);nor.push(n.x,n.y,n.z);info.push(shade,u,grey,depth);}
          if(i){const q=base+i*2;idx.push(q-2,q-1,q,q,q-1,q+1);}
        }
      }
    }
  }
  const geo=new THREE.BufferGeometry(), F=(a,n)=>new THREE.Float32BufferAttribute(a,n);
  geo.setAttribute('position',F(pos,3));geo.setAttribute('tangent3',F(tan,3));geo.setAttribute('normal',F(nor,3));geo.setAttribute('info',F(info,4));
  geo.setIndex(idx);return geo;
}

export const uniforms={uColor:{value:V3(.23,.17,.13)},uGrey:{value:0},uCut:{value:-9},uHat:{value:9},uLight:{value:V3(1,1,1)}};
const COMMON=`uniform vec3 uColor,uLight;uniform float uGrey,uCut,uHat;varying vec3 vT,vN,vP,vE;varying vec4 vI;`;
const strandMat=()=>new THREE.ShaderMaterial({uniforms,side:THREE.DoubleSide,
  vertexShader:COMMON+`attribute vec3 tangent3;attribute vec4 info;
    void main(){vP=position;vI=info;vT=normalize(mat3(modelMatrix)*tangent3);vN=normalize(mat3(modelMatrix)*normal);
      gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
  fragmentShader:COMMON+`
    float lobe(vec3 T,vec3 H,float e){float d=dot(T,H);return pow(sqrt(max(0.,1.-d*d)),e);}
    void main(){
      if(vP.y<uCut||vP.y>uHat) discard;
      vec3 T=normalize(vT),N=normalize(vN),L=normalize(vec3(-.45,.75,.6)),H=normalize(L+vec3(0.,0.,1.));
      vec3 col=uColor*(.78+vI.x*.85);
      if(vI.z<uGrey) col=vec3(.78,.77,.75)*(.75+vI.x*.35);
      float wrap=clamp(dot(N,L)*.55+.45,0.,1.), dl=dot(T,L);
      float ao=mix(.55,1.,vI.w)*mix(.7,1.,smoothstep(0.,.25,vI.y));
      vec3 c=col*(.30+.85*sqrt(max(0.,1.-dl*dl))*wrap);
      c+=vec3(.24)*lobe(normalize(T+N*(-.12+vI.x*.12)),H,90.)*wrap;
      c+=(col*.9+.03)*lobe(normalize(T+N*(.14+vI.x*.1)),H,18.)*.45*wrap;
      gl_FragColor=vec4(c*ao*uLight,1.);
    }`});
// 髮根底層，避免露出頭皮縫隙
const shellMat=()=>new THREE.ShaderMaterial({uniforms,side:THREE.DoubleSide,
  vertexShader:COMMON+`void main(){vP=position;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
  fragmentShader:COMMON+`
    float line(float z){if(z>.40)return .74;if(z>.05)return .36+(z-.05)/.35*.38;if(z>-.30)return -.18+(z+.30)/.35*.54;return -.18;}
    void main(){
      float n=fract(sin(dot(floor(vP.xy*230.),vec2(12.9898,78.233)))*43758.5453);
      if(vP.y<line(vP.z)+.035+n*.05||vP.y<uCut||vP.y>uHat) discard;
      vec3 col=mix(uColor,vec3(.72),uGrey*.8);
      float l=clamp(dot(normalize(vN),normalize(vec3(-.45,.75,.6)))*.5+.5,0.,1.);
      gl_FragColor=vec4(col*(.25+.55*l)*(.75+n*.45)*uLight,1.);
    }`});

export function buildHair(style,bangs){
  seed=12345;
  const g=guides(style), group=new THREE.Group();
  if(!g) return group;
  const list=[g];
  if(bangs!=='none'&&!['buzz','mohawk','afro'].includes(style)) list.push([bangGuides(bangs),bangs==='air'?7:14,bangs==='air'?.012:.022,.0036]);
  const strands=new THREE.Mesh(strandGeometry(list),strandMat());strands.frustumCulled=false;
  group.add(strands);
  if(style!=='buzz'&&style!=='mohawk'){
    const s=new THREE.SphereGeometry(1,64,48), p=s.attributes.position, nn=s.attributes.normal;
    for(let i=0;i<p.count;i++){const q=onSkull(V3(p.getX(i),p.getY(i),p.getZ(i)),1.004), n=normalAt(q);p.setXYZ(i,q.x,q.y,q.z);nn.setXYZ(i,n.x,n.y,n.z);}
    const shell=new THREE.Mesh(s,shellMat());shell.frustumCulled=false;group.add(shell);
  }
  return group;
}
