// A synchronous journal for each course, mirrored in IndexedDB.
const course = historyKey.split('-')[0];
const prefix = course==='accounting'?'ledger':course;
const journal = 'archive-v2:'+course;
const pairKey='quiz-device-v2';
const statusLine=document.querySelector('#archiveState');
const say=text=>statusLine.textContent=text;
let db, timer, busy=false, conflict=false, changed=0;
let pair='', state={data:{},rev:0,dirty:false};
const eligible=k=>k===historyKey||k===prefix+'-saved'||k.startsWith(prefix+'-progress-v1:');
function mirror(){
 if(!db)return;
 try{
  const tx=db.transaction('records','readwrite');
  tx.objectStore('records').put({state,pair},course);
  tx.onabort=()=>say('本机副本写入失败，请导出备份');
 }catch{say('本机副本不可用')}
}
function persist(){
 localStorage.setItem(journal,JSON.stringify(state));
 mirror();
}
const archiveStore={
 getItem(k){return Object.hasOwn(state.data,k)?state.data[k]:localStorage.getItem(k)},
 setItem(k,v){
  if(localStorage.getItem(journal)!==JSON.stringify(state) && localStorage.getItem(journal))throw Error('stale tab');
  if(!eligible(k)||state.data[k]===v)return;
  if(conflict && !busy) say('有冲突，请先导出当前进度');
  state.data[k]=v;
  state.dirty=true;
  changed++;
  persist();
  if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);
  schedule();
 },
 removeItem(k){this.setItem(k,null)}
};
function schedule(){
 clearTimeout(timer);
 if(!pair||conflict)return;
 say('已保存到本机，等待同步');
 timer=setTimeout(()=>sync(),550);
}
function validate(data){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error();
 for(const [k,v] of Object.entries(data)){
  if(!eligible(k))throw Error();
  if(v===null)continue;
  const value=JSON.parse(v);
  if(k.endsWith(':last')){if(typeof value!=='string')throw Error()}
  else if(k.includes(':group:')){
   if(!Array.isArray(value.rows)||!value.rows.every(r=>Array.isArray(r)&&typeof r[1]==='string'))throw Error();
  }else if(!Array.isArray(value))throw Error();
 }
 return data;
}
function install(data,rev,dirty){
 validate(data);
 for(const k of Object.keys(state.data))if(!(k in data))localStorage.removeItem(k);
 for(const [k,v] of Object.entries(data))if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);
 state={data,rev,dirty};
 persist();
 location.reload();
}
const enc=new TextEncoder();
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const valid=/^https:\/\/quiz-device-archive\.[a-z0-9-]+\.workers\.dev#[a-f0-9]{32}$/;
async function sync(force=''){
 if(!pair||busy||(conflict&&!force)||!valid.test(pair))return;
 if(localStorage.getItem(journal)!==JSON.stringify(state))return say('其他标签已更新，请刷新页面');
 busy=true;
 const before=changed;
 const [url,seed]=pair.split('#');
 const hash=async label=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(label+course+seed)));
 const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),10000);
 try{
  const headers={Authorization:'Bearer '+hex(await hash('address'))};
  const key=await crypto.subtle.importKey('raw',await hash('key'),'AES-GCM',false,['encrypt','decrypt']);
  const r=await fetch(url,{headers,signal:ctl.signal,cache:'no-store'});
  if(!r.ok||!r.headers.has('etag'))throw Error();
  const rev=Number(r.headers.get('etag'));
  const raw=await r.text();
  if(before!==changed || localStorage.getItem(journal)!==JSON.stringify(state))return;
  if(rev!==state.rev && !force){
   if(state.dirty||!rev){
    conflict=true;
    return say('两端记录不同，请在存档中选择保留哪份');
   }
   force='pull';
  }
  if(force==='pull'){
   if(!raw)return say('云端暂无记录');
   const buf=Uint8Array.from(atob(raw),x=>x.charCodeAt(0));
   const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12)},key,buf.slice(12));
   if(before===changed && localStorage.getItem(journal)===JSON.stringify(state))install(JSON.parse(new TextDecoder().decode(bytes)),rev,false);
   return;
  }
  if(state.dirty||force==='push'){
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(state.data))));
   let str=String.fromCharCode(...iv);
   for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.slice(i,i+8192));
   headers['If-Match']=String(rev);
   const put=await fetch(url,{method:'PUT',headers,body:btoa(str),signal:ctl.signal});
   if(put.status===409){conflict=true;return say('云端已更新，请选择保留哪份')}
   if(!put.ok)throw Error();
   if(localStorage.getItem(journal)!==JSON.stringify(state))return;
   state.rev=rev+1;
   state.dirty=before!==changed;
   persist();
  }
  conflict=false;
  say(state.dirty?'等待同步':'已同步 · '+new Date().toLocaleTimeString());
 }catch{say('未能同步，请检查网络或配对码')}
 finally{
  clearTimeout(timeout);busy=false;
  if(changed!==before)schedule();
 }
}
async function startArchive(){
 try{
  db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('quiz-archive-v2',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('records');
   req.onsuccess=()=>resolve(req.result);
   req.onerror=req.onblocked=reject;
  });
 }catch{say('仅本地保存，建议导出备份')}
 try{
  const backup=db && await new Promise(resolve=>{
   const req=db.transaction('records').objectStore('records').get(course);
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>resolve(null);
  });
  pair=localStorage.getItem(pairKey)||backup?.pair||'';
  if(pair && !localStorage.getItem(pairKey))localStorage.setItem(pairKey,pair);
  const old=localStorage.getItem(journal);
  if(old||backup)state=old?JSON.parse(old):backup.state;
  else{
   for(const k of Object.keys(localStorage))if(eligible(k))state.data[k]=localStorage.getItem(k);
   state.dirty=Object.keys(state.data).length>0;
  }
  validate(state.data);
  persist();
 }catch{say('存储异常，请导出备份')}
 const field=document.querySelector('#pairCode');
 document.querySelector('#connect').onclick=()=>{
  let v=field.value.trim().replace(/\/$/,'');
  if(!v.includes('#'))v+='#'+hex(crypto.getRandomValues(new Uint8Array(16)));
  if(!valid.test(v))return say('请填写部署地址或完整配对码');
  if(pair && pair!==v&&!confirm('更换三个题库的配对码？本机记录将保留。'))return;
  localStorage.setItem(pairKey,v);
  for(const c of ['accounting','management','marxism']){
   const k='archive-v2:'+c;
   const s=JSON.parse(localStorage.getItem(k)||'null');
   if(s && v!==pair){s.rev=0;localStorage.setItem(k,JSON.stringify(s))}
  }
  location.reload();
 };
 document.querySelector('#copyPair').onclick=async()=>{
  if(!pair)return say('尚未配对');
  field.value=pair;
  try{await navigator.clipboard.writeText(pair);say('配对码已复制，请勿分享给他人')}
  catch{field.select();say('请手动复制配对码')}
 };
 for(const action of ['push','pull'])document.getElementById(action).onclick=()=>{
  if(!pair)return say('尚未配对');
  if(confirm(action==='push'?'用本机记录覆盖本学科云端记录？':'用云端记录覆盖本学科本机记录？'))sync(action);
 };
 document.querySelector('#backup').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify({course,data:state.data})],{type:'application/json'}));
  a.download=course+'-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 };
 document.querySelector('#restore').onchange=async e=>{
  try{
   const file=JSON.parse(await e.target.files[0].text());
   if(file.course!==course)throw Error();
   if(confirm('用备份替换本学科的作答、收藏和错题？'))install(file.data,state.rev,true);
  }catch{say('备份无效或不属于本学科')}
 };
 document.addEventListener('click',()=>navigator.storage?.persist?.().catch(()=>{}),{once:true});
 window.addEventListener('online',()=>sync());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden||state.dirty)sync()});
 window.addEventListener('storage',e=>{
  if(e.key===pairKey)location.reload();
  if(e.key===journal&&e.newValue!==JSON.stringify(state)){
   if(!busy)location.reload();
   else{conflict=true;say('其他标签已更新，请刷新页面')}
  }
 });
 
 const load=src=>{const s=document.createElement('script');s.src=src;document.body.append(s);return s};
 load('quiz.js?v=archive3').onload=()=>{load('wave.js?v=archive3');if(pair)sync()};
}
startArchive();
