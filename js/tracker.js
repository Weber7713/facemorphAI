// 臉部追蹤、人像分割、年齡性別估測（全部在手機端執行）
let mesh, seg, meshResult=null, segMask=null, ageReady=false;

export async function initTracker(){
  mesh=new window.FaceMesh({locateFile:f=>`vendor/face_mesh/${f}`});
  mesh.setOptions({maxNumFaces:1,refineLandmarks:true,minDetectionConfidence:.5,minTrackingConfidence:.5});
  mesh.onResults(r=>{meshResult=r.multiFaceLandmarks?.[0]||null;});
  await mesh.initialize();
}
export const within=(p,ms)=>limit(p,ms);
const limit=(p,ms)=>new Promise((ok,bad)=>{const t=setTimeout(()=>bad(new Error('辨識逾時')),ms);p.then(v=>{clearTimeout(t);ok(v);},e=>{clearTimeout(t);bad(e);});});
let first=true;
export async function detect(image,w,h){
  await limit(mesh.send({image}),first?60000:8000);first=false;
  return meshResult&&meshResult.map(q=>({x:q.x*w,y:q.y*h,z:q.z*w}));
}
// 分割模型只在需要髮型功能時才載入
let segLoading=null;
export async function segment(image){
  if(!segLoading){
    seg=new window.SelfieSegmentation({locateFile:f=>`vendor/selfie/${f}`});
    seg.setOptions({modelSelection:0});
    seg.onResults(r=>{segMask=r.segmentationMask;});
    segLoading=seg.initialize();
  }
  await limit(segLoading,60000); await limit(seg.send({image}),15000);
  return segMask;
}
// 當機時整個重建辨識器
export async function resetTracker(){
  for(const m of [mesh,seg]) try{await limit(Promise.resolve(m?.close()),2000);}catch{/* 已損壞，直接丟棄 */}
  segLoading=null;segMask=null;first=true;await initTracker();
}
export async function initAge(){
  const api=window.faceapi;
  await api.nets.tinyFaceDetector.loadFromUri('models');
  await api.nets.ageGenderNet.loadFromUri('models');
  ageReady=true;
}
const hist=[];
export async function estimateAge(canvas){
  if(!ageReady) return null;
  const api=window.faceapi;
  const r=await api.detectSingleFace(canvas,new api.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:.4})).withAgeAndGender();
  if(!r) return null;
  hist.push(r);if(hist.length>12)hist.shift();   // 多次平均讓數字穩定
  const age=hist.reduce((s,x)=>s+x.age,0)/hist.length;
  const male=hist.filter(x=>x.gender==='male').length>hist.length/2;
  return {age:Math.round(age),gender:male?'male':'female'};
}
export function clearAge(){hist.length=0;}
