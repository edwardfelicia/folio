'use strict';
/* Deterministic resume paragraph parser. It proposes, never approves, career facts.
   Special attention to company + dated role headers, standalone bullet glyphs and PDF page headers. */
(function(host){
  const months='Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
  const dt='(?:'+months+')\\s+\\d{4}';
  const range=new RegExp('^('+dt+')\\s*[-–]\\s*(Present|'+dt+')(?:\\s*\\|\\s*.*)?$','i');
  const roleInline=new RegExp('^(.+?)\\s*\\|\\s*('+dt+')\\s*[-–]\\s*(Present|'+dt+')(?:\\s*\\|.*)?$','i');
  const clean=s=>String(s||'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
  const lower=s=>clean(s).toLowerCase();
  const slug=s=>lower(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,38);
  function extract(text,priorVersion=''){
    if(!String(text||'').trim())throw Error('No extractable master résumé text. Use the prepared Folio JSON draft.');
    const raw=String(text).replace(/\r/g,'');
    const lines=raw.split(/\n+/).map(clean).filter(Boolean).filter(s=>
      !/^\s*(?:Edward John Felicia\s*\|\s*Resume\s*\d+\s*\/\s*\d+|Page\s+\d+\s*(?:of|\/)\s*\d+)\s*$/i.test(s) &&
      !/^mailto:|^https?:\/\/|^PROFESSIONAL EXPERIENCE\s*\(CONTINUED\)$/i.test(s));
    const textAll=lines.join('\n');
    const start=lines.findIndex(x=>/^PROFESSIONAL EXPERIENCE\b/i.test(x));
    const stop=lines.findIndex((x,i)=>i>start&&/^(?:SELECTED WORK|SKILLS AND TOOLS|EDUCATION AND)\b/i.test(x));
    if(start<0||stop<0)throw Error('Professional Experience section missing. Use the prepared Folio master JSON.');
    const exp=lines.slice(start+1,stop);
    const heads=lines.slice(0,start);
    const name=heads.find(s=>/^[A-Z\s.'-]{8,65}$/.test(s)&&!/^(SUMMARY|PROFESSIONAL)/i.test(s))||'';
    const contact=heads.find(s=>/\S+@\S+\.\S+/.test(s))||'';
    const headline=heads.find(s=>/project manager|operations|delivery manager/i.test(s)&&s!==name)||'';
    const headSummary=heads.findIndex(s=>/^SUMMARY$/i.test(s));
    const summary=headSummary>=0?heads.slice(headSummary+1).join(' '):'';
    const skillsAt=lines.findIndex((s,i)=>i>=stop&&/^SKILLS AND TOOLS|^SKILLS$/i.test(s));
    const eduAt=lines.findIndex((s,i)=>i>skillsAt&&/^EDUCATION\b/i.test(s));
    const skills=skillsAt>=0?lines.slice(skillsAt+1,eduAt>0?eduAt:undefined).join(' '):'';
    const training=eduAt>=0?lines.slice(eduAt+1).filter(s=>!/^EDWARD JOHN FELICIA|^Concurrent roles/i.test(s)).join(' '):'';
    const splitCredential=training.search(/\b(?:Career Essentials|Fundamentals of Predictive|Atlassian Agile|The Basics of Scrum|Scrum Foundation|Remote Work Professional|ClickUp Novice)\b/i);
    const education=splitCredential>0?training.slice(0,splitCredential).trim():training;
    const certifications=splitCredential>=0?training.slice(splitCredential).trim():'';
    const roles=[],warnings=[];
    let company='',companyHeading='',role=null,lastWasBullet=false,expectBullet=false,companyDate=null;
    function createRole(title,start,end){
      const stable=slug(company+' '+title+' '+start)||'imported-role';
      let id=stable,k=1;while(roles.some(r=>r.id===id))id=stable+'-'+(++k);
      role={id,company,title,start,end,bullets:[]};
      roles.push(role);lastWasBullet=false;expectBullet=false;
    }
    const sectionHeader=/^(?:PROFESSIONAL EXPERIENCE|SELECTED WORK|SUMMARY|SKILLS|EDUCATION|Concurrent roles)\b/i;
    for(let i=0;i<exp.length;i++){
      let line=exp[i];
      if(sectionHeader.test(line) || /^EDWARD JOHN FELICIA$/.test(line))continue;
      if(/^•$|^[-*]$/.test(line)){expectBullet=true;continue;}
      const bullet=/^(?:•|[-*])\s*(\S.*)$/.exec(line);
      if(bullet||expectBullet){
        expectBullet=false;
        if(!role){warnings.push('Bullet before a dated role; review source.');lastWasBullet=false;continue;}
        const text=clean(bullet?bullet[1]:line);
        role.bullets.push({id:role.id+'-b'+String(role.bullets.length+1).padStart(2,'0'),
          text,approved:false});
        lastWasBullet=true;continue;
      }
      const dated=roleInline.exec(line);
      if(dated){
        const before=clean(dated[1]);
        const startDate=dated[2],endDate=dated[3];
        if(!company||/^[\w .,&!'()/-]+\s*\|\s*(Contract|Part-time|Full-time)$/i.test(companyHeading))
          company=company||before;
        // A dated role under a group company is not a new employer.
        if(companyHeading && /\|\s*(Contract|Part-time|Full-time)$/i.test(companyHeading) && before!==company)
          createRole(before,startDate,endDate);
        else if(companyHeading && before.includes(company+' | '))
          createRole(before.split('|').slice(1).join(' | ').trim(),startDate,endDate);
        else if(companyHeading && before===company)
          {role=null;warnings.push('Role title not independently detected for '+company+'. Review the original PDF or use the prepared JSON.');}
        else if(companyHeading && before!==company && lastWasBullet===false &&
                /\b(?:Project Manager|Trainee|Supervisor|Consultant)\b/i.test(before))
          createRole(before,startDate,endDate);
        else {
          const parts=before.split('|').map(clean);
          if(parts.length>1){company=parts[0];createRole(parts.slice(1).join(' | '),startDate,endDate);}
          else {company=company||before;createRole(before,startDate,endDate);}
        }
        lastWasBullet=false;continue;
      }
      const unadorned=range.exec(line);
      if(unadorned){
        if(companyHeading){
          const parts=companyHeading.split('|').map(clean);
          if(/^(?:Contract|Part-time|Full-time)$/i.test(parts.at(-1)) && parts.length===2){
            company=parts[0];companyDate=[unadorned[1],unadorned[2]];role=null;
          }else {
            company=parts[0];
            if(parts.slice(1).join(' | '))createRole(parts.slice(1).join(' | '),unadorned[1],unadorned[2]);
            else {role=null;warnings.push('Missing title under '+company+'. Use prepared JSON.');}
          }
        }else warnings.push('Date without preceding company: '+line);
        lastWasBullet=false;continue;
      }
      // Undated employer header followed by a separate date line.
      if(i+1<exp.length && range.test(exp[i+1])){
        companyHeading=line;
        company=line.split('|')[0].trim();
        lastWasBullet=false;continue;
      }
      // Wrapped experience bullet content, not a new company or date.
      if(role && lastWasBullet && role.bullets.length &&
         !/^(?:Digital Project Manager|PROFESSIONAL EXPERIENCE)/i.test(line)){
        role.bullets.at(-1).text+=' '+line;
      }else if(line.includes('|') && !companyHeading){
        companyHeading=line;
        company=line.split('|')[0].trim();
      }else if(!role)warnings.push('Unmapped experience line: '+line.slice(0,65));
    }
    // Concurrent contracts may be listed in source presentation order, not strict chronological order.
    // Sort roles by their verified start dates for Folio's descending chronology check.
    roles.sort((a,b)=>Date.parse('1 '+b.start)-Date.parse('1 '+a.start));
    const num=roles.reduce((n,r)=>n+r.bullets.length,0);
    if(!roles.length||!num)throw Error('Master PDF extraction did not map roles and bullets ('+
      roles.length+' roles, '+num+' bullets). Use the prepared master JSON instead of rebuilding by hand.');
    if(roles.some(r=>!r.bullets.length))warnings.push('Some dated roles had no detected bullets. Check against the source PDF.');
    if(!contact)warnings.push('No verified contact detected; review the source file.');
    if(!certifications)warnings.push('No credentials section independently detected.');
    warnings.push('All imported bullets are UNAPPROVED until checked against the original master.');
    const stamp=new Date().toISOString().slice(0,10);
    return {profile:{version:'PDF extracted '+stamp+(priorVersion?' from '+priorVersion:''),name,
      headline,contact,summary,roles,skills,education,certifications},warnings,
      raw:raw,approved:false,sourceIsUnverified:true,detectedRoles:roles.length,detectedBullets:num};
  }
  const api={extract};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioMasterParser=api;
})(typeof window!=='undefined'?window:null);
