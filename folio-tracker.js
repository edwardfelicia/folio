'use strict';
(function(host){
  const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
  const headers=['Status','Title','Employer','USD/hr','Overall','Last result','Board','First seen','Last seen','Times seen','Your notes','Job ID','Match key','URL'];
  function parse(tables,ats){
    const rows=[];
    for(const [tab,values] of Object.entries(tables)){
      if(tab!=='Jobs'&&!/^Archive\b/i.test(tab))continue;
      assert(headers.every((h,i)=>values[0]?.[i]===h),'Tracker columns changed. Check the sheet before continuing.');
      for(const r of values.slice(1)){
        if(!r[1]&&!r[11])continue;
        rows.push({id:r[11]||'',status:r[0]||'',title:r[1],employer:r[2]||'',board:r[6]||'',
          url:r[13]||'',key:r[12],normalized:ats.jobKey(r[2],r[1]),tab,row:r});
      }
    }
    const intake=tables['Folio intake'],files=tables['Folio files'];
    assert(intake?.[0]?.join('|')==='Job ID|URL|Posting|Requirements|Screening questions' &&
      files?.[0]?.join('|')==='Job ID|Revision|PDF|DOCX|Handoff|Posting SHA-256','Check Folio tab headers.');
    const jobs=rows.filter(r=>r.tab==='Jobs'&&!r.status&&r.id&&r.url&&r.title);
    for(const j of jobs){
      const matches=intake.slice(1).filter(r=>r[0]===j.id);
      j.ambiguous=matches.length>1||!!(matches.length&&matches[0][1]!==j.url)||
        rows.some(r=>r!==j&&r.id===j.id&&r.tab==='Jobs');
      j.duplicates=rows.filter(r=>r!==j&&(r.id===j.id||r.url===j.url||r.normalized===j.normalized||j.key&&r.key===j.key))
        .map(r=>[r.tab,r.id,r.status||'Open']);
      j.intake=matches[0]||[];
      j.posting=j.intake[2]||'';
      j.requirements=j.intake[3]||'';
      j.questions=j.intake[4]||'';
      j.previous=files.slice(1).filter(r=>r[0]===j.id).length;
    }
    return {jobs,files:files.slice(1)};
  }
  async function read(id){
    const D=FolioDrive;
    const before=await D.metadata(id);
    const call=path=>D.sheets(id,path);
    const meta=await call('?fields=sheets(properties(sheetId,title))');
    const tabs=meta.sheets.map(s=>s.properties);
    assert(tabs.some(t=>t.title==='Folio files'&&t.sheetId===50502)&&tabs.some(t=>/^Archive\b/i.test(t.title)),
      'Missing archive or original file register.');
    const names=['Jobs',...tabs.filter(t=>/^Archive\b/i.test(t.title)).map(t=>t.title),'Folio intake','Folio files'];
    const params=new URLSearchParams();
    for(const n of names)params.append('ranges',"'"+n.replaceAll("'","''")+"'!A:"+(n==='Folio files'?'F':n==='Folio intake'?'E':'O'));
    const res=await call('/values:batchGet?'+params);
    assert(before.version===(await D.metadata(id)).version,'Tracker changed while loading. Refresh.');
    return parse(Object.fromEntries(names.map((n,i)=>[n,res.valueRanges[i].values||[]])),FolioATS);
  }
  const fingerprint=j=>FolioDrive.sha(JSON.stringify([j.row,j.intake,j.duplicates]));
  async function check(ref,data){
    const j=data.jobs.find(j=>j.id===ref.jobId);
    assert(j&&!j.ambiguous&&await fingerprint(j)===ref.rowHash,'Job, intake or history changed. Refresh and repeat Gate 1.');
  }
  async function record(ref,saved,current){
    const id=ref.sheet, data=await read(id);
    await check(ref,data);
    const row=[ref.jobId,saved.key,...saved.files.map(f=>f.webViewLink),saved.manifest.job.postingSha256];
    assert(row.length===6&&row.every(Boolean)&&current(),'Package changed or missing verified links.');
    const exists=rows=>{
      const hits=rows.filter(r=>r[0]===ref.jobId&&r[1]===saved.key);
      assert(!hits.length||hits.length===1&&JSON.stringify(hits[0])===JSON.stringify(row),'Conflicting links. Inspect Folio files.');
      return hits.length===1;
    };
    if(exists(data.files))return;
    // Sheets applies both requests atomically. Unique range names reject concurrent retries.
    const sheetId=50502;
    const requests=[{addNamedRange:{namedRange:{name:'Folio_'+saved.key,
      range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}},
      {appendCells:{sheetId,rows:[{values:row.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}];
    let failure;
    try{await FolioDrive.sheets(id,':batchUpdate',{requests});}catch(e){failure=e;}
    const after=await read(id);
    await check(ref,after);
    if(!exists(after.files))throw failure||Error('Tracker link verification failed.');
  }
  const api={parse,read,check,record,fingerprint,headers};
  if(host)host.FolioTracker=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?null:window);
