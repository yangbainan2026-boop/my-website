(() => {
  'use strict';
  const el=id=>document.getElementById(id),form=el('intake'),status=el('status');
  const storyText=el('story-text');
  function selectedReference() {
    const ids=new URLSearchParams(location.search).getAll('reference');
    if(ids.length!==1 || !/^(?:case-[1-6]|mv|memoir|scene|life|tourism|new-[a-f0-9]{16})$/.test(ids[0])) return null;
    const id=ids[0];
    const builtins={
      'case-1':['fan','老板拼了'],'case-2':['bar','小酒吧演唱'],
      'case-3':['offroad','越野老炮时刻'],'case-4':['brand','让产品更出圈']
    };
    const builtin=builtins[id];
    const entry=window.ShowcasePublishedCases?.[id] ||
      (builtin && {src:'assets/ad-showcase-'+builtin[0]+'.mp4',title:builtin[1]});
    if(!entry || typeof entry.src!=='string' || !/^assets\/(?:ad-showcase-[\w-]+|cases\/[\w-]+)\.(?:mp4|mov|webm)$/i.test(entry.src)) return null;
    const key=src=>/^assets\/cases\/new-/.test(src) ? src : src.match(/-([a-f0-9]{20})\.(mp4|mov|webm)$/i)?.[1] || src;
    const srcKey=key(entry.src);
    if([...(window.ShowcaseHiddenSources || []),...(window.ShowcaseDeletedSources || [])].some(src=>key(src)===srcKey)) return null;
    const displayName=Object.entries(window.ShowcaseDisplayNames || {}).find(([src])=>key(src)===srcKey)?.[1];
    const title=typeof displayName==='string' && displayName.trim() || (typeof entry.title==='string' && entry.title.trim());
    return title ? {id,title} : null;
  }
  const reference=selectedReference();
  if(reference){
    el('story-reference').textContent='参考作品：'+reference.title;
    el('story-reference').hidden=false;
    storyText.setAttribute('aria-describedby','story-reference story-hint');
  }
  // Recover text in this tab when the visitor goes back to choose a different
  // example. The form's own restored values take precedence over this draft.
  const draftKey='youni-story-draft-v1:'+location.pathname;
  const fields={title:el('title'),story:storyText,contact:el('contact')};
  try{
    const draft=JSON.parse(sessionStorage.getItem(draftKey));
    if(draft)for(const [key,input] of Object.entries(fields)){
      if(!input.value && typeof draft[key]==='string') input.value=draft[key].slice(0,input.maxLength);
    }
  }catch{/* Private browsing may disable browser storage. */}
  if(reference && location.hash==='#story-text'){
    const focusStory=()=>{
      storyText.focus({preventScroll:true});
      storyText.scrollIntoView({block:'center'});
    };
    if(document.readyState==='complete') focusStory();
    else window.addEventListener('load',focusStory,{once:true});
  }
  const allowed={audio:'mp3 m4a mp4 aac ogg oga opus wav webm flac amr aiff',material:'jpg jpeg png heic heif webp gif avif mp4 mov webm m4v'};
  let files=[], endpoint='', packageCache=null, sending=false, recorder=null, timer=null, starting=false;
  const msg=t=>{status.textContent=t;};const mb=n=>(n/1048576).toFixed(1)+' MB';
  form.addEventListener('input',event=>{
    packageCache=null;
    if(!Object.values(fields).includes(event.target)) return;
    try{
      const draft=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value]));
      if(Object.values(draft).some(Boolean)) sessionStorage.setItem(draftKey,JSON.stringify(draft));
      else sessionStorage.removeItem(draftKey);
    }catch{/* The form remains usable without storage. */}
  });
  function redraw(){
    for(const kind of ['audio','material']){
      const list=el(kind+'-list');list.replaceChildren();for(const item of files.filter(x=>x.kind===kind)){
        const li=document.createElement('li'),name=document.createElement('span');name.className='filename';name.textContent=item.file.name+' · '+mb(item.file.size);
        if(kind==='audio'){const a=document.createElement('audio');a.controls=true;a.preload='none';a.src=item.url;a.setAttribute('aria-label',item.file.name);li.append(a);}
        else if(/^(image\/(jpeg|png|webp|gif|avif)|video\/)/.test(item.file.type)){const v=document.createElement(item.file.type.startsWith('image/')?'img':'video');v.className='mini';v.src=item.url;if(v.tagName==='IMG')v.alt='';else {v.muted=true;v.playsInline=true;v.preload='metadata';}li.append(v);}
        const remove=document.createElement('button');remove.type='button';remove.className='remove';remove.textContent='移除';remove.setAttribute('aria-label','移除 '+item.file.name);remove.onclick=()=>{URL.revokeObjectURL(item.url);files=files.filter(x=>x!==item);packageCache=null;redraw();};li.append(name,remove);list.append(li);
      }
    }
  }
  function add(batch,kind){let rejected=[];for(const file of batch){const ext=file.name.split('.').pop().toLowerCase();if(!allowed[kind].split(' ').includes(ext)||!file.size||file.name.length>180||/[\\/\x00-\x1f]/.test(file.name)||file.size>32*1048576||files.length>=16||files.reduce((n,i)=>n+i.file.size,0)+file.size>40*1048576){rejected.push(file.name);continue;}files.push({file,kind,ext,url:URL.createObjectURL(file)});}packageCache=null;redraw();const info=rejected.length?'未加入：'+rejected.join('、')+'。请检查格式、大小和数量。':'';msg(info);return info;}
  for(const kind of ['audio','material'])el(kind).onchange=e=>{add([...e.target.files],kind);e.target.value='';};
  const record=el('record'),note=el('mic-msg');
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){record.hidden=true;note.textContent='当前浏览器不支持现场录音，可以选择已有音频。';}
  record.onclick=async()=>{
    if(sending||starting)return;if(recorder?.state==='recording'){recorder.stop();return;}let stream;starting=true;record.disabled=true;
    try{stream=await navigator.mediaDevices.getUserMedia({audio:true});const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));const r=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);recorder=r;const chunks=[];let t=Date.now(),failed=false;
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};r.onerror=()=>{failed=true;note.textContent='录音中断，请重录或选择音频文件。';stream.getTracks().forEach(x=>x.stop());};
      r.onstop=()=>{clearInterval(timer);stream.getTracks().forEach(x=>x.stop());const ext=r.mimeType.includes('mp4')?'m4a':r.mimeType.includes('ogg')?'ogg':'webm';if(!failed){const info=add([new File(chunks,'口述-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+ext,{type:r.mimeType})],'audio');note.textContent=info||'录音已加入，可先试听。';}recorder=null;record.textContent='● 再录一段';el('timer').textContent='';};
      r.start(1000);record.textContent='■ 停止录音';note.textContent='正在录音，单段最长 10 分钟。';timer=setInterval(()=>{const t2=Math.floor((Date.now()-t)/1000);el('timer').textContent=Math.floor(t2/60)+':'+String(t2%60).padStart(2,'0');if(t2>=600&&r.state==='recording')r.stop();},500);
    }catch{stream?.getTracks().forEach(tr=>tr.stop());recorder=null;note.textContent='无法启动麦克风。请允许录音，或选择已有音频。';}finally{starting=false;record.disabled=false;}
  };
  async function bundle(){if(packageCache)return packageCache;let story=storyText.value.trim();if(!story){storyText.setCustomValidity('先写下你的故事或一句简介。');storyText.reportValidity();storyText.setCustomValidity('');throw Error('请先填写故事。');}const id=crypto.randomUUID(),items=files.map(({kind,file,ext},i)=>({kind,name:file.name,path:'files/'+String(i).padStart(2,'0')+'.'+ext}));const m={version:1,id,title:el('title').value.trim(),story,contact:el('contact').value.trim(),files:items};if(reference)m.reference=reference;const entries=[{name:'story.json',blob:new Blob([JSON.stringify(m)],{type:'application/json'})},...items.map((x,i)=>({name:x.path,blob:files[i].file}))];packageCache={id,blob:await window.AdBriefZip.create(entries)};return packageCache;}
  async function perform(send){if(sending||!form.reportValidity())return;if(starting||recorder){note.textContent='请先停止录音，再交付故事。';record.focus();return;}sending=true;for(const f of form.querySelectorAll('fieldset'))f.disabled=true;el('send').disabled=el('export').disabled=true;msg('正在整理采集包…');try{const pack=await bundle();if(send){const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/zip'},body:pack.blob,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(120000)});const reply=await res.json();if(!res.ok||reply.ok!==true||reply.receipt!==pack.id)throw Error(reply.error||'没有收到交付回执。');try{sessionStorage.removeItem(draftKey);}catch{}msg('故事已送达。收件编号：'+reply.receipt);}else{const url=URL.createObjectURL(pack.blob),a=document.createElement('a');a.href=url;a.download='叙事采集-'+pack.id.slice(0,8)+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);msg('采集包已导出。请通过「联系团队」发送这个 ZIP，团队收到后即可导入。');}}catch(e){msg((send?'未确认送达。':'')+(e.message||'请重试。')+(send?' 可以重试或导出采集包。':''));}finally{for(const f of form.querySelectorAll('fieldset'))f.disabled=false;el('send').disabled=!endpoint;el('export').disabled=false;sending=false;}}
  form.onsubmit=e=>{e.preventDefault();if(endpoint)perform(true);};el('export').onclick=()=>perform(false);
  (async()=>{try{if(location.hostname==='127.0.0.1'){endpoint='/__story_intake/submit';}else{const c=await (await fetch('story-receiver.json',{cache:'no-cache'})).json();if(c.endpoint){const u=new URL(c.endpoint);if(u.protocol==='https:'&&u.pathname==='/submit'&&!u.username&&!u.password){const h=await fetch(new URL('/health',u),{credentials:'omit',signal:AbortSignal.timeout(4000)});if(h.ok&&(await h.json()).ok)endpoint=u.href;}}}}catch{}el('send').disabled=!endpoint;el('send').hidden=!endpoint;el('export').className=endpoint?'neutral':'primary';el('delivery-info').textContent=endpoint?'提交后会显示收件编号；文字和附件只进入团队的叙事收件箱。':'导出完整采集包，再通过「联系团队」发送给我们。文字和附件不会公开展示。';})();
})();
