'use strict';
/* Agent-friendly progressive workflow. This file has no authority to submit to an employer.
 * It never marks an unverified qualification Supported and never changes sharing. */
(function(host){
  const $=id=>document.getElementById(id);
  const info=(message,kind='info')=>{
    $('inlineNotice').textContent=String(message||'');
    $('inlineNotice').dataset.kind=kind;
    $('flowStatus').textContent=String(message||'');
  };
  function applyOverrides(){
    if(!job||job.demo)return;
    if(!job.overrides)job.overrides={};
    for(const [field,id] of [['headline','ovHeadline'],['summary','ovSummary'],['skills','ovSkills']])
      job.overrides[field]=$(id).value.trim();
    refresh();
    info('Only this job was updated; the master, Gate 1, requirement reviews and bullet picks are unchanged.');
  }
  let changeTimer=null;
  for(const id of ['ovHeadline','ovSummary','ovSkills']){
    $(id).addEventListener('input',()=>{
      clearTimeout(changeTimer);
      changeTimer=setTimeout(applyOverrides,240);
    });
  }
  function loadOverrides(){
    for(const [field,id] of [['headline','ovHeadline'],['summary','ovSummary'],['skills','ovSkills']])
      $(id).value=job?.overrides?.[field]||'';
  }
  function batchInstructions(){
    if(!job?.profile){info('Load and review the master source first.','error');return;}
    job.ratings=FolioATS.markOtherInstructions(job.ratings,job.requirements||job.posting);
    evidence();
    status('Unsaved');recoverCopy();
    info('Non-requirement lines were classified as Instruction. No qualifications were approved automatically.');
  }
  $('markInstructions').addEventListener('click',batchInstructions);
  $('showInstructions').addEventListener('change',()=>{
    if(job?.profile)evidence();
  });
  let running=false;
  async function runJob(){
    if(running)return;
    running=true;$('runJob').disabled=true;
    try{
      if(!job||job.demo||!job.title?.trim()||!job.posting?.trim())
        throw Error('Select a tracker job and check its actual posting first.');
      if(!job.profile){
        const remembered=readLocal('folio.master.v5');
        if(remembered?.profile&&remembered.ref){
          job.profile=clone(remembered.profile);
          job.selected=ids(job.profile);
          job.sourceRef=remembered.ref;
          job.verified=true;
          refresh();
        }else{
          await master();
          info('Review and approve the master once, then choose Run job again.');
          return;
        }
      }
      if(!job.verified)throw Error('Review the original master; source facts cannot be approved automatically.');
      if(!job.proceed)throw Error('Complete the existing Gate 1 Proceed decision first. Watch and Skip cannot run.');
      await checkSources(job);
      const previous=job.selected||{};
      const fit=FolioFast.fit(job.profile,job.requirements||job.posting,FolioATS,FolioBrowser,
        FolioFast.overrides(job),previous);
      job.selected=fit.selected;
      job.overrides={...FolioFast.overrides(job),
        priority:Object.entries(fit.selected).flatMap(([,v])=>v)};
      if(fit.dropped.length){
        job.autoOmitted=fit.dropped;
        info('A proposed two-page selection omits '+fit.dropped.length+
          ' lowest-match bullets. Review all omissions and approve before saving.');
      }else{job.autoOmitted=[];info('All approved bullets fit two pages; verify requirements and page layout.');}
      refresh();show('facts');recoverCopy();
      status('Unsaved');
    }catch(error){info(error.message,'error');
      FolioDiagnostics.record('RUN_JOB_FAILED');
    }finally{running=false;$('runJob').disabled=false;}
  }
  $('runJob').addEventListener('click',runJob);
  function compact(){
    let body;
    try{body=FolioFast.readStatus(job,FolioBrowser,FolioATS,verifiedPackage);}
    catch(e){body={schema:'folio.status.v1',status:'pending',issue:e.message};}
    $('compactStatus').textContent=JSON.stringify(body);
    return body;
  }
  $('copyStatus').onclick=async()=>{
    try{await navigator.clipboard.writeText(JSON.stringify(compact()));info('Status JSON copied.');}
    catch{info('Copy unavailable; select the JSON text above.','error');}
  };
  const observed=['status','issue','atsSummary','driveStatus','flowStatus'];
  const observer=new MutationObserver(()=>queueMicrotask(compact));
  observed.forEach(id=>{const e=$(id);if(e)observer.observe(e,{childList:true,characterData:true,subtree:true});});
  document.addEventListener('change',event=>{
    if(['chooseJob','proceed','visual','posting','drafts'].includes(event.target.id))queueMicrotask(compact);
  });
  function refreshWorkflow(){loadOverrides();compact();}
  // Public OAuth identifiers and the selected email hint may be persisted.
  $('googleAccount').value=FolioDrive.savedAccount();
  $('googleAccount').addEventListener('change',()=>{
    try{FolioDrive.setAccountHint($('googleAccount').value.trim());
      info('Account hint saved for future consent restoration. No OAuth token stored.');
    }catch(e){info(e.message,'error');}
  });
  const saveSetup=()=>{
    try{
      const client=$('googleClientId').value.trim();
      if(client)FolioDrive.setClientId(client);
      const api=$('googleApiKey').value.trim(),app=$('googleAppId').value.trim();
      if(api&&app)FolioDrive.setPickerConfig(api,app);
    }catch(e){info(e.message,'error');}
  };
  for(const id of ['googleClientId','googleApiKey','googleAppId'])
    $(id).addEventListener('change',saveSetup);
  // Best-effort silent restore. Never trigger a Picker from this path; a
  // consent screen is shown only after the operator clicks Connect.
  setTimeout(async()=>{
    if(!FolioDrive.getClientId())return;
    const restored=await FolioDrive.connectSilent();
    $('silentAuthStatus').textContent=restored?
      'Previously granted access restored for this browser session.':
      'Google could not silently restore access. Click Connect Google once; no file was changed.';
    if(restored){
      try{
        if(FolioDrive.selectedId('tracker')||readLocal('folio.tracker.v5'))
          await loadJobs(false,true);
      }catch(e){info('Tracker cannot load silently: '+e.message+'. Reconnect or reselect only if permission was revoked.');}
    }
    compact();
  },0);
  const api={info,compact,refreshWorkflow,runJob,loadOverrides};
  if(host)host.FolioFastUI=api;
  refreshWorkflow();
})(typeof window!=='undefined'?window:null);
