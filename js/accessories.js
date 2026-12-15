// 飾品：3D 立體繪製（材質反光、轉頭透視、被頭部遮擋、在臉上投影）
import * as THREE from '../vendor/three/three.module.js';
import {S} from './state.js';
import {OVAL,path,clamp,faceFrame} from './geom.js';
import {UV,TRIS} from './data/facemesh.js';
import {buildGlasses,buildEarring,buildHeadwear,makeEnvironment} from './models3d.js';
import {buildHair,uniforms as hairU} from './hair3d.js';
import {buildEar,buildNose,EAR_POS} from './fur3d.js';
import {usesWig,baseHairColor,whiteness} from './hair.js';

export const GLASSES={none:'不戴',round:'金屬圓框',square:'膠框方形',sun:'墨鏡',cat:'貓眼框',heart:'愛心鏡'};
export const EARRINGS={none:'不戴',stud:'珍珠耳釘',hoop:'金色圈環',drop:'水晶垂墜',tassel:'流蘇'};
export const HEADWEAR={none:'不戴',bow:'緞帶蝴蝶結',flower:'花圈',crown:'皇冠',band:'珍珠髮箍',cap:'棒球帽',santa:'聖誕帽'};

let R=null;
function setup(){
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
  renderer.setClearColor(0,0);
  const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-1,1,1,-1,1,6000);
  camera.position.z=3000;
  scene.environment=makeEnvironment(renderer);
  const hemi=new THREE.HemisphereLight(0xffffff,0x5a4a44,.7), sun=new THREE.DirectionalLight(0xfff4e6,1.6);
  sun.position.set(-.5,.8,1);scene.add(hemi,sun);
  // 隱形遮擋物：只寫深度，讓鏡腳、耳環、花圈能藏到頭後面
  const ghost=new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.DoubleSide});
  const head=new THREE.Group();head.matrixAutoUpdate=false;scene.add(head);
  const skull=new THREE.Mesh(new THREE.SphereGeometry(1,32,24),ghost);
  skull.scale.set(.50,.74,.60);skull.position.set(0,.20,-.09);skull.renderOrder=-2;head.add(skull);
  const neck=new THREE.Mesh(new THREE.CylinderGeometry(.33,.36,.9,24),ghost);   // 脖子遮擋後方頭髮
  neck.position.set(0,-.85,-.05);neck.renderOrder=-2;head.add(neck);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(UV.length*3),3));geo.setIndex(TRIS);
  const face=new THREE.Mesh(geo,ghost);face.renderOrder=-2;face.frustumCulled=false;head.add(face);
  R={renderer,scene,camera,head,face,hemi,sun,cache:new Map(),ears:[new THREE.Group(),new THREE.Group()],swing:[{a:0,v:0,x:null},{a:0,v:0,x:null}]};
  scene.add(...R.ears);
  return R;
}
// 只建立一次模型，之後切換顯示
function item(parent,key,make){
  let m=R.cache.get(key);
  if(!m){m=make();R.cache.set(key,m);}
  if(m.parent!==parent) parent.add(m);
  m.visible=true;return m;
}
const probe=document.createElement('canvas');probe.width=probe.height=8;
const pctx=probe.getContext('2d',{willReadFrequently:true});
function matchLight(ctx){          // 依鏡頭畫面亮度調整燈光
  pctx.drawImage(ctx.canvas,0,0,8,8);const d=pctx.getImageData(0,0,8,8).data;
  let l=0;for(let i=0;i<d.length;i+=4)l+=d[i]*.3+d[i+1]*.59+d[i+2]*.11;
  const k=clamp(l/64/140,.45,1.25);R.sun.intensity=1.6*k;R.hemi.intensity=.7*k;R.scene.environmentIntensity=.9*k;
  // 髮色跟著環境光的亮度與色溫
  let c=[0,0,0];for(let i=0;i<d.length;i+=4)for(let j=0;j<3;j++)c[j]+=d[i+j]/64;
  const avg=(c[0]+c[1]+c[2])/3||1;
  hairU.uLight.value.set(...c.map(v=>clamp(1+(v/avg-1)*.6,.8,1.2)*clamp(k*.45+.6,.75,1.15)));
}
let hairKey='',hairModel=null;
function wig(head){
  const key=S.hair+'|'+S.bangs;
  if(key!==hairKey){             // 換髮型時釋放舊模型記憶體
    hairModel?.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});hairModel?.removeFromParent();
    hairModel=buildHair(S.hair,S.bangs);head.add(hairModel);hairKey=key;
  }
  const n=parseInt(baseHairColor().slice(1),16);
  hairU.uColor.value.set((n>>16)/255,(n>>8&255)/255,(n&255)/255);
  hairU.uGrey.value=whiteness()*.85;
  hairU.uCut.value=S.hairLen>=100?-9:-1.45+(100-S.hairLen)/80*1.85;
  hairU.uHat.value={cap:.60,santa:.66}[S.headwear]??9;
  const k=.55+.45*S.hairSize/100;          // 蓬鬆度
  hairModel.scale.setScalar(k);hairModel.position.set(0,.45*(1-k),-.07*(1-k));
  hairModel.visible=true;
}

export function drawAccessories(ctx,p){
  const hasWig=usesWig();
  if(!hasWig&&S.avatar==='none'&&S.glasses==='none'&&S.earring==='none'&&S.headwear==='none') return;
  R??=setup();
  const W=ctx.canvas.width,H=ctx.canvas.height, {renderer,camera,head}=R;
  if(R.w!==W||R.h!==H){R.w=W;R.h=H;renderer.setSize(W*1.5,H*1.5,false);
    Object.assign(camera,{left:-W/2,right:W/2,top:H/2,bottom:-H/2});camera.updateProjectionMatrix();}
  // 由 3D 特徵點建立頭部座標（以臉寬為 1）
  const V=i=>new THREE.Vector3(p[i].x-W/2,H/2-p[i].y,-p[i].z);
  const L=V(234),Rr=V(454),O=L.clone().add(Rr).multiplyScalar(.5);
  const X=Rr.clone().sub(L), fw=X.length();X.normalize();
  const Y=V(10).sub(V(152));Y.addScaledVector(X,-Y.dot(X)).normalize();
  const Z=new THREE.Vector3().crossVectors(X,Y);
  head.matrix.makeBasis(X,Y,Z).scale(new THREE.Vector3(fw,fw,fw)).setPosition(O);
  const local=i=>{const d=V(i).sub(O);return new THREE.Vector3(d.dot(X),d.dot(Y),d.dot(Z)).divideScalar(fw);};
  const pos=R.face.geometry.attributes.position;
  for(let i=0;i<UV.length;i++){const q=local(i);pos.setXYZ(i,q.x,q.y,q.z);}
  pos.needsUpdate=true;
  for(const m of R.cache.values()) m.visible=false;
  if(hairModel) hairModel.visible=false;

  if(S.glasses!=='none'){
    const g=item(head,'g:'+S.glasses,()=>buildGlasses(S.glasses));
    const a=local(33).add(local(133)).multiplyScalar(.5), b=local(263).add(local(362)).multiplyScalar(.5);
    const c=a.clone().add(b).multiplyScalar(.5), d=a.distanceTo(b);
    const s=clamp(d/.46,.85,1.15);
    g.position.set(c.x,c.y-.012,Math.max(c.z,local(168).z-.04)+.085);g.scale.setScalar(s);
  }
  if(S.earring!=='none'){
    const yaw=Math.atan2(Z.x,Z.z), roll=Math.atan2(X.y,X.x);
    [[177,-1],[401,1]].forEach(([i,side],n)=>{
      const q=local(i);q.x+=side*.055;q.y-=.035;q.z-=.07;
      const w=q.applyMatrix4(head.matrix), g=R.ears[n], sw=R.swing[n];
      if(sw.x!==null) sw.v+=clamp((w.x-sw.x)/fw,-.2,.2)*.9;            // 擺動物理
      sw.x=w.x;sw.v+=-sw.a*.16;sw.v*=.9;sw.a=clamp(sw.a+sw.v,-.7,.7);
      g.position.copy(w);g.scale.setScalar(fw);
      g.rotation.set(0,yaw,S.earring==='stud'?roll:sw.a+roll*.15);
      item(g,`e${n}:${S.earring}`,()=>buildEarring(S.earring));
    });
  }
  if(S.headwear!=='none') item(head,'h:'+S.headwear,()=>buildHeadwear(S.headwear));
  if(S.avatar!=='none'){                     // 動物耳朵與鼻子：隨挑眉抖動
    const type=S.avatar, [ex,ey,ez]=EAR_POS[type], lift=faceFrame(p).brow, t=performance.now()/1000;
    const twitch=Math.sin(t*1.7)>.93?Math.sin(t*26)*.07:0;
    [-1,1].forEach((side,n)=>{
      const g=item(head,`ear${n}:${type}`,()=>buildEar(type));
      g.position.set(side*ex,ey,ez);
      g.rotation.set(type==='dog'?0:-.12-lift*.12,side*.18,type==='dog'?side*(.22+Math.max(0,lift)*.25)+twitch:-side*(type==='rabbit'?.16:.34)-side*lift*.1+twitch*side);
    });
    const nose=item(head,'nose:'+type,()=>buildNose(type)), tip=local(4);
    nose.position.set(tip.x,tip.y+(type==='pig'?.01:.005),tip.z+.012);
  }

  matchLight(ctx);
  if(hasWig) wig(head);
  renderer.render(R.scene,camera);
  // 臉上的柔和接觸陰影
  ctx.save();path(ctx,OVAL.map(i=>p[i]));ctx.clip();
  ctx.shadowColor='rgba(40,20,15,.38)';ctx.shadowBlur=fw*.035;ctx.shadowOffsetX=4000;ctx.shadowOffsetY=fw*.03;
  ctx.drawImage(renderer.domElement,-4000,0,W,H);ctx.restore();
  ctx.drawImage(renderer.domElement,0,0,W,H);
}
