'use strict';
const $ = id => document.getElementById(id);
const fields = ['title','employer','date','board','url','posting'];
const key = 'folio.jobs.v1';
const saved = () => JSON.parse(localStorage.getItem(key)||'[]');
const byId = () => crypto.randomUUID();
const today = () => new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Manila'});
let job, example, output, timer, revision=0, compared='', dragging, dirty=false;
const clone = structuredClone;
const ids = p => Object.fromEntries(p.roles.map(r=>[r.id,r.bullets.filter(b=>b.approved===true).map(b=>b.id)]));
function node(tag,text,parent) {
  const el=document.createElement(tag);
  el.textContent=text;
  parent.append(el);
  return el;
}
function status(s){
  if(s!=='Report copied')dirty=s==='Unsaved';
  $('status').textContent=s;
}
function list(){
  $('drafts').replaceChildren(new Option('Open a saved draft',''));
  saved().forEach((j,i)=>$('drafts').add(new Option((i+1)+'. '+j.title+' / '+j.employer+' / '+j.date,j.id)));
  $('drafts').value=saved().some(j=>j.id===job.id)?job.id:'';
}
function demo(){
  openJob({id:byId(),demo:true,profile:clone(example),selected:ids(example),ratings:[],
    title:'Operations Manager',employer:'Northline Goods',date:today(),board:'Example',url:'',
    posting:'Inventory planning\nSupplier coordination\nExcel\nSAP administration\nScrum preferred\nApply with a résumé'});
}
function openJob(j){
  job=j;
  fields.forEach(k=>$(k).value=j[k]||'');
  $('proceed').checked=!!j.proceed;
  $('profile').value='';
  $('changes').textContent=compared='';
  $('verify').checked=false;
  $('library').open=!job.profile;
  list();
  show('job');
  refresh();
  status(j.demo?'Fictional example':saved().some(x=>x.id===j.id)?'Saved locally':'Unsaved');
}
function fresh(copy){
  const p=job.demo?null:job.profile;
  const j=copy?clone(job):{title:'',employer:'',board:'',url:'',posting:'',profile:p,verified:!!p&&job.verified,selected:p?ids(p):{},date:today(),ratings:[]};
  openJob({...j,id:byId(),demo:false,proceed:false});
}
function show(page){
  if(page!=='job'&&!ready()){
    alert('Confirm Proceed, complete the posting and use a reviewed source in Source library.');
    return;
  }
  document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==page);
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
  if(page==='facts') evidence();
  document.querySelector('article').scrollTop=0;
}
function ready(){return job.demo || (job.proceed && job.verified && job.title?.trim() && job.posting?.trim())}
function refresh(){
  status('Unsaved');
  $('tag').textContent=job.demo?'Fictional example':job.proceed?'Gate 1 confirmed':'Awaiting Gate 1';
  $('name').textContent=job.title||'New application';
  $('source').textContent=[job.employer||'Unnamed employer',job.profile?.version||'No source selected'].join(' / ');
  $('visual').checked=false;
  $('download').disabled=true;
  $('pages').replaceChildren();
  output=null;
  const token=++revision;
  clearTimeout(timer);
  $('count').textContent='';
  $('report').textContent='';
  $('issue').textContent=ready()?'Rendering locally…':'Complete the job, confirm Proceed and review your source in Source library.';
  if(!ready())return;
  timer=setTimeout(async()=>{
    try{
      const res=await fetch('/render',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(job)});
      const data=await res.json();
      if(token!==revision)return;
      if(!res.ok)throw Error(data.error);
      output=data;
      $('issue').textContent='';
      $('count').textContent='2 pages / Text verified';
      data.images.forEach((s,i)=>{
        const img=node('img','',$('pages'));
        img.alt='Résumé page '+(i+1);
        img.src='data:image/png;base64,'+s;
      });
      report();
    }catch(e){if(token===revision)$('issue').textContent=e.message}
  },220);
}
function words(s){
  return [...new Set(s.toLowerCase().match(/[\p{L}\d+#]+/gu)||[])].filter(w=>w.length>2&&!/^(and|the|you|our|with|for|have|are|from|required|preferred|must|will|that|this|can|your|work|experience|strong|skills)$/.test(w));
}
const overlap=(a,b)=>words(a).filter(w=>words(b).includes(w));
function rows(){
  const p=job.profile;
  const pool=['headline','summary','skills','education','certifications'].map(id=>({id,text:p[id]}));
  p.roles.forEach(r=>r.bullets.filter(b=>b.approved===true).forEach(b=>pool.push({id:r.company+' / '+b.id,text:b.text})));
  return job.posting.split(/\n+|(?<=[.!?])\s+/).map(s=>s.trim()).filter(Boolean).map((s,i)=>{
    const best=pool.map(b=>({...b,hits:overlap(s,b.text)})).sort((a,b)=>b.hits.length-a.hits.length)[0];
    const kind=/apply|submit|send your|cover letter/i.test(s)?'Instruction':/preferred|bonus|advantage|nice to have/i.test(s)?'Preference':'Requirement';
    const state=best.hits.length?'Partial':'Unverified';
    return {s,best,kind,state,...job.ratings[i]};
  });
}
function evidence(){
  $('matches').replaceChildren();
  rows().forEach(({s,best,kind,state},i)=>{
    const box=node('div','',$('matches'));box.className='entry';
    node('b',s,box);node('br','',box);
    for(const [k,options,value] of [['kind',['Requirement','Preference','Instruction'],kind],['state',['Supported','Partial','Unverified','Missing'],state]]){
      const sel=node('select','',box);sel.setAttribute('aria-label',s+' '+k);
      options.forEach(o=>sel.add(new Option(o,o)));sel.value=value;
      sel.onchange=()=>{job.ratings[i]={...job.ratings[i],[k]:sel.value};status('Unsaved');report()};
    }
    node('p',best.hits.length?best.id+' ('+best.hits.join(', ')+') '+best.text:'No shared keywords. Check manually.',box);
  });
  bullets();
}
function bullets(){
  $('roles').replaceChildren();
  for(const r of job.profile.roles){
    node('h2',r.company,$('roles'));
    const chosen=job.selected[r.id];
    const all=r.bullets.filter(b=>b.approved===true);
    const order=[...chosen,...all.map(b=>b.id).filter(id=>!chosen.includes(id))];
    const move=(a,b)=>{
      if(a<0||b<0||b>=chosen.length)return;
      chosen.splice(b,0,chosen.splice(a,1)[0]);bullets();refresh();
    };
    order.forEach(id=>{
      const b=all.find(b=>b.id===id);
      if(!b)return;
      const i=chosen.indexOf(id);
      const row=node('div','',$('roles'));row.className='bullet';
      const label=node('label','',row);label.className='check';
      const cb=node('input','',label);cb.type='checkbox';cb.checked=i>=0;
      const copy=node('span',id+' / '+b.text,label);copy.className='bullet-copy';
      cb.onchange=()=>{if(cb.checked)chosen.push(id);else chosen.splice(i,1);bullets();refresh()};
      if(i<0)return;
      row.draggable=true;
      row.ondragstart=()=>dragging={role:r.id,i};
      row.ondragover=e=>e.preventDefault();
      row.ondrop=e=>{e.preventDefault();if(dragging?.role===r.id)move(dragging.i,i)};
      for(const dir of [-1,1]){
        const btn=node('button',dir<0?'↑':'↓',row);
        btn.setAttribute('aria-label','Move '+id+(dir<0?' up':' down'));
        btn.disabled=i+dir<0||i+dir>=chosen.length;
        btn.onclick=()=>move(i,i+dir);
      }
    });
  }
}
function report(){
  $('download').disabled=!output||!$('visual').checked;
  if(!output)return;
  const lines=rows().map(r=>{
    const hits=words(r.s).filter(w=>words(output.text).includes(w));
    const missing=r.best.hits.filter(w=>!hits.includes(w));
    return r.kind+' / '+r.state+' / '+r.s+'\nPDF terms: '+(hits.join(', ')||'none')+
      (missing.length?'\nSource terms absent: '+missing.join(', '):'')+
      (r.best.hits.length?'\nCandidate: '+r.best.id:'');
  });
  $('report').textContent=[job.title+' / '+(job.employer||'Unnamed'),output.filename,
    'Source: '+job.profile.version,'Selected: '+Object.values(job.selected).flat().join(', '),
    'Two pages, text order and selected content verified. Visual check '+($('visual').checked?'confirmed':'pending')+'.',
    'Drive link pending. Gate 2 pending. No application sent.',...lines].join('\n\n');
}
function download(name,content,type='text/plain'){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const jsonFile=(name,v)=>download(name,JSON.stringify(v,null,2),'application/json');
fields.forEach(k=>$(k).oninput=()=>{
  job[k]=$(k).value;
  job.proceed=job.demo=$('proceed').checked=false;
  if(k==='posting')job.ratings=[];
  refresh();
});
$('proceed').onchange=()=>{job.proceed=$('proceed').checked;refresh()};
$('visual').onchange=report;
$('zoom').onclick=()=>{$('zoom').textContent=$('pages').classList.toggle('large')?'Fit width':'Enlarge'};
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>show(b.dataset.page));
$('analyze').onclick=()=>show('facts');
$('sort').onclick=()=>{
  for(const r of job.profile.roles){
    const score=id=>overlap(r.bullets.find(b=>b.id===id).text,job.posting).length;
    job.selected[r.id].sort((a,b)=>score(b)-score(a));
  }
  bullets();refresh();
};
$('download').onclick=()=>{
  if(output&&$('visual').checked)download(output.filename,Uint8Array.from(atob(output.pdf),c=>c.charCodeAt(0)),'application/pdf');
};
$('copy').onclick=async()=>{if(output){await navigator.clipboard.writeText($('report').textContent);status('Report copied')}};
$('notes').onclick=()=>{if(output)download(job.id+'.txt',$('report').textContent)};
$('spec').onclick=()=>jsonFile(job.id+'.json',{...job,proceed:false,verified:false});
$('template').onclick=()=>jsonFile('example.json',example);
$('save').onclick=()=>{
  try{localStorage.setItem(key,JSON.stringify([job,...saved().filter(j=>j.id!==job.id)]));list();status('Saved locally')}
  catch{alert('Storage unavailable. Download a job spec for backup.')}
};
const leave=()=> !dirty||confirm('Leave this draft without saving your changes?');
$('drafts').onchange=()=>{const j=saved().find(j=>j.id===$('drafts').value);if(j&&leave())openJob(j);else list()};
$('newJob').onclick=()=>{if(leave())fresh(false)};
$('duplicate').onclick=()=>{if(leave())fresh(true)};
$('remove').onclick=()=>{
  if(confirm('Remove this draft and its local saved copy?')){
    localStorage.setItem(key,JSON.stringify(saved().filter(j=>j.id!==job.id)));demo();
  }
};
$('sample').onclick=()=>{if(leave())demo()};
$('editSource').onclick=()=>{$('profile').value=JSON.stringify(job.profile||example,null,2);$('profile').oninput()};
$('profile').oninput=()=>{compared='';$('verify').checked=false;$('changes').textContent=''};
$('importSource').onchange=async e=>{if(e.target.files[0]){$('profile').value=await e.target.files[0].text();$('profile').oninput()}};
function validate(p){
  if(!p.version||!p.roles?.length||!p.roles.every(r=>Array.isArray(r.bullets)&&r.bullets.every(b=>typeof b.text==='string'&&typeof b.id==='string')))throw Error('Use the sample profile format.');
  return p;
}
$('diff').onclick=()=>{
  try{
    const p=validate(JSON.parse($('profile').value));
    const before=job.profile||{};
    const changes=[...new Set([...Object.keys(before),...Object.keys(p)])].filter(k=>JSON.stringify(before[k])!==JSON.stringify(p[k]));
    $('changes').textContent=changes.map(k=>k+'\nOld: '+JSON.stringify(before[k])+'\nNew: '+JSON.stringify(p[k])).join('\n')||'Same source. Review all fields above.';
    if(changes.length&&p.version===before.version)throw Error('Give the revised profile a new version.');
    compared=$('profile').value;
  }catch(e){alert(e.message)}
};
$('applyProfile').onclick=()=>{
  if(!compared||compared!==$('profile').value||!$('verify').checked)return alert('Compare versions, then confirm the source review.');
  const p=JSON.parse(compared);
  if(JSON.stringify(p)===JSON.stringify(example)||p.contact?.includes('example.org'))return alert('Replace the fictional source before personal use.');
  const same=JSON.stringify(job.profile)===JSON.stringify(p);
  if(!same&&!confirm('Use this version in a new draft and reset bullet choices? Save any unsaved changes first.'))return;
  job.profile=p;job.verified=true;job.demo=false;
  if(!same){job.id=byId();job.selected=ids(p);job.ratings=[];list()}
  $('library').open=false;refresh();
};
$('importJob').onchange=async e=>{
  try{
    if(!e.target.files[0]||!leave())return;
    const j=JSON.parse(await e.target.files[0].text());validate(j.profile);
    if(!Array.isArray(j.ratings)||!j.selected||!fields.every(k=>typeof j[k]==='string'))throw Error('Invalid job spec.');
    openJob({...j,id:byId(),demo:false,proceed:false,verified:false});
    $('library').open=true;$('editSource').click();
  }catch(err){alert(err.message)}
};
fetch('/example.json').then(r=>r.json()).then(p=>{example=p;demo()});
