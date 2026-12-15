// 拍照、錄影與儲存
const $=id=>document.getElementById(id);
let blob=null,name='',url=null,recorder=null;

const stamp=()=>new Date().toLocaleString('sv').replace(/[- :]/g,'');
export function show(b,ext){
  blob=b;name=`百變臉_${stamp()}.${ext}`;
  if(url) URL.revokeObjectURL(url);url=URL.createObjectURL(b);
  const video=b.type.startsWith('video');
  $('shotImg').hidden=video;$('shotVid').hidden=!video;
  (video?$('shotVid'):$('shotImg')).src=url;
  $('shot').showModal();
}
export function takePhoto(canvas,transparent=false){          // 去背照片用 PNG 保留透明
  canvas.toBlob(b=>b&&show(b,transparent?'png':'jpg'),transparent?'image/png':'image/jpeg',.93);}
export function toggleRecord(canvas,button){
  if(recorder){recorder.stop();return;}
  if(!window.MediaRecorder||!canvas.captureStream){alert('此瀏覽器不支援錄影，請改用拍照');return;}
  const type=['video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  const chunks=[];recorder=new MediaRecorder(canvas.captureStream(24),type?{mimeType:type}:undefined);
  recorder.ondataavailable=e=>chunks.push(e.data);
  const limit=setTimeout(()=>recorder?.stop(),30000);        // 最長 30 秒
  recorder.onstop=()=>{clearTimeout(limit);const t=(recorder.mimeType||'video/webm').split(';')[0];recorder=null;
    button.textContent='錄影';show(new Blob(chunks,{type:t}),t.includes('mp4')?'mp4':'webm');};
  recorder.start();button.textContent='停止錄影';
}
export async function save(){
  if(!blob) return;
  const file=new File([blob],name,{type:blob.type});
  if(navigator.canShare?.({files:[file]})&&/iPhone|iPad|Android/.test(navigator.userAgent)){
    try{await navigator.share({files:[file]});return;}catch(e){if(e.name==='AbortError')return;}
  }
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
}
