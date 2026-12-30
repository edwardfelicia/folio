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
    if(!lines.length)throw Error('No résumé text detected. Open your prepared master JSON instead.');
    const cleanLines=lines.filter(line=>!
      /^(?:Edward John Felicia\s*\|\s*Resume\s+\d+\s*\/\s*\d+|PROFESSIONAL EXPERIENCE\s*\(CONTINUED\)|https?:\/\/|mailto:)/i.test(line));
    const findHeading=s=>new RegExp('^'+s+'(?:\\s*\\(CONTINUED\\))?$','i');
    const start=cleanLines.findIndex(s=>/^(?:PROFESSIONAL )?EXPERIENCE$/i.test(s));
    const stop=cleanLines.findIndex((s,i)=>i>start&&/^(SELECTED WORK|SKILLS(?: AND TOOLS)?|CERTIFICATIONS|EDUCATION)/i.test(s));
    const body=start>=0?cleanLines.slice(start+1,stop>start?stop:undefined):[];
    const warnings=[];
    if(start<0)warnings.push('Professional Experience heading not detected; use the prepared master JSON.');
    const name=cleanLines.find(s=>/^[A-Z][A-Z\s.'-]{5,65}$/.test(s)&&
      !/^(SUMMARY|PROFESSIONAL|EDUCATION|EXPERIENCE|SKILLS|SELECTED)/.test(s))||'';
    const contact=cleanLines.find(s=>/\S+@\S+\.\S+/.test(s))||'';
    const headline=cleanLines.find(s=>/project manager|operations/i.test(s)&&
      !s.includes('@')&&!s.includes('| Resume')&&s!==name)||'';
    const segment=(heading,endings)=>{
      const a=cleanLines.findIndex(s=>heading.test(s));
      if(a<0)return '';
      let b=cleanLines.findIndex((s,i)=>i>a&&endings.test(s));
      if(b<a)b=cleanLines.length;
      return cleanLines.slice(a+1,b).join(' ').trim();
    };
    const summary=segment(/^SUMMARY$/i,/^(?:PROFESSIONAL )?EXPERIENCE(?:\s*\(CONTINUED\))?$/i);
    const skills=segment(/^SKILLS(?: AND TOOLS)?$/i,/^(?:CERTIFICATIONS|EDUCATION)/i);
    const education=segment(/^EDUCATION(?: AND (?:COMPLETED TRAINING|PROFESSIONAL CREDENTIALS))?$/i,/^SELECTED WORK$/i);
    const sectionEducation=education||'';
    const certMatch=sectionEducation.match(/(?:Career Essentials|Fundamentals of Predictive|Atlassian Agile|Scrum Foundation|Remote Work Professional|ClickUp Novice)[\s\S]*/i);
    const certifications=certMatch?.[0]||'';
    const month='(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
    const datePart='('+month+'\\s+\\d{4})\\s*[-–]\\s*(Present|'+month+'\\s+\\d{4})';
    const dateOnly=new RegExp('^'+datePart+'(?:\\s*\\|.*)?$','i');
    const inline=new RegExp('^(.+?)\\s*\\|\\s*'+datePart+'(?:\\s*\\|.*)?$','i');
    const roles=[];let parent='',parentHeader='',active=null,newBullet=false;
    const nameRx=/^[A-Z][A-Z\s.-]{8,70}$/;
    function create(company,title,start,end){
      if(!company||!title||!start||!end)return null;
      const id='r'+String(roles.length+1).padStart(2,'0');
      const record={id,company,title,start,end,bullets:[]};
      roles.push(record);active=record;newBullet=false;
      return record;
    }
    for(let i=0;i<body.length;i++){
      let line=body[i];
      if(/^(?:EDWARD JOHN FELICIA|Concurrent roles above|Digital Project Manager\s*\|)/i.test(line))continue;
      if(/^(?:•|[-*])\s*$/.test(line)){newBullet=true;continue;}
      if(/^(?:•|[-*])\s*\S/.test(line)){
        line=line.replace(/^(?:•|[-*])\s*/,'');
        if(!active){warnings.push('Found a bullet without a role: '+line.slice(0,40));continue;}
        active.bullets.push({id:active.id+'b'+String(active.bullets.length+1).padStart(2,'0'),
          text:line,approved:false});
        newBullet=false;
        continue;
      }
      if(newBullet){
        if(active)active.bullets.push({id:active.id+'b'+String(active.bullets.length+1).padStart(2,'0'),
          text:line,approved:false});
        else warnings.push('Unassigned bullet near '+line.slice(0,40));
        newBullet=false;
        continue;
      }
      if(active?.bullets.length&&/^[a-z]/.test(line)){
        active.bullets.at(-1).text+=' '+line;
        continue;
      }
      const nextLine=body[i+1]||'';
      // Folio-generated PDFs use a standalone company name followed by
      // title | start - end. Do not append that company to the previous bullet.
      if(!/^(?:•|[-*])\s*/.test(line)&&inline.test(nextLine)){
        parent=line.split('|')[0].trim();parentHeader=line;active=null;
        continue;
      }
      const inlined=line.match(inline),dated=line.match(dateOnly);
      if(inlined){
        const title=inlined[1].trim();
        create(parent||parentHeader.split('|')[0].trim(),title,inlined[2],inlined[3]);
        continue;
      }
      if(dated){
        const header=body[i-1]||'';
        const next=body[i+1]||'';
        // Company date-range followed by named overlapping roles is not a standalone role.
        if(inline.test(next)&&(/\|\s*(?:Contract|Part-time|Full-time)$/i.test(header)||
          !header.includes('|'))){
          parentHeader=header;parent=header.split('|')[0].trim();active=null;continue;
        }
        const parts=header.split(/\s*\|\s*/);
        if(parts.length>=2){
          parent=parts[0];parentHeader=header;
          create(parent,parts.slice(1).join(' | '),dated[1],dated[2]);
        }else if(parent&&header&&!dateOnly.test(header)){
          create(parent,header,dated[1],dated[2]);
        }else warnings.push('Unmapped dated position near '+header.slice(0,45));
        continue;
      }
      if(/\|\s*(?:Contract|Part-time|Full-time)\s*$/i.test(line)){
        parent=line.split('|')[0].trim();parentHeader=line;active=null;continue;
      }
      if(line.includes('|')&&!line.startsWith('•')){
        parentHeader=line;continue;
      }
      if(active?.bullets.length){
        // The source may wrap a bullet across PDF text-line boundaries.
        active.bullets.at(-1).text+=' '+line;
      }else if(!parent&&line&&nameRx.test(line))parent=line;
    }
    const viable=roles.filter(role=>role.bullets.length>0);
    const bulletCount=viable.reduce((n,r)=>n+r.bullets.length,0);
    if(!viable.length||bulletCount<2)
      throw Error('PDF role/bullet mapping failed. Select the prepared master JSON instead; no source was approved.');
    if(viable.length!==roles.length)
      warnings.push('Some dated positions had no recognized evidence. Compare role counts with the original PDF.');
    if(!name||!contact||!summary||!skills||!education||!certifications)
      warnings.push('Some profile fields were not recovered. Use the verified JSON or manually restore them.');
    warnings.push('Detected '+viable.length+' roles and '+bulletCount+
      ' bullets; all are UNAPPROVED until reviewed against the original master.');
    const date=new Date().toISOString().slice(0,10);
    return {profile:{version:'Imported '+date+(priorVersion?' from '+priorVersion:''),
      name,contact,headline,summary,skills,certifications,education,roles:viable},
      warnings,raw:text,approved:false,sourceIsUnverified:true,
      detectedRoles:viable.length,detectedBullets:bulletCount};
  }
  const api={textFromFile,candidateFromText,PDFJS,MAMMOTH};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioImport=api;
})(typeof window!=='undefined'?window:null);
