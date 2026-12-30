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
  validate(profile);
  const prior=job.demo?null:job.profile;
  const oldRef=job.demo?null:job.sourceRef;
  const masterChanged=!!prior && JSON.stringify(prior)!==JSON.stringify(profile) &&
    !(oldRef&&ref&&oldRef.id===ref.id&&oldRef.version===ref.version&&oldRef.hash===ref.hash);
  const priorBullets=new Map((prior?.roles||[]).flatMap(r=>
    r.bullets.map(b=>[r.id+'/'+b.id,b])));
  const selected={};
  for(const role of profile.roles){
    const old=(job.selected||{})[role.id]||[];
    selected[role.id]=old.filter(id=>{
      const current=role.bullets.find(b=>b.id===id),previous=priorBullets.get(role.id+'/'+id);
      return current?.approved===true && (!masterChanged||previous?.text===current.text);
    });
    if(!selected[role.id].length)
      selected[role.id]=role.bullets.filter(b=>b.approved===true).map(b=>b.id);
  }
  const retained=masterChanged?(job.ratings||[]).filter(decision=>{
    if(!decision.evidenceId)return true;
    if(String(decision.evidenceId).startsWith('source/')){
      const field=String(decision.evidenceId).slice(7);
      return !!prior && typeof profile[field]==='string' && prior[field]===profile[field];
    }
    const [roleId,bulletId]=String(decision.evidenceId).split('/');
    const bullet=profile.roles.find(r=>r.id===roleId)?.bullets.find(b=>b.id===bulletId);
    return bullet?.approved && priorBullets.get(roleId+'/'+bulletId)?.text===bullet.text;
  }):job.ratings||[];
  const original=job.demo?{id:byId(),date:today(),title:'',employer:'',board:'',url:'',posting:''}:job;
  openJob({...original,profile,sourceRef:ref,selected,ratings:retained,
    verified:true,demo:false,proceed:masterChanged?false:!!original.proceed});
  $('library').open=false;
  notifyFlow(masterChanged?'Master revision changed. Reconfirm Gate 1; unchanged reviewed evidence is retained.':
    'Reviewed master ready. Job-specific wording does not change this master.');
  updateAgentStatus?.();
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
  const oldBullets=new Map((readLocal(masterKey)?.profile?.roles||[]).flatMap(r=>r.bullets.map(b=>[r.id+'/'+b.id,b])));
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
      const approvedPreviously=oldBullets.get(r.id+'/'+b.id);
      b.approved=!!(approvedPreviously?.approved && approvedPreviously.text===b.text);field(b,'text');
      const cb=check('Approve '+b.id);cb.dataset.bullet=b.id;cb.checked=b.approved;cb.onchange=()=>{b.approved=cb.checked;};
    }
  }
  const confirmSource=check('I verified all fields, dates and selected evidence against the latest authoritative master.');
  const remember=check('Remember this reviewed copy in plain text on this personal browser for future jobs.');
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
  if(!D.isConnected()){
    // A token client may reuse prior consent. This call must be tied to the user's click.
    await D.ensureConnected();
  }
  const savedInput=$('masterId').value.trim();
  const chosen=force?await D.pick('master'):
    (savedInput?D.parseDriveId(savedInput):cached?.ref?.id||D.knownId('master')||await D.pick('master'));
  D.rememberId('master',chosen);
  $('masterId').value=chosen;
  notifyFlow('Checking saved master ID and revision...');
  let checked,actualId=chosen;
  try{checked=await D.source(actualId);}
  catch(err){
    if(err.status!==403&&err.status!==404)throw err;
    notifyFlow('The remembered master needs Google access again. Choose that exact file once.');
    actualId=await D.pick('master');checked=await D.source(actualId);
    D.rememberId('master',actualId);$('masterId').value=actualId;
  }
  if(before!==job)return;
  if(!force&&cached?.ref?.id===actualId&&
     String(cached.ref.version)===String(checked.version)&&
     cached.ref.hash===checked.sha256Checksum){
    return selectMaster(clone(cached.profile),cached.ref);
  }
  const {file,ref}=await D.readMaster(actualId);
  if(before!==job)return;
  await stageMaster(file,ref);
}
$('loadMaster').onclick=action(()=>master());
$('pickMaster').onclick=action(()=>master(true));
$('localMaster').onchange=action(e=>stageMaster(e.target.files[0]));
function newPosting(record,tracker){
  const cached=readLocal(masterKey);
  const p=cached?.profile||null;
  const j={id:byId(),demo:false,proceed:false,verified:!!p,date:today(),
    profile:p,sourceRef:cached?.ref||null,selected:p?ids(p):{},ratings:[],tracker};
  for(const k of ['board','title','employer','posting','url','questions','requirements','jobId'])
    j[k]=typeof record[k]==='string'?record[k]:'';
  if(!j.title)throw Error('Job title required.');
  openJob(j);
  $('library').open=false;
}
async function loadJobs(force){
  if(!D.isConnected())await D.ensureConnected();
  const sheet=!force&&(readLocal(sheetKey)||D.knownId('tracker'))||await D.pick('tracker');
  notifyFlow('Checking Jobs, archives and Folio records…');
  let trackerId=sheet, data;
  try{data=await T.read(trackerId);}
  catch(err){
    if(err.status!==403&&err.status!==404)throw err;
    notifyFlow('The remembered tracker needs Google access again. Choose it once.');
    trackerId=await D.pick('tracker');data=await T.read(trackerId);
  }
  const {jobs}=data;
  localStorage.setItem(sheetKey,JSON.stringify(trackerId));D.rememberId('tracker',trackerId);
  const menu=$('chooseJob');
  menu.replaceChildren(new Option('Choose an open job ('+jobs.length+')',''));
  jobs.forEach((j,i)=>menu.add(new Option(j.employer+' · '+j.title+(j.duplicates.length?' · Check history':''),String(i))));
  menu.onchange=action(async()=>{
    const j=jobs[menu.value];
    if(!j||!leave())return;
    if(j.ambiguous)throw Error('Conflicting job IDs or intake URL. Resolve in the tracker.');
    newPosting({...j,jobId:j.id},{sheet:trackerId,jobId:j.id,rowHash:await T.fingerprint(j)});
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

$('masterId').value=D.knownId('master')||readLocal(masterKey)?.ref?.id||'';
$('masterId').onchange=()=>{
  try{
    const id=D.parseDriveId($('masterId').value);
    D.rememberId('master',id);$('masterId').value=id;
    notifyFlow('Prepared master file ID saved on this browser.');
  }catch(e){notifyFlow(e.message);}
};
$('googleAccountHint').value=D.getHint();
$('googleAccountHint').onchange=()=>{
  try{D.setHint($('googleAccountHint').value);notifyFlow('Google account hint saved.');}
  catch(e){notifyFlow(e.message);}
};
for(const id of ['googleClientId','googleApiKey','googleAppId']){
  $(id).addEventListener('change',()=>{
    try{
      if(id==='googleClientId')D.setClientId($(id).value.trim());
      else if($('googleApiKey').value.trim()&&$('googleAppId').value.trim())
        D.setPickerConfig($('googleApiKey').value.trim(),$('googleAppId').value.trim());
      notifyFlow('Connection settings saved locally (no token or password).');
    }catch(e){notifyFlow(e.message);}
  });
}
D.resumeWithoutPrompt().then(ok=>{
  notifyFlow(ok?'Google access reused. Pick a job to continue.':
    'Use Connect Google if this browser needs a new token. Setup IDs remain saved.');
  health();
}).catch(()=>{});
$('runJob').onclick=action(async()=>{
  if(job.demo||!job.title.trim()||!job.posting.trim())
    throw Error('Choose a real tracker job and paste its full posting.');
  if(!job.profile){await master();if(!job.profile)return;}
  if(!job.verified)throw Error('Approve the current master source first.');
  if(!job.proceed)throw Error('Gate 1 Proceed is required for this exact posting.');
  await checkSources(job);
  const picked=FolioFit.pick(job);
  job.selected=picked.selected;
  if(!picked.fit.fit)
    throw Error('Page '+picked.fit.page+' over by '+picked.fit.overBy+
      ' points even after preserving one bullet per role. Review the candidate list.');
  refresh();
  show('facts');
  notifyFlow('Job prepared with '+Object.values(picked.selected).flat().length+
    ' approved bullets. '+picked.dropped.length+' low-priority candidates omitted for page fit.'+
    ' Verify mandatory qualification decisions, review both files and approve saving.');
});
