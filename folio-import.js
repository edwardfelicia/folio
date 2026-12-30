'use strict';
/* Extract uploaded master material locally; no automatic evidence approval.
   Optional pinned PDF.js and Mammoth clients run in the browser on demand. */
(function(host){
  const PDFJS='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFWORKER='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const MAMMOTH='https://cdn.jsdelivr.net/npm/mammoth@1.9.0/mammoth.browser.min.js';
  const promiseBySrc=new Map();
  function loadScript(url,globalName){
    if(typeof window==='undefined')throw Error('Browser required for document extraction.');
    if(window[globalName])return Promise.resolve(window[globalName]);
    if(!promiseBySrc.has(url)){
      const promise=new Promise((resolve,reject)=>{
        const tag=document.createElement('script');tag.src=url;tag.async=true;tag.crossOrigin='anonymous';
        tag.onload=()=>window[globalName]?resolve(window[globalName]):
          reject(Error('The document parser did not load.'));
        tag.onerror=()=>reject(Error('The document parser CDN was blocked. Try a local TXT export.'));
        document.head.append(tag);
      });
      promiseBySrc.set(url,promise);
    }
    return promiseBySrc.get(url);
  }
  async function textFromFile(file){
    if(!file || file.size>10*1024*1024)throw Error('Choose a résumé smaller than 10 MB.');
    const extension=(file.name.split('.').pop()||'').toLowerCase();
    if(extension==='txt'||extension==='md')return file.text();
    if(extension==='json'){
      const parsed=JSON.parse(await file.text());
      return JSON.stringify(parsed,null,2);
    }
    if(extension==='docx'){
      const mammoth=await loadScript(MAMMOTH,'mammoth');
      const response=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});
      if(!response.value?.trim())throw Error('DOCX parser found no selectable text.');
      return response.value;
    }
    if(extension==='pdf'){
      const lib=await loadScript(PDFJS,'pdfjsLib');
      lib.GlobalWorkerOptions.workerSrc=PDFWORKER;
      const document=await lib.getDocument({isEvalSupported:false,data:new Uint8Array(await file.arrayBuffer())}).promise;
      const pages=[];
      for(let n=1;n<=document.numPages;n++){
        const page=await document.getPage(n);
        const content=await page.getTextContent();
        const rows=new Map();
        for(const item of content.items){
          if(!item.str?.trim())continue;
          const y=Math.round(item.transform?.[5]||0);
          const current=rows.get(y)||[];
          current.push({x:item.transform?.[4]||0,s:item.str});
          rows.set(y,current);
        }
        const flattened=[...rows.entries()].sort((a,b)=>b[0]-a[0])
          .map(([,parts])=>parts.sort((a,b)=>a.x-b.x).map(x=>x.s.trim()).join(' ').trim());
        pages.push(flattened.join('\n'));
      }
      const result=pages.join('\n');
      if(!result.trim())throw Error('PDF has no selectable text. OCR is not enabled.');
      return result;
    }
    throw Error('Import a PDF, DOCX, TXT or JSON file.');
  }
  function section(text,starts,ends){
    const s=String(text||'').replace(/\r/g,'');
    const first=starts.exec(s);
    if(!first)return '';
    const rest=s.slice(first.index+first[0].length);
    const end=ends.exec(rest);
    return (end?rest.slice(0,end.index):rest).trim();
  }
  function candidateFromText(text,priorVersion=''){
    const lines=String(text||'').replace(/\r/g,'').split('\n')
      .map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
    if(!lines.length)throw Error('No résumé text was extracted.');
    const name=lines.find(s=>/^[A-Z][A-Z\s.'-]{5,65}$/.test(s) &&
      !/^(SUMMARY|PROFESSIONAL|EDUCATION|EXPERIENCE|SKILLS|SELECTED)/.test(s))||
      lines.find(s=>/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,4}$/.test(s))||'';
    const emailLine=lines.find(s=>/\S+@\S+\.\S+/.test(s))||'';
    const headline=lines.find(s=>s.toLowerCase().includes('project manager') &&
      s!==name && !/^\s*[•\-]/.test(s))||'';
    const summary=section(text,/\bSUMMARY\s*\n/i,/\n(?:PROFESSIONAL EXPERIENCE|EXPERIENCE|EMPLOYMENT HISTORY)\b/i);
    const experience=section(text,/\b(?:PROFESSIONAL EXPERIENCE|EXPERIENCE|EMPLOYMENT HISTORY)\s*\n/i,
      /\n(?:SELECTED WORK|SKILLS AND TOOLS|EDUCATION|SKILLS)\b/i);
    const skillText=section(text,/\b(?:SKILLS AND TOOLS|SKILLS)\s*\n/i,
      /\n(?:EDUCATION|CREDENTIALS|PROFESSIONAL CREDENTIALS|COMPLETED TRAINING)\b/i);
    const education=section(text,/\b(?:EDUCATION AND COMPLETED TRAINING|EDUCATION AND PROFESSIONAL CREDENTIALS|EDUCATION)\s*\n/i,/$(?![\s\S])/);
    const warning=[];
    if(!name)warning.push('Name not detected; copy from the exact source.');
    if(!emailLine)warning.push('Verified contact line not detected.');
    if(!summary)warning.push('Summary section not detected.');
    if(!skillText)warning.push('Skills section not detected.');
    if(!education)warning.push('Education/credentials section not detected.');
    const parts=experience.split(/\n+/).map(x=>x.trim()).filter(Boolean);
    const roles=[];let parent='',active=null,lastWasBullet=false;
    const month='(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
    const datePattern=new RegExp('^('+month+'\\s+\\d{4})\\s*-\\s*(Present|'+month+'\\s+\\d{4})(?:\\s*\\|.*)?$','i');
    const inlinePattern=new RegExp('^(.+?)\\s*\\|\\s*('+month+'\\s+\\d{4})\\s*-\\s*(Present|'+month+'\\s+\\d{4})$','i');
    for(let i=0;i<parts.length;i++){
      let line=parts[i];
      if(/^\S.+\|\s*(?:Contract|Part-time|Full-time)$/i.test(line)){
        parent=line.split('|')[0].trim();active=null;continue;
      }
      const inline=line.match(inlinePattern),standalone=line.match(datePattern);
      if(inline||standalone){
        const header=inline?inline[1]:parts[i-1]||'';
        const roleName=header.split('|').map(x=>x.trim());
        const role=parent&&inline?
          {company:parent,title:header}:
          {company:roleName[0]||'',title:roleName.slice(1).join(' | ')||''};
        const start=inline?inline[2]:standalone[1],end=inline?inline[3]:standalone[2];
        active={id:'r'+String(roles.length+1).padStart(2,'0'),company:role.company,
          title:role.title,start,end,bullets:[]};
        roles.push(active);lastWasBullet=false;
        if(!inline && i>0 && !parts[i-1].startsWith('•'))parent=role.company;
        continue;
      }
      if(/^(?:•|[-*])\s*/.test(line)){
        if(!active){warning.push('Evidence before a recognized role needs manual mapping.');continue;}
        line=line.replace(/^(?:•|[-*])\s*/,'').trim();
        if(!line){lastWasBullet=false;continue;}
        active.bullets.push({id:active.id+'b'+String(active.bullets.length+1).padStart(2,'0'),
          text:line,approved:false});
        lastWasBullet=true;continue;
      }
      if(active&&lastWasBullet && active.bullets.length &&
        !/^(?:PROFESSIONAL EXPERIENCE|EDWARD JOHN FELICIA|Concurrent roles|Page\s+\d)/i.test(line)){
        active.bullets.at(-1).text+=' '+line;
      }else if(active && /^(?:PROFESSIONAL EXPERIENCE|Page\s+\d)/i.test(line)){
        lastWasBullet=false;
      }
    }
    const viable=roles.filter(r=>r.bullets.length>0);
    if(viable.length!==roles.length)
      warning.push('Some roles have no detected bullets and need manual mapping.');
    if(!viable.length)warning.push('Could not map dated roles. Build source JSON manually from extracted text.');
    warning.push('All imported bullets are unapproved. Compare each detail with the original master before use.');
    const date=new Date().toISOString().slice(0,10);
    const profile={version:'Imported '+date+(priorVersion?' from '+priorVersion:''),name,
      contact:emailLine,headline,summary:summary.replace(/\s+/g,' ').trim(),
      skills:skillText.replace(/\s+/g,' ').trim(),
      certifications:'',education:education.replace(/\s+/g,' ').trim(),
      roles};
    if(education){
      profile.certifications=education.split(/(?=Career Essentials|Fundamentals|Atlassian|Scrum Foundation|Remote Work|ClickUp)/i)
        .slice(1).join(' ').trim() || '';
    }
    if(!profile.certifications)warning.push('Credentials not independently detected. Copy verified credentials from source or leave blank until resolved.');
    return {profile,warnings:warning,raw:text,
      approved:false,sourceIsUnverified:true,detectedRoles:viable.length};
  }
  const api={textFromFile,candidateFromText,PDFJS,MAMMOTH};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioImport=api;
})(typeof window!=='undefined'?window:null);
