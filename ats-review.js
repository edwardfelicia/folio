'use strict';
(function (host) {
  const copy = value => JSON.parse(JSON.stringify(value));
  const stop = new Set('the and with this that your our are for from have will should must required preferred minimum qualification qualifications experience work years year role job position ability including plus using use able strong excellent good knowledge understanding candidate team teams all about into their per via who when where how what as an in or of to at on by a is be it'.split(' '));
  function words(text) {
    return [...new Set((String(text||'').toLowerCase().match(/[a-z0-9]+(?:[.+#-][a-z0-9]+)*/g)||[])
      .filter(w=>w.length>2&&!stop.has(w)))];
  }
  function normalize(text) { return String(text||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim(); }
  function jobKey(employer,title) {
    const cleanCompany=normalize(employer).replace(/\b(the|inc|llc|ltd|pty)\b/g,'').replace(/\s+/g,' ').trim()||'unnamed';
    const rawTitle=String(title||'').replace(/\([^)]*\)|\[[^\]]*\]/g,' ');
    const cleanRole=normalize(rawTitle)
      .replace(/\b(remote|philippines|part time|full time|parttime|fulltime|usd|php|hour|hours|hourly|hr|month|monthly|salary|pay|rate)\b/g,' ')
      .replace(/\b\d+(?:k)?\b/g,' ')
      .replace(/\s+/g,' ').trim();
    return cleanCompany+'|'+cleanRole;
  }
  function digest(text) {
    // Local deterministic non-cryptographic fingerprint to detect stale posting text; not authentication.
    let h=2166136261;
    for (const c of String(text||'')) {h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
    return (h>>>0).toString(16).padStart(8,'0');
  }
  function classify(line) {
    if (/\b(apply|submit|send|email|attach|subject line|cover letter|application form|loom|video introduction)\b/i.test(line))return 'Instruction';
    if (/\b(preferred|desirable|nice to have|bonus|plus|advantage|ideally)\b/i.test(line))return 'Preference';
    return 'Requirement';
  }
  const qualificationHeading=/^(?:what we (?:look for|are looking for)|requirements?|qualifications?|minimum qualifications?|preferred qualifications?|must[- ]haves?|you (?:have|bring)|who you are|skills (?:and experience|required)|experience required)\s*:?\s*$/i;
  const nonQualificationHeading=/^(?:about (?:us|the role|you)|company|overview|benefits?|perks?|what we offer|how to apply|application process|responsibilities|your (?:responsibilities|tasks|role)|what you(?:'ll| will) do|process|salary|compensation|our team|job description)\s*:?\s*$/i;
  function postingLines(posting){
    const raw=String(posting||'').replace(/\r/g,'').split(/\n/);
    const out=[];let section='unknown';
    for(const line of raw){
      const value=line.trim().replace(/^\s*(?:[-*•]|\d+[.)])\s*/,'').trim();
      if(!value)continue;
      const isQual=qualificationHeading.test(value),isOther=nonQualificationHeading.test(value);
      const genericHeading=/^.{3,70}:$/.test(value)&&!/[.!?]/.test(value.slice(0,-1));
      if(isQual)section='qualification';
      else if(isOther||genericHeading)section='other';
      const heading=isQual||isOther||genericHeading;
      const segments=heading?[value]:value.split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean);
      for(const text of segments){
        const preferred=/\b(preferred|desirable|nice to have|bonus|advantage|ideally)\b/i.test(text);
        const direct=/\b(must|required|minimum|mandatory|essential|at least|proficient|experience with|years? of experience)\b/i.test(text);
        const kind=heading?'Instruction':section==='other'?'Instruction':
          preferred?'Preference':section==='qualification'||direct?'Requirement':'Instruction';
        out.push({text,kind,mandatory:kind==='Requirement'&&/\b(must|required|minimum|mandatory|essential|at least)\b/i.test(text)});
      }
    }
    return out;
  }
  function requirements(posting){
    return postingLines(posting).map((r,i)=>({...r,id:'req-'+(i+1),
      key:'line-'+digest(normalize(r.text))}));
  }
  function markOtherInstructions(decisions=[],posting=''){
    const lines=requirements(posting),lookup=new Map(decisions.map(x=>[x.key||normalize(x.text||''),x]));
    return lines.map(r=>{
      const previous=lookup.get(r.key)||lookup.get(normalize(r.text))||{};
      if(r.kind==='Requirement'||r.kind==='Preference')
        return {...previous,id:r.id,key:r.key,text:r.text,kind:previous.kind||r.kind};
      return {...previous,id:r.id,key:r.key,text:r.text,kind:'Instruction',state:'Unverified',
        reviewed:false,evidenceId:null};
    });
  }
  function evidencePool(profile) {
    const pool=[];
    if(!profile || !Array.isArray(profile.roles))return pool;
    for(const field of ['headline','summary','skills','certifications','education']) {
      if(profile[field]) pool.push({id:'source/'+field,text:profile[field],approved:true});
    }
    for(const role of profile.roles)for(const bullet of role.bullets||[]) {
      if(bullet.approved===true)pool.push({id:role.id+'/'+bullet.id,text:bullet.text,approved:true});
    }
    return pool;
  }
  function mapRequirements(posting, profile, decisions=[]) {
    const pool=evidencePool(profile);
    const overrides = new Map(decisions.flatMap((r,i)=>[[r?.key||'line-'+digest(normalize(r?.text||'')),r],[r?.id||'req-'+(i+1),r]]));
    return requirements(posting).map((r,i)=>{
      const tokens=words(r.text);
      const candidates=pool.map(e=>{
        const overlap=tokens.filter(w=>words(e.text).includes(w));
        return {...e,overlap};
      }).sort((a,b)=>b.overlap.length-a.overlap.length);
      const best=candidates[0]||null;
      const prior=overrides.get(r.key)||overrides.get(r.id)||{};
      const candidate=best?.overlap.length?best.id:null;
      const evidenceId=prior.evidenceId===undefined?candidate:pool.find(e=>e.id===prior.evidenceId)?.id||null;
      const decision=['Supported','Partial','Unverified','Missing'].includes(prior.state)?prior.state:'Unverified';
      const kind=['Requirement','Preference','Instruction'].includes(prior.kind)?prior.kind:r.kind;
      return {...r,kind,state:decision,evidenceId,candidateId:candidate,
        candidateTerms:best?.overlap||[],reviewed:prior.reviewed===true&&decision!=='Unverified'&&(decision==='Missing'||!!evidenceId),
        reviewerNote:String(prior.reviewerNote||'')};
    });
  }
  function coverage(mapped) {
    const relevant=mapped.filter(r=>r.kind==='Requirement');
    const score=relevant.reduce((n,r)=>n+(r.reviewed?(r.state==='Supported'?1:r.state==='Partial'?.5:0):0),0);
    return {earned:score,total:relevant.length,percent:relevant.length?Math.round(score*1000/relevant.length)/10:null,
      unknown:relevant.filter(r=>!r.reviewed||r.state==='Unverified').length,
      mandatoryGaps:relevant.filter(r=>r.mandatory&&(!r.reviewed||!['Supported','Partial'].includes(r.state))).map(r=>r.id)};
  }
  function atsSourceChecks(profile) {
    const issues=[];
    if(!profile)return [{code:'SOURCE',severity:'block',detail:'Reviewed source required.'}];
    if(!/\S+@\S+\.\S+/.test(profile.contact||'')) issues.push({code:'EMAIL',severity:'block',detail:'Contact must contain a verified email.'});
    for(const role of profile.roles||[]) {
      for(const key of ['start','end']){
        const date=role[key];
        if(key==='end'&&date==='Present')continue;
        if(!/^[A-Z][a-z]{2} \d{4}$/.test(date||''))issues.push({code:'DATE',severity:'block',detail:role.id+': '+key+' must use Mon YYYY.'});
      }
    }
    if(/[\u2014]/.test(JSON.stringify(profile))) issues.push({code:'DASH',severity:'block',detail:'Remove em dashes.'});
    if(/(?:\+?\d[\s().-]*){9,}/.test(profile.contact||'')) issues.push({code:'PHONE',severity:'block',detail:'Phone number must not appear in public contact.'});
    return issues;
  }
  function exportChecks(job,output){
    const comparable = value => String(value||'')
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
      .replace(/\u2013/g,'-').replace(/\s+/g,' ').toLowerCase().trim();
    const issues=atsSourceChecks(job?.profile);
    if(!job?.profile||!output)return [...issues,
      {code:'EXPORT',severity:'block',detail:'A reviewed document export is required.'}];
    const text=comparable(output.text);
    for(const label of ['summary','experience','skills','education','certifications']){
      if(!text.includes(label))issues.push({code:'HEADING_'+label.toUpperCase(),
        severity:'block',detail:'Missing clear heading: '+label+'.'});
    }
    if(output.ats_checks?.pdf_pages!==2)
      issues.push({code:'PAGES',severity:'block',detail:'Resume must have two verified pages.'});
    for(const role of job.profile.roles||[]){
      const approved=new Map((role.bullets||[]).filter(b=>b.approved===true)
        .map(b=>[b.id,b.text]));
      for(const id of job.selected?.[role.id]||[]){
        const selected=approved.get(id);
        if(!selected)issues.push({code:'APPROVAL',severity:'block',
          detail:'Selected evidence was not approved: '+role.id+'/'+id});
        else if(!text.includes(comparable(selected)))
          issues.push({code:'CONTENT',severity:'block',
            detail:'Selected evidence missing from export: '+role.id+'/'+id});
      }
      for(const bullet of role.bullets||[]){
        if(bullet.approved===false && bullet.text?.length>28 &&
          text.includes(comparable(bullet.text)))
          issues.push({code:'UNAPPROVED',severity:'block',
            detail:'Unapproved text leaked into export: '+role.id+'/'+bullet.id});
      }
    }
    if(output.ats_checks?.browser_generated)
      issues.push({code:'BROWSER_PARSER',severity:'review',
        detail:'Independent employer-parser testing is still required; verify Word page count.'});
    return issues;
  }
  function duplicateDrafts(current,drafts=[]){
    if(!current?.employer||!current?.title)return [];
    const key=jobKey(current.employer,current.title);
    return drafts.filter(d=>d.id!==current.id&&
      (jobKey(d.employer,d.title)===key ||
        (!!d.url && !!current.url && normalize(d.url)===normalize(current.url))))
      .map(d=>({id:d.id,title:d.title,employer:d.employer,date:d.date||''}));
  }
  function handoff(job, files, checks, decisions) {
    const matches=mapRequirements(job.requirements||job.posting,job.profile,decisions);
    const summary=coverage(matches);
    return {schema:'folio.application-handoff.v1',generatedAt:new Date().toISOString(),
      job:{id:job.jobId||null,questions:job.questions||'',title:job.title,employer:job.employer||'',key:jobKey(job.employer,job.title),
        url:job.url||'',date:job.date||'',postingDigest:digest(job.posting)},
      approval:{gate1:job.proceed===true,gate2:'PENDING',submission:'NOT_SENT'},
      source:{driveVersion:job.sourceRef?.version||null,version:job.profile?.version||'',selected:copy(job.selected||{}),verified:job.verified===true},
      requirements:matches,coverage:summary,
      exports:{pdf:files?.pdf||null,docx:files?.docx||null},
      ats:{checks:checks||[],parserVerification:'pending external ATS validation'},
      privacy:'Local application planning record. Do not post publicly or submit automatically.'};
  }
  const api={words,normalize,jobKey,digest,classify,requirements,evidencePool,mapRequirements,coverage,atsSourceChecks,exportChecks,duplicateDrafts,postingLines,markOtherInstructions,handoff};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioATS=api;
})(typeof window!=='undefined'?window:null);
