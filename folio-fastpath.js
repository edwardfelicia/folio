'use strict';
/* No source facts are invented or approved here. A job's cosmetic tailoring is
 * isolated from immutable master revisions and all user-reviewed decisions. */
(function(host){
  const clone=value=>JSON.parse(JSON.stringify(value));
  function ranked(profile,posting,ats,previous={}){
    const lines=ats.requirements(posting).filter(x=>x.kind==='Requirement'||x.kind==='Preference');
    const desired=[...new Set(lines.flatMap(l=>ats.words(l.text)))];
    const scores=new Map();
    for(const role of profile.roles||[])for(const bullet of role.bullets||[]){
      if(bullet.approved!==true)continue;
      const hit=ats.words(bullet.text).filter(word=>desired.includes(word)).length;
      scores.set(bullet.id,hit*4+((previous[role.id]||[]).includes(bullet.id)?1:0));
    }
    const ids={};
    for(const role of profile.roles||[]){
      ids[role.id]=(role.bullets||[]).filter(b=>b.approved===true)
        .sort((a,b)=>(scores.get(b.id)||0)-(scores.get(a.id)||0))
        .map(b=>b.id);
    }
    return {selected:ids,scores};
  }
  function fit(profile,posting,ats,renderer,overrides={},prior={}){
    const {selected,scores}=ranked(profile,posting,ats,prior);
    const chosen=clone(selected),dropped=[];
    const priority=[...scores.entries()].sort((x,y)=>y[1]-x[1]).map(([id])=>id);
    const check=()=>renderer.layout(profile,chosen,overrides);
    try{return {selected:chosen,dropped,priority,pages:check().length,exact:true};}
    catch(e){
      if(!/Page [12] exceeds/.test(e.message))throw e;
      let overflow=e;
      const sorted=(profile.roles||[]).flatMap(role=>
        (chosen[role.id]||[]).map(id=>({role:role.id,id,score:scores.get(id)||0})))
        .sort((a,b)=>a.score-b.score);
      for(const item of sorted){
        if(chosen[item.role].length<=1)continue;
        chosen[item.role]=chosen[item.role].filter(id=>id!==item.id);
        dropped.push(item.id);
        try{return {selected:chosen,dropped,priority,pages:check().length,exact:false};}
        catch(error){overflow=error;if(!/Page [12] exceeds/.test(error.message))throw error;}
      }
      throw overflow;
    }
  }
  function overrides(job){
    const safe=job.overrides||{};
    return {headline:String(safe.headline||'').trim(),summary:String(safe.summary||'').trim(),
      skills:String(safe.skills||'').trim(),priority:Array.isArray(safe.priority)?safe.priority.slice():[]};
  }
  function readStatus(job,renderer,ats,manifest=null){
    const matched=job?.profile&&job?.posting?
      ats.mapRequirements(job.requirements||job.posting,job.profile,job.ratings||[]):[];
    const coverage=ats.coverage(matched);
    let pageFit='not_checked',pageOverflow=null;
    if(job?.profile&&job?.selected)try{renderer.layout(job.profile,job.selected,overrides(job));pageFit='two_pages';}
      catch(e){pageFit='overflow_or_invalid';pageOverflow=e.message;}
    return {schema:'folio.status.v1',job:{id:job?.jobId||job?.id||null,
      gate1:job?.proceed===true,gate2:'PENDING',submitted:false},
      master:{id:job?.sourceRef?.id||null,version:job?.sourceRef?.version||job?.profile?.version||null},
      coverage:{percent:coverage.percent,unknown:coverage.unknown,mandatoryGaps:coverage.mandatoryGaps},
      pageFit,pageOverflow,selectedBulletCount:Object.values(job?.selected||{}).flat().length,
      saved:{pdf:manifest?.files?.[0]?.id||null,docx:manifest?.files?.[1]?.id||null,
        handoff:manifest?.files?.[2]?.id||null},
      sharingChanged:false};
  }
  function keepDecisions(oldDecisions,posting,ats){
    const old=new Map((oldDecisions||[]).map(x=>[x.key||'line-'+ats.digest(ats.normalize(x.text||'')),x]));
    return ats.requirements(posting).map((r)=>{
      const prev=old.get(r.key);
      return prev?{...prev,id:r.id,key:r.key,text:r.text}:{...r,state:'Unverified',reviewed:false};
    });
  }
  const api={ranked,fit,overrides,readStatus,keepDecisions};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioFast=api;
})(typeof window!=='undefined'?window:null);
