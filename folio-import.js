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
    const parser=typeof window!=='undefined'?window.FolioMasterParser:require('./folio-master-parser-v051.js');
    const result=parser.extract(text,priorVersion);
    if(!result.detectedBullets||!result.detectedRoles)
      throw Error('PDF import could not map employment evidence. Choose the prepared master JSON instead.');
    return result;
  }
  const api={textFromFile,candidateFromText,PDFJS,MAMMOTH};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioImport=api;
})(typeof window!=='undefined'?window:null);
