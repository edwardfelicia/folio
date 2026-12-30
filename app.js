'use strict';
const $ = id => document.getElementById(id);
const fields = ['title','employer','date','board','url','posting'];
const key = 'folio.jobs.v1';
const saved = () => JSON.parse(localStorage.getItem(key)||'[]');
const byId = () => crypto.randomUUID();
const today = () => new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Manila'});
let verifiedManifest=null;
let job, example, output, timer, revision=0, compared='', dragging, dirty=false;
let stagedProfile=null, sourceChanges=[], reviewedSource=new Set(), guidedReviews=new Set(), guidedStageFresh=false;
let previewObjectUrl=null, lastDriveRevision='', driveBusy=false;
const clone = structuredClone;
const ids = p => Object.fromEntries(p.roles.map(r=>[r.id,r.bullets.filter(b=>b.approved===true).map(b=>b.id)]));
function node(tag,text,parent) {
  const el=document.createElement(tag);
  el.textContent=text;
  parent.append(el);
  return el;
}
function inlineMessage(s){
  const target=$('flowStatus')||$('issue');if(target)target.textContent=String(s);
  status('Review required');
}
function updateAgentStatus(){
  if(!$('agentStatus')||!job)return;
  let coverage=null,fit=null;
  try{if(job.profile)coverage=FolioATS.coverage(mapped());}catch{}
  try{
    if(job.profile&&job.selected&&Object.keys(job.selected).length)
      fit=output?.ats_checks?.pageFit||FolioFit.measure({
        ...job.profile,...Object.fromEntries(['headline','summary','skills']
          .filter(k=>job.overrides?.[k]).map(k=>[k,job.overrides[k]]))
      },job.selected,job);
  }catch(e){fit={fit:false,error:e.code||'INVALID_LAYOUT',detail:e.details||null};}
  const links=verifiedManifest?.exports||{};
  const status={
    version:'0.5.1',job:{id:job.id||null,trackerId:job.jobId||null,title:job.title||'',selectedFromTracker:!!job.tracker},
    master:{fileId:job.sourceRef?.id||null,driveVersion:job.sourceRef?.version||null,
      checksum:job.sourceRef?.hash||null,sourceVersion:job.profile?.version||null,verified:!!job.verified},
    gate1:job.proceed===true,gate2:'PENDING',requirements:coverage,
    pageFit:fit?{fit:!!fit.fit,pages:2,bodySize:fit.bodySize||null,
      heights:fit.heights||null,capacity:fit.cap||null,page:fit.page||null,
      overBy:fit.overBy||0,dropSuggestions:fit.dropCandidates||[]}:null,
    review:{pdfAndWord:!!$('visual')?.checked},saved:{
      pdfId:(links.pdfLink||'').match(/\/d\/([^/]+)/)?.[1]||null,
      docxId:(links.docxLink||'').match(/\/d\/([^/]+)/)?.[1]||null,
      handoffId:verifiedManifest?.handoffFileId||null,folder:'EJ Resume',
      trackerRow:job.trackerFilesRecorded?'verified':'pending'}
  };
  $('agentStatus').textContent=JSON.stringify(status);
}
function queueConfirm(message,onApprove){
  const panel=$('inlineConfirm');panel.hidden=false;panel.replaceChildren();
  node('p',message,panel);
  const actions=node('div','',panel);actions.className='row';
  const yes=node('button','Confirm action',actions);
  const no=node('button','Cancel',actions);
  yes.dataset.agentAction='confirm';no.dataset.agentAction='cancel';
  yes.onclick=()=>{panel.hidden=true;panel.replaceChildren();onApprove();};
  no.onclick=()=>{panel.hidden=true;panel.replaceChildren();inlineMessage('Action canceled.');};
}
function status(s){
  if(s!=='Report copied')dirty=s==='Unsaved';
  $('status').textContent=s;
}
function warnDuplicates(){
  if(!job || job.demo){$('duplicateNotice').textContent='';return;}
  const dup=FolioATS.duplicateDrafts(job,saved());
  $('duplicateNotice').textContent=dup.length?
    'Possible duplicate in local drafts: '+dup.length+
    '. Verify prior application history in the official tracker before Gate 1.':
    'No duplicate found in this browser; check the official application tracker separately.';
}
function list(){
  $('drafts').replaceChildren(new Option('Open a saved draft',''));
  saved().forEach((j,i)=>$('drafts').add(new Option((i+1)+'. '+j.title+' / '+j.employer+' / '+j.date,j.id)));
  $('drafts').value=saved().some(j=>j.id===job.id)?job.id:'';
  warnDuplicates();
}
function demo(){
  openJob({id:byId(),demo:true,profile:clone(example),selected:ids(example),ratings:[],
    title:'Operations Manager',employer:'Northline Goods',date:today(),board:'Example',url:'',
    posting:'Inventory planning\nSupplier coordination\nExcel\nSAP administration\nScrum preferred\nApply with a résumé'});
}
function openJob(j){
  $('history').textContent='';$('reviewMaster').replaceChildren();notifyFlow('');
  job=j;lastDriveRevision='';$('driveFiles').replaceChildren();
  fields.forEach(k=>$(k).value=j[k]||'');
  $('proceed').checked=!!j.proceed;
  $('profile').value='';
  $('changes').textContent=compared='';
  $('verify').checked=false;
  $('sourceDiff').replaceChildren();
  stagedProfile=null; sourceChanges=[]; reviewedSource=new Set(); guidedReviews=new Set(); guidedStageFresh=false;
  $('guidedDiff').replaceChildren(); $('guidedVerify').checked=false;
  setupGuided();
  $('library').open=!job.profile;
  for(const k of ['headline','summary','skills'])$('override'+k[0].toUpperCase()+k.slice(1)).value=j.overrides?.[k]||'';
  list();
  show('job');
  refresh();
  status(j.demo?'Fictional example':saved().some(x=>x.id===j.id)?'Saved locally':'Unsaved');
  updateAgentStatus();
}
function fresh(copy){
  const p=job.demo||job.sourceRef?null:job.profile;
  const j=copy?clone(job):{title:'',employer:'',board:'',url:'',posting:'',profile:p,verified:!!p&&job.verified,selected:p?ids(p):{},date:today(),ratings:[]};
  openJob({...j,id:byId(),demo:false,proceed:false});
}
function show(page){
  if(page!=='job'&&!ready()){
    inlineMessage('Confirm Gate 1, the posting and a reviewed master before opening Evidence or Review.');
    return;
  }
  document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==page);
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
  if(page==='facts') evidence();
  document.querySelector('article').scrollTop=0;
}
function ready(){return job.demo || (job.proceed && job.verified && job.title?.trim() && job.posting?.trim())}
function refresh(){
  recoverCopy();verifiedManifest=null;
  lastDriveRevision='';$('driveFiles').replaceChildren();
  job.trackerFilesRecorded=false;
  status('Unsaved');
  warnDuplicates();
  $('tag').textContent=job.demo?'Fictional example':job.proceed?'Gate 1 confirmed':'Awaiting Gate 1';
  $('name').textContent=job.title||'New application';
  $('source').textContent=[job.employer||'Unnamed employer',job.profile?.version||'No source selected'].join(' / ');
  $('visual').checked=false;
  $('download').disabled=true;
  $('downloadDocx').disabled=true;
  if(previewObjectUrl){URL.revokeObjectURL(previewObjectUrl);previewObjectUrl=null;}
  $('pages').replaceChildren();
  output=null;
  const token=++revision;
  clearTimeout(timer);
  $('count').textContent='';
  $('report').textContent='';
  $('issue').textContent=ready()?'Rendering locally…':'Complete the job, confirm Proceed and review your source in Source library.';
  updateAgentStatus();
  if(!ready())return;
  timer=setTimeout(async()=>{
    try{
      const data=await FolioBrowser.render(job);
      if(token!==revision)return;
      output=data;
      $('issue').textContent='';
      $('count').textContent=data.ats_checks?.browser_generated?
        '2 pages / Browser PDF + DOCX; visually review both files':
        '2 pages / Local PDF + DOCX text checked';
      if(Array.isArray(data.images)&&data.images.length){
        data.images.forEach((s,i)=>{
          const img=node('img','',$('pages'));
          img.alt='Résumé page '+(i+1);
          img.src='data:image/png;base64,'+s;
        });
      }else {
        const bytes=FolioDrive.fromBase64(data.pdf);
        previewObjectUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
        const frame=node('iframe','',$('pages'));
        frame.title='Private PDF preview: inspect both pages before approval';
        frame.src=previewObjectUrl;
        frame.className='pdf-preview';
        node('p','Browser-generated PDF preview. Check both pages, especially wrapping and page breaks.', $('pages'));
      }
      FolioDiagnostics.record('RENDER_OK','ok');
      report();updateAgentStatus();
    }catch(e){if(token===revision){$('issue').textContent=e.message;
      FolioDiagnostics.record('RENDER_FAILED');updateAgentStatus();}}
  },220);
}
function words(s){
  return [...new Set(s.toLowerCase().match(/[\p{L}\d+#]+/gu)||[])].filter(w=>w.length>2&&!/^(and|the|you|our|with|for|have|are|from|required|preferred|must|will|that|this|can|your|work|experience|strong|skills)$/.test(w));
}
const overlap=(a,b)=>words(a).filter(w=>words(b).includes(w));
const mapped=()=>FolioATS.mapRequirements(job.requirements||job.posting,job.profile,job.ratings);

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
  const entries=mapped();
  $('postingSummary').textContent=entries.filter(r=>r.kind==='Requirement').length+
    ' qualifications / '+entries.filter(r=>r.kind!=='Requirement').length+' informational lines';
  entries.forEach((r,i)=>{
    if(r.kind==='Instruction')return;
    const box=node('div','',$('matches'));box.className='entry';
    box.dataset.reqId=r.id;box.dataset.agentKind=r.kind;box.id='requirement-'+r.id;
    node('b',r.id+' / '+r.text,box);
    if(r.mandatory)node('p','Mandatory wording: verify before Gate 1 or Gate 2.',box);
    const category=node('select','',box);category.dataset.agentField='requirement-type';category.setAttribute('aria-label',r.id+' category');
    ['Requirement','Preference','Instruction'].forEach(v=>category.add(new Option(v,v)));category.value=r.kind;
    const decision=node('select','',box);decision.dataset.agentField='requirement-status';decision.setAttribute('aria-label',r.id+' decision');
    ['Unverified','Supported','Partial','Missing'].forEach(v=>decision.add(new Option(v,v)));decision.value=r.state;
    const label=node('label','',box);label.className='check';
    const reviewed=node('input','',label);reviewed.type='checkbox';reviewed.dataset.agentField='requirement-verified';reviewed.checked=r.reviewed;
    label.append(document.createTextNode('I verified the actual source evidence for this decision.'));
    node('p','Candidate only: '+(r.candidateId||'no candidate')+'; common terms: '+(r.candidateTerms.join(', ')||'none'),box);
    const evidence=node('input','',box);evidence.dataset.agentField='requirement-evidence';evidence.value=r.evidenceId||'';evidence.setAttribute('aria-label',r.id+' stable evidence ID');evidence.placeholder='Verified source/bullet ID';
    const note=node('input','',box);note.value=r.reviewerNote;note.setAttribute('aria-label',r.id+' review note');note.placeholder='Reviewer rationale or gap';
    const store=()=>{
      const state=decision.value,kind=category.value;
      const next={id:r.id,text:r.text,kind,state,evidenceId:evidence.value,
        reviewed:reviewed.checked&&state!=='Unverified',reviewerNote:note.value};
      const at=job.ratings.findIndex(x=>x?.id===r.id);
      if(at>=0)job.ratings[at]=next;else job.ratings.push(next);
      lastDriveRevision='';$('driveFiles').replaceChildren();
      $('visual').checked=false;verifiedManifest=null;recoverCopy();status('Unsaved');showATSSummary();report();updateAgentStatus();
    };
    category.onchange=store;decision.onchange=()=>{reviewed.checked=false;store()};
    evidence.onchange=()=>{reviewed.checked=false;store()};
    reviewed.onchange=store;note.onchange=store;
  });
  showATSSummary();
  bullets();updateAgentStatus();
}
function showATSSummary(){
  const m=mapped(),c=FolioATS.coverage(m),checks=FolioATS.atsSourceChecks(job.profile);
  const percentage=c.percent===null?'unknown':c.percent+'%';
  $('atsSummary').textContent='Reviewed core requirement coverage: '+percentage+' ('+c.earned+'/'+c.total+')\\nUnverified core requirements: '+c.unknown+'\\nMandatory gaps/unknowns: '+(c.mandatoryGaps.join(', ')||'none')+'\\nSource ATS checks: '+(checks.length?checks.map(x=>x.code+': '+x.detail).join('; '):'passed');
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
      const row=node('div','',$('roles'));row.className='bullet';row.dataset.bulletId=id;row.dataset.roleId=r.id;
      const label=node('label','',row);label.className='check';
      const cb=node('input','',label);cb.type='checkbox';cb.checked=i>=0;cb.dataset.agentField='bullet-pick';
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
  $('downloadDocx').disabled=!output?.docx||!$('visual').checked;
  updateAgentStatus();
  if(!output)return;
  const lines=mapped().map(r=>{
    const hits=FolioATS.words(r.text).filter(w=>FolioATS.words(output.text).includes(w));
    return r.kind+' / '+r.state+(r.reviewed?' / reviewed':' / unverified')+' / '+r.text+'\nPDF word overlap: '+(hits.join(', ')||'none')+'\nEvidence: '+(r.evidenceId||'none')+(r.reviewerNote?'\nReview note: '+r.reviewerNote:'');
  });
  $('atsWarnings').textContent=FolioATS.exportChecks(job,output).map(x=>x.severity.toUpperCase()+': '+x.detail).join('\n');
  $('report').textContent=[job.title+' / '+(job.employer||'Unnamed'),output.filename,
    'Source: '+job.profile.version,'Selected: '+Object.values(job.selected).flat().join(', '),
    (output.ats_checks?.browser_generated?
      'Browser two-page export; independent ATS parser and Word verification still required.':
      'Two pages; local PDF/DOCX text checks passed.')+
    ' Visual check '+($('visual').checked?'confirmed':'pending')+'.',
    'Drive link '+(verifiedManifest?.exports?.pdfLink?'verified in EJ Resume':'pending')+'. Gate 2 pending. No application sent.',...lines].join('\n\n');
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
  if(['employer','title','url','board'].includes(k)){
    job.tracker=null;job.jobId='';job.questions='';job.requirements='';job.ratings=[];$('history').textContent='Manual job. Tracker sync detached.';
  }
  if(k==='posting'){job.requirements='';job.questions='';}
  refresh();
});
$('visual').onchange=()=>{report();if($('visual').checked)maybeAutoSave();};
$('zoom').onclick=()=>{$('zoom').textContent=$('pages').classList.toggle('large')?'Fit width':'Enlarge'};
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>show(b.dataset.page));
$('analyze').onclick=()=>show('facts');
$('bulkInstruction').onclick=()=>{
  job.ratings=FolioATS.bulkInstruction(job.requirements||job.posting,job.ratings);
  evidence();status('Unsaved');recoverCopy();inlineMessage('Informational lines marked Instruction. Qualifications still require review.');
};
for(const [field,input] of [['headline','overrideHeadline'],['summary','overrideSummary'],['skills','overrideSkills']]){
  $(input).oninput=()=>{
    job.overrides={...(job.overrides||{}),[field]:$(input).value};
    refresh();recoverCopy(); // No Gate 1 reset, no archive, no decision reset.
  };
}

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
$('downloadDocx').onclick=()=>{
  if(output?.docx&&$('visual').checked)download(output.docx_filename,Uint8Array.from(atob(output.docx),c=>c.charCodeAt(0)),'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
};
$('copy').onclick=async()=>{if(output){await navigator.clipboard.writeText($('report').textContent);status('Report copied')}};
$('notes').onclick=()=>{if(output)download(job.id+'.txt',$('report').textContent)};
$('spec').onclick=()=>jsonFile(job.id+'.json',{...job,proceed:false,verified:false});
$('handoff').onclick=()=>{
  if(!output||!ready())return inlineMessage('Complete Gate 1, source review and preview first.');
  const result=verifiedManifest||FolioATS.handoff(job,{pdf:output.filename,docx:output.docx_filename||null},FolioATS.atsSourceChecks(job.profile),job.ratings);
  jsonFile('Folio_handoff_'+FolioATS.digest(job.title+'|'+job.employer+'|'+job.posting)+'.json',result);
};
$('template').onclick=()=>jsonFile('example.json',example);
$('save').onclick=()=>{
  try{localStorage.setItem(key,JSON.stringify([job,...saved().filter(j=>j.id!==job.id)]));list();status('Saved locally')}
  catch{inlineMessage('Storage unavailable. Download a private job spec backup.')}
};
const leave=()=>{
  if(!dirty||job?.demo)return true;
  try{localStorage.setItem(key,JSON.stringify([job,...saved().filter(j=>j.id!==job.id)]));return true;}
  catch{inlineMessage('Save a job-spec backup before changing drafts.');return false;}
};
$('drafts').onchange=()=>{const j=saved().find(j=>j.id===$('drafts').value);if(j&&leave())openJob({...j,proceed:false});else list()};
$('newJob').onclick=()=>{if(leave())fresh(false)};
$('duplicate').onclick=()=>{if(leave())fresh(true)};
$('remove').onclick=()=>{
  queueConfirm('Delete this local job draft? Drive files and the master résumé remain unchanged.',()=>{
    localStorage.setItem(key,JSON.stringify(saved().filter(j=>j.id!==job.id)));demo();
  });
};
$('sample').onclick=()=>{if(leave())demo()};
$('editSource').onclick=()=>{$('profile').value=JSON.stringify(job.profile||example,null,2);$('profile').oninput()};
$('profile').oninput=()=>{compared='';$('verify').checked=false;$('changes').textContent=''};
$('importSource').onchange=async e=>{if(e.target.files[0]){$('profile').value=await e.target.files[0].text();$('profile').oninput()}};
function validate(p){return FolioSource.validate(p);}
function reviewPanel(target, before, after, reviews){
  const changes=FolioSource.changes(before,after);
  $(target).replaceChildren();
  const intro=node('p',changes.length?changes.length+' source changes to review. Check each revised bullet below.':'No source differences.',$(target));
  intro.className='entry';
  for(const entry of changes){
    const box=node('div','',$(target));box.className='entry';
    node('b',entry.label,box);
    node('p','Previous: '+entry.oldValue,box);
    node('p','Proposed: '+entry.newValue,box);
    if(entry.kind==='bullet'&&entry.newValue!=='(removed)'){
      const label=node('label','',box); label.className='check';
      const check=node('input','',label); check.type='checkbox'; check.checked=reviews.has(entry.id);
      label.append(document.createTextNode('I reviewed this exact revised wording.'));
      check.onchange=()=>{if(check.checked)reviews.add(entry.id);else reviews.delete(entry.id)};
    }
  }
  return changes;
}
function applyReviewed(p,changes,reviews){
  validate(p);
  if(p.version===job.profile?.version && changes.length)
    throw Error('Give a real master revision a new version.');
  if(!changes.length)throw Error('No master source changes to apply.');
  FolioSource.requireReviewed(changes,reviews);
  if(JSON.stringify(p)===JSON.stringify(example)||p.contact?.includes('example.org'))
    throw Error('Replace the fictional source before personal use.');
  const old=job.profile;
  const previous=new Map((old?.roles||[]).flatMap(r=>r.bullets.map(b=>[r.id+'/'+b.id,b])));
  const selected={};
  for(const role of p.roles){
    const original=(job.selected||{})[role.id]||[];
    selected[role.id]=original.filter(id=>{
      const now=role.bullets.find(b=>b.id===id),prior=previous.get(role.id+'/'+id);
      return now?.approved===true&&prior?.text===now.text;
    });
    if(!selected[role.id].length)
      selected[role.id]=role.bullets.filter(b=>b.approved===true).map(b=>b.id);
  }
  job.ratings=(job.ratings||[]).filter(r=>{
    if(!r.evidenceId)return true;
    if(String(r.evidenceId).startsWith('source/')){
      const field=String(r.evidenceId).slice(7);
      return !!old && old[field]===p[field];
    }
    const [roleId,id]=String(r.evidenceId).split('/');
    const current=p.roles.find(role=>role.id===roleId)?.bullets.find(b=>b.id===id);
    return !!(current?.approved&&previous.get(roleId+'/'+id)?.text===current.text);
  });
  job.profile=clone(p);job.selected=selected;job.proceed=false;job.verified=true;job.demo=false;
  job.sourceRef=null;$('proceed').checked=false;
  setupGuided();refresh();
  inlineMessage('Master updated in this job. Gate 1 needs reconfirmation; unchanged evidence and picks were retained. No archive was created.');
}
$('diff').onclick=()=>{
  try{
    const p=validate(JSON.parse($('profile').value));
    if(p.version===job.profile?.version && JSON.stringify(p)!==JSON.stringify(job.profile))
      throw Error('Give the revised profile a new version.');
    reviewedSource=new Set();
    sourceChanges=reviewPanel('sourceDiff',job.profile,p,reviewedSource);
    compared=$('profile').value;
    $('changes').textContent=sourceChanges.length?'Compare each change above, then confirm review.':'No differences.';
  }catch(e){compared='';sourceChanges=[];$('sourceDiff').replaceChildren();inlineMessage(e.message)}
};
$('applyProfile').onclick=()=>{
  if(!compared||compared!==$('profile').value||!$('verify').checked)
    return inlineMessage('Compare versions, review changed bullets, then confirm the source review.');
  try{applyReviewed(JSON.parse(compared),sourceChanges,reviewedSource)}
  catch(e){inlineMessage(e.message)}
};
function setupGuided(){
  if(!job?.profile)return;
  stagedProfile=clone(job.profile);
  $('sourceVersion').value=stagedProfile.version;
  $('sourceRole').replaceChildren();
  stagedProfile.roles.forEach(r=>$('sourceRole').add(new Option(r.company+' / '+r.id,r.id)));
  loadGuidedRole();
}
function loadGuidedRole(){
  if(!stagedProfile)return;
  const role=stagedProfile.roles.find(r=>r.id===$('sourceRole').value);
  $('sourceBullet').replaceChildren();
  (role?.bullets||[]).forEach(b=>$('sourceBullet').add(new Option(b.id+' / '+b.text.slice(0,48),b.id)));
  loadGuidedBullet();
}
function loadGuidedBullet(){
  if(!stagedProfile)return;
  const role=stagedProfile.roles.find(r=>r.id===$('sourceRole').value);
  const bullet=role?.bullets.find(b=>b.id===$('sourceBullet').value);
  $('sourceWording').value=bullet?.text||'';
  $('sourceApproved').checked=bullet?.approved===true;
}
$('sourceRole').onchange=loadGuidedRole;
$('sourceBullet').onchange=loadGuidedBullet;
$('sourceWording').oninput=()=>{guidedStageFresh=false;$('guidedVerify').checked=false};
$('sourceVersion').oninput=()=>{guidedStageFresh=false;$('guidedVerify').checked=false};
$('sourceApproved').onchange=()=>{guidedStageFresh=false;$('guidedVerify').checked=false};
$('stageSource').onclick=()=>{
  try{
    if(!stagedProfile)throw Error('Load a source profile first.');
    const role=stagedProfile.roles.find(r=>r.id===$('sourceRole').value);
    const bullet=role?.bullets.find(b=>b.id===$('sourceBullet').value);
    if(!bullet)throw Error('Choose an existing bullet ID.');
    const value=$('sourceWording').value.trim();
    if(!value)throw Error('Write a nonempty source bullet.');
    bullet.text=value;
    bullet.approved=$('sourceApproved').checked;
    stagedProfile.version=$('sourceVersion').value.trim();
    validate(stagedProfile);
    if(stagedProfile.version===job.profile?.version && JSON.stringify(stagedProfile)!==JSON.stringify(job.profile))
      throw Error('Use a new source version for this revision.');
    guidedReviews=new Set(); guidedStageFresh=true; $('guidedVerify').checked=false;
    reviewPanel('guidedDiff',job.profile,stagedProfile,guidedReviews);
    loadGuidedRole();
    $('sourceBullet').value=bullet.id;loadGuidedBullet();
  }catch(e){inlineMessage(e.message)}
};
$('applyGuided').onclick=()=>{
  try{
    if(!stagedProfile||!guidedStageFresh||!$('guidedVerify').checked)
      throw Error('Stage the revision and confirm it against your verified master.');
    const changes=FolioSource.changes(job.profile,stagedProfile);
    applyReviewed(stagedProfile,changes,guidedReviews);
  }catch(e){inlineMessage(e.message)}
};
$('importJob').onchange=async e=>{
  try{
    if(!e.target.files[0]||!leave())return;
    const j=JSON.parse(await e.target.files[0].text());validate(j.profile);
    if(!Array.isArray(j.ratings)||!j.selected||!fields.every(k=>typeof j[k]==='string'))throw Error('Invalid job spec.');
    newPosting(j,null);
    await stageMaster(e.target.files[0]);

  }catch(err){inlineMessage(err.message)}
};

FolioDiagnostics.install();
$('version').textContent='v'+FolioDiagnostics.VERSION;
$('autoDrive').checked=FolioDrive.enabled();
$('googleClientId').value=FolioDrive.getClientId();
$('googleApiKey').value=FolioDrive.pickerConfig().apiKey;
$('googleAppId').value=FolioDrive.pickerConfig().appId;
$('autoDrive').onchange=()=>{FolioDrive.setEnabled($('autoDrive').checked);
  $('driveStatus').textContent=$('autoDrive').checked?
    'Auto-save enabled after review and an authorized folder connection.':
    'Auto-save disabled. You can still click Save now.';};
$('connectDrive').onclick=async()=>{
  $('driveStatus').textContent='Requesting Google permission in your browser...';
  try{
    await FolioDrive.connect($('googleClientId').value.trim());
    FolioDiagnostics.record('GOOGLE_CONNECTED','ok');
    $('driveStatus').textContent='Google connected. Choose EJ Resume to verify folder access.';
    if($('visual').checked)maybeAutoSave();
  }catch(e){FolioDiagnostics.record('GOOGLE_AUTH_FAILED');$('driveStatus').textContent=e.message;}
};
$('authorizeFolder').onclick=async()=>{
  $('driveStatus').textContent='Opening Google Picker to authorize EJ Resume...';
  try{
    await FolioDrive.authorizeFolder($('googleApiKey').value.trim(),$('googleAppId').value.trim());
    $('driveStatus').textContent='EJ Resume folder selected and authorized. Test a reviewed package save.';
    FolioDiagnostics.record('DRIVE_FOLDER_GRANTED','ok');
    if($('visual').checked)maybeAutoSave();
  }catch(e){
    $('driveStatus').textContent=e.message;
    FolioDiagnostics.record('DRIVE_FOLDER_FAILED');
  }
};
$('disconnectDrive').onclick=()=>{
  FolioDrive.disconnect();lastDriveRevision='';
  $('driveStatus').textContent='Disconnected. No authorization token is stored.';
  $('driveFiles').replaceChildren();$('chooseJob').replaceChildren(new Option('Disconnected',''));health();
};
$('chooseLocalDrive').onclick=async()=>{
  try{
    const folder=await FolioDrive.chooseDesktopFolder();
    FolioDiagnostics.record('LOCAL_FOLDER_GRANTED','ok');
    $('driveStatus').textContent='Local folder selected: '+folder+
      '. Choose the EJ Resume folder synced by Google Drive for desktop.';
    if($('visual').checked)maybeAutoSave();
  }catch(e){$('driveStatus').textContent=e.message;
    FolioDiagnostics.record('LOCAL_FOLDER_FAILED');}
};
function driveEligible(){
  if(!output||!ready()||job.demo||!$('visual').checked)
    throw Error('Use a real Gate 1-approved job, verified source and checked two-page preview first.');
  const checks=FolioATS.exportChecks(job,output);
  if(checks.some(x=>x.severity==='block'))
    throw Error('Source ATS checks have blocking issues. Review date/contact fields first.');
  const mapped=FolioATS.mapRequirements(job.requirements||job.posting,job.profile,job.ratings);
  const coverage=FolioATS.coverage(mapped);
  if(mapped.some(x=>x.kind==='Requirement'&&x.mandatory&&(!x.reviewed||x.state!=='Supported')))
    throw Error('A mandatory qualification is missing or not marked Supported and reviewed.');
  if(coverage.percent===null||coverage.percent<50)
    throw Error('Reviewed core qualification coverage must reach 50% before export handoff.');
}
async function saveApprovedPackage(){
  if(driveBusy)return;
  driveBusy=true;$('saveDrive').disabled=true;
  $('driveStatus').textContent='Checking requirements and saving approved files...';
  try{
    driveEligible();
    const checks=FolioATS.exportChecks(job,output);
    const handoff=FolioATS.handoff(job,
      {pdf:output.filename,docx:output.docx_filename},checks,job.ratings);
    const snapshot=JSON.stringify(job),draft=clone(job),files=output;
    const current=()=>files===output&&$('visual').checked&&snapshot===JSON.stringify(job);
    await checkSources(draft);
    handoff.job.postingSha256=await FolioDrive.sha(draft.posting);
    if(!current())throw Error('Review changed. Check both files again.');
    const saved=await FolioDrive.savePackage(draft,files,handoff,current);
    if(!current())throw Error('Review changed. Inspect earlier files before continuing.');
    verifiedManifest={...saved.manifest,handoffFileId:saved.files?.[2]?.id||null};
    if(saved.key===lastDriveRevision){
      $('driveStatus').textContent='Already saved this reviewed revision to '+(saved.folderUrl||'the synced folder')+'.';
    }else{
      lastDriveRevision=saved.key;
      $('driveStatus').textContent='Saved '+saved.files.length+
        ' files ('+saved.files.filter(f=>f.reused).length+
        ' existing reused). Gate 2 is still pending.';
    }
    $('driveFiles').replaceChildren();
    for(const file of saved.files){
      const p=node('p','',$('driveFiles'));
      if(file.webViewLink){
        const a=node('a',file.name,p);a.href=file.webViewLink;
        a.target='_blank';a.rel='noopener noreferrer';
      }else node('span',file.name+' (local folder)',p);
    }
    if(saved.folderUrl&&draft.tracker){
      try{
        await FolioTracker.record(draft.tracker,saved,current);
        if(current()){job.trackerFilesRecorded=true;$('driveStatus').textContent+=' Verified tracker links for '+draft.jobId+'.';}
      }catch(err){
        $('driveStatus').textContent='Files verified in Drive. Tracker sync incomplete. '+err.message+' Retry Save after checking the tracker.';
      }
    }else if(!saved.folderUrl)$('driveStatus').textContent='Local copies verified. Cloud sync and tracker links unconfirmed.';
    FolioDiagnostics.record('DRIVE_SAVE_OK','ok');
    report();updateAgentStatus();
  }catch(e){
    $('driveStatus').textContent=e.message+
      ' No application was submitted; local PDF/DOCX download remains available.';
    FolioDiagnostics.record('DRIVE_SAVE_FAILED');
  }finally{driveBusy=false;$('saveDrive').disabled=false;updateAgentStatus();}
}
function maybeAutoSave(){
  if($('autoDrive').checked && FolioDrive.enabled() &&
    (FolioDrive.isConnected()||FolioDrive.usingDesktop()) &&
    output && !job.demo && $('visual').checked)saveApprovedPackage();
}
$('saveDrive').onclick=saveApprovedPackage;
$('diagnostics').onclick=()=>jsonFile('Folio_diagnostics_v'+FolioDiagnostics.VERSION+'.json',
  FolioDiagnostics.report());
let extractedMaster='';
$('masterFile').onchange=async event=>{
  const file=event.target.files?.[0];
  if(!file)return;
  $('importWarnings').textContent='Extracting locally. No source approval is implied.';
  try{
    extractedMaster=await FolioImport.textFromFile(file);
    $('masterExtract').value=extractedMaster;
    $('importWarnings').textContent='Text extracted from '+file.name+
      '. Check original dates, line breaks, credentials, missing details and any extraction errors before building a draft.';
    FolioDiagnostics.record('MASTER_EXTRACT_OK','ok');
  }catch(e){$('importWarnings').textContent=e.message;
    FolioDiagnostics.record('MASTER_EXTRACT_FAILED');}
};
$('buildMaster').onclick=()=>{
  try{
    const candidate=FolioImport.candidateFromText($('masterExtract').value,
      job.profile?.version||'');
    $('profile').value=JSON.stringify(candidate.profile,null,2);
    $('profile').oninput();
    $('library').open=true;
    $('importWarnings').textContent=candidate.warnings.join('\n')+
      '\nDetected roles: '+candidate.detectedRoles+
      '. Fill missing fields and explicitly approve each verified bullet in JSON before comparing and applying.';
    FolioDiagnostics.record('MASTER_DRAFT_BUILT','ok');
  }catch(e){$('importWarnings').textContent=e.message;
    FolioDiagnostics.record('MASTER_DRAFT_FAILED');}
};
