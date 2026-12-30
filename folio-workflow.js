'use strict';
const D=FolioDrive,T=FolioTracker;
const notifyFlow=message=>$('flowStatus').textContent=message;
function action(work){
  return async event=>{
    try{await work(event);}catch(err){notifyFlow(err.message);FolioDiagnostics.record('WORKFLOW_FAILED');}
  };
}
$('proceed').onchange=action(async()=>{
  if($('proceed').checked&&!job.demo){
    if(!job.title.trim()||!job.posting.trim()){
      $('proceed').checked=false;throw Error('Verify the full posting and title first.');
    }
    const initial=job,identity=JSON.stringify(fields.map(k=>job[k]));
    $('proceed').checked=false;
    if(!job.profile&&readLocal(masterKey))await master();
    if(initial.id!==job.id||identity!==JSON.stringify(fields.map(k=>job[k])))return;
    if(!job.verified)throw Error('Review a master first, then confirm Proceed.');
    const before=revision;
    await checkSources(job);
    if(before!==revision)return;
    $('proceed').checked=true;
  }
  job.proceed=$('proceed').checked;refresh();
});
function health(){
  $('health').textContent=(D.isConnected()?'Google connected':D.usingDesktop()?'Local folder only':'Google disconnected')+
    ($('chooseJob').options.length>1?' · Refresh jobs before choosing':' · Tracker not loaded');
}
setInterval(health,30000);
$('rememberSetup').onclick=action(()=>{
  D.setClientId($('googleClientId').value.trim());
  D.setPickerConfig($('googleApiKey').value.trim(),$('googleAppId').value.trim());
  notifyFlow('Setup saved on this browser. Connect Google with Primary.');
});
const masterKey='folio.master.v5',backupKey='folio.recovery.v5',sheetKey='folio.tracker.v5';
function readLocal(k){try{return JSON.parse(localStorage.getItem(k)||'null');}catch{return null;}}
$('recoverOn').checked=!!readLocal(backupKey);
function recoverCopy(){
  if(!$('recoverOn').checked||!job||job.demo)return;
  try{localStorage.setItem(backupKey,JSON.stringify({...job,proceed:false}));}
  catch{notifyFlow('Recovery unavailable. Save a private job spec.');}
}
$('recoverOn').onchange=()=> $('recoverOn').checked?recoverCopy():localStorage.removeItem(backupKey);
$('recover').onclick=action(()=>{
  const j=readLocal(backupKey);
  if(!j)throw Error('No recovery copy on this browser.');
  if(leave())openJob({...j,proceed:false});
});
$('forget').onclick=()=>{
  [masterKey,backupKey,sheetKey].forEach(k=>localStorage.removeItem(k));
  $('recoverOn').checked=false;
  notifyFlow('Cleared remembered settings for jobs and sources. Saved drafts remain separate.');
};
function selectMaster(profile,ref){
  const masterChanged=!!job.profile && (
    job.profile.version!==profile.version ||
    (job.sourceRef?.version&&ref?.version&&job.sourceRef.version!==ref.version) ||
    (job.sourceRef?.hash&&ref?.hash&&job.sourceRef.hash!==ref.hash));
  const base=job.demo?{id:byId(),date:today(),title:'',employer:'',board:'',url:'',posting:''}:job;
  const oldSelected=base.selected||{},selected={};
  for(const role of profile.roles){
    const approved=new Set(role.bullets.filter(b=>b.approved).map(b=>b.id));
    const keep=(oldSelected[role.id]||[]).filter(id=>approved.has(id));
    selected[role.id]=keep.length?keep:role.bullets.filter(b=>b.approved).map(b=>b.id);
  }
  const ratings=base.demo?[]:
    FolioFast.keepDecisions(base.ratings||[],base.requirements||base.posting||'',FolioATS);
  const proceed=base.proceed===true&&!masterChanged;
  openJob({...base,profile,sourceRef:ref,selected,ratings,verified:true,demo:false,proceed});
  $('library').open=false;
  notifyFlow(masterChanged?
    'New master revision verified. Gate 1 must be approved again; unchanged requirement decisions and picks remain.':
    'Reviewed master loaded. Existing Gate 1 and requirement decisions were preserved.');
}
async function stageMaster(file,ref=null){
  const original=job;
  $('reviewMaster').replaceChildren();
  const text=await FolioImport.textFromFile(file);
  const json=/\.json$/i.test(file.name);
  const input=json?JSON.parse(text):FolioImport.candidateFromText(text);
  const p=clone(input.profile||input);
  if(!p.roles?.length)throw Error('No roles detected. Open the prepared JSON or correct the text in Source library.');
  if(original!==job)return;
  const box=$('reviewMaster');box.replaceChildren();
  if(!job.demo){job.verified=false;job.proceed=false;$('proceed').checked=false;refresh();}
  notifyFlow('Unapproved · '+file.name+(ref?' · Drive revision '+ref.version:'')+
    '\nCompare all fields with the latest confirmed original. Approve each usable bullet. Unchecked bullets stay excluded.');
  if(!json){
    const detail=node('details','',box);node('summary','Check extracted wording',detail);
    node('pre',text,detail);node('p',input.warnings.join(' '),box);
  }
  const version=p.version;
  let edited=false;
  function field(obj,k){
    const label=node('label',k[0].toUpperCase()+k.slice(1),box);
    const control=node('textarea','',label);control.rows=String(obj[k]||'').length>90?4:1;
    control.value=obj[k]||'';
    control.oninput=()=>{obj[k]=control.value;edited=true;confirmSource.checked=false;
      if(k==='text')obj.approved=false;
      for(const cb of box.querySelectorAll('input[data-bullet]')){cb.checked=false;cb.onchange();}
    };
  }
  for(const k of ['version','name','contact','headline','summary','skills','certifications','education'])field(p,k);
  const check=label=>{
    const el=node('label','',box);el.className='check';
    const cb=node('input','',el);cb.type='checkbox';el.append(label);return cb;
  };
  for(const [i,r] of p.roles.entries()){
    node('h2','Role '+(i+1)+' · '+r.id,box);
    for(const k of ['company','title','start','end'])field(r,k);
    if(!r.bullets.length)r.bullets.push({id:r.id+'b01',text:''});
    for(const b of r.bullets){
      b.approved=false;field(b,'text');
      const cb=check('Approve '+b.id);cb.dataset.bullet=b.id;cb.onchange=()=>{b.approved=cb.checked;};
    }
  }
  const confirmSource=check('I verified all fields, dates and selected evidence against the latest authoritative master.');
  const remember=check('Remember this reviewed copy and Drive file revision locally for future jobs.');
  remember.checked=true;
  node('button','Use reviewed master',box).onclick=action(()=>{
    validate(p);
    if(!confirmSource.checked||p.roles.some(r=>!r.bullets.some(b=>b.approved)))
      throw Error('Verify the profile and at least one bullet per role.');
    if(edited&&version===p.version)throw Error('Assign a new version to edited wording.');
    if(remember.checked)localStorage.setItem(masterKey,JSON.stringify({profile:p,ref}));
    else localStorage.removeItem(masterKey);
    selectMaster(p,ref);
  });
}
async function master(force=false){
  const cached=readLocal(masterKey),before=job;
  if(!force&&cached&&!cached.ref){
    notifyFlow('This source has no confirmed Drive revision. Review and select the actual master again.');
    return stageMaster(new File([JSON.stringify(cached.profile)],'remembered-master.json',{type:'application/json'}),null);
  }
  notifyFlow('Checking the remembered Master Resume revision in Primary Drive…');
  let id=!force&&cached?.ref?.id||D.selectedId('master');
  if(!id||force)id=await D.pick('master',!!force);
  let result;
  try{result=await D.readMaster(id);}
  catch(e){
    if(e.status!==403&&e.status!==404)throw e;
    notifyFlow('Drive no longer grants access to this master; select it again once.');
    id=await D.pick('master',true);
    result=await D.readMaster(id);
  }
  const {file,ref}=result;
  D.rememberId('master',id);
  if(before!==job)return;
  if(!force&&cached?.ref?.id===ref.id&&cached.ref.version===ref.version&&
    cached.ref.hash===ref.hash){
    return selectMaster(clone(cached.profile),ref);
  }
  await stageMaster(file,ref);
}
$('loadMaster').onclick=action(()=>master());
$('pickMaster').onclick=action(()=>master(true));
$('localMaster').onchange=action(e=>stageMaster(e.target.files[0]));
function newPosting(record,tracker){
  const cached=readLocal(masterKey);
  const p=cached?.profile&&cached?.ref?clone(cached.profile):null;
  const j={id:byId(),demo:false,proceed:false,verified:!!p,date:today(),
    profile:p,sourceRef:p?cached.ref:null,selected:p?ids(p):{},
    ratings:[],overrides:{},tracker};
  for(const k of ['board','title','employer','posting','url','questions','requirements','jobId'])
    j[k]=typeof record[k]==='string'?record[k]:'';
  if(!j.title)throw Error('Job title required.');
  openJob(j);
  $('library').open=false;
  notifyFlow(p?'Reviewed master reused from this browser. Verify posting and Gate 1.':
    'Load My Master once and approve the source, then Run job.');
}
async function loadJobs(force,passive=false){
  let sheet=!force&&readLocal(sheetKey)||D.selectedId('tracker');
  if(!sheet||force){
    if(passive)return;
    sheet=await D.pick('tracker',!!force);
  }
  notifyFlow('Checking Jobs, archives and Folio records…');
  let data;
  try{data=await T.read(sheet);}
  catch(e){
    if(e.status!==403&&e.status!==404||passive)throw e;
    notifyFlow('Tracker permission expired. Choose the existing tracker again once.');
    sheet=await D.pick('tracker',true);data=await T.read(sheet);
  }
  const {jobs}=data;
  D.rememberId('tracker',sheet);
  localStorage.setItem(sheetKey,JSON.stringify(sheet));
  const menu=$('chooseJob');
  menu.replaceChildren(new Option('Choose an open job ('+jobs.length+')',''));
  jobs.forEach((j,i)=>menu.add(new Option(j.employer+' · '+j.title+(j.duplicates.length?' · Check history':''),String(i))));
  menu.onchange=action(async()=>{
    const j=jobs[menu.value];
    if(!j||!leave())return;
    if(j.ambiguous)throw Error('Conflicting job IDs or intake URL. Resolve in the tracker.');
    newPosting({...j,jobId:j.id},{sheet,jobId:j.id,rowHash:await T.fingerprint(j)});
    $('history').textContent='Job '+j.id+' · '+j.previous+' previous packages\n'+
      (j.duplicates.length?'Check possible duplicates before Proceed\n'+j.duplicates.map(r=>r.join(' · ')).join('\n'):'No matching tracker or archive rows.')+
      (j.posting?'':'\nFull posting missing. Verify and supply it before Proceed.')+
      (j.requirements?'\nRequirements\n'+j.requirements:'')+(j.questions?'\nScreening\n'+j.questions:'');
    notifyFlow('Check the live posting. Watch or Skip stops preparation.');
  });
  health();notifyFlow('Tracker loaded. Only blank-status jobs with an ID and URL are selectable.');
}
$('sync').onclick=action(()=>loadJobs(false));
$('pickTracker').onclick=action(()=>loadJobs(true));
$('intakeFile').onchange=action(async e=>{
  const data=JSON.parse(await e.target.files[0].text());
  if(leave())newPosting(data,null);
});
$('exportJob').onclick=()=>jsonFile('Folio_intake.json',Object.fromEntries(
  [...fields,'jobId','requirements','questions'].map(k=>[k,job[k]||''])));
$('proof').onclick=()=>{
  if(output?.docx)download('Review_'+output.docx_filename,D.fromBase64(output.docx),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  else notifyFlow('Wait for the preview or resolve the rendering issue.');
};
async function checkSources(j){
  if(j.sourceRef){
    const m=await D.source(j.sourceRef.id);
    if(m.version!==j.sourceRef.version||m.sha256Checksum!==j.sourceRef.hash)
      throw Error('Drive master changed. Load and review it again.');
  }
  if(j.tracker)await T.check(j.tracker,await T.read(j.tracker.sheet));
}

new MutationObserver(()=>{
  $('setupStatus').textContent=$('driveStatus').textContent;
  health();
}).observe($('driveStatus'),{childList:true});
fetch('./example.json').then(r=>{if(!r.ok)throw Error('Example asset missing');return r.json()}).then(p=>{example=p;demo()});
