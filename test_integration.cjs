'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('./folio-drive'),T=require('./folio-tracker'),A=require('./ats-review');
test('blank status only, stable ID, archived duplicate, no summary as posting',()=>{
  const row=['','Planner','Atlas','','','summary','Board','','','','','j1','atlas|planner','https://jobs.test/1'];
  const tables={Jobs:[T.headers,row,['Applied',...row.slice(1,11),'j2']],
    'Archive old':[T.headers,['Applied',...row.slice(1,11),'j0']],
    'Folio intake':[['Job ID','URL','Posting','Requirements','Screening questions']],
    'Folio files':[['Job ID','Revision','PDF','DOCX','Handoff','Posting SHA-256']]};
  const {jobs}=T.parse(tables,A);
  assert.equal(jobs.length,1);assert.equal(jobs[0].duplicates.length,2);
  assert.equal(jobs[0].posting,'');
  tables['Folio intake'].push(['j1',row[13],'Full posting','Excel','Availability?']);
  assert.equal(T.parse(tables,A).jobs[0].questions,'Availability?');
  row[13]='changed';assert.ok(T.parse(tables,A).jobs[0].ambiguous);
});
test('no credit for nonexistent evidence',()=>{
  const mapped=A.mapRequirements('Excel required',{skills:'Excel'},[{state:'Supported',reviewed:true,evidenceId:'unapproved'}]);
  assert.equal(A.coverage(mapped).percent,0);
});
test('reject wrong folder and recover interrupted cloud save with stable IDs and verified links',async t=>{
  const memory=new Map(),files=new Map(),original=global.fetch;
  global.localStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  global.window=global;
  global.google={accounts:{oauth2:{initTokenClient:opts=>({requestAccessToken:()=>opts.callback({access_token:'fictional-token'})})}}};
  t.after(()=>{global.fetch=original;delete global.window;delete global.google;delete global.localStorage;});
  const j={id:'demo',proceed:true,verified:true,posting:'Test'},h={approval:{gate2:'Send'},exports:{}};
  const out={filename:'test.pdf',docx_filename:'test.docx',pdf:btoa('a'.repeat(700)),docx:btoa('b'.repeat(700))};
  let counter=0,fail=true,owner=false;
  const ok=x=>Response.json(x);
  global.fetch=async(url,opt)=>{
    const u=new URL(url),id=u.pathname.split('/').pop();
    assert.equal(u.hostname,'www.googleapis.com');
    if(id===D.FOLDER_ID)return ok({id,ownedByMe:owner,mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true}});
    if(id==='generateIds')return ok({ids:['id'+ ++counter]});
    if(opt.method==='POST'){
      const raw=await opt.body.text(),parts=raw.split('\r\n\r\n');
      const m=JSON.parse(parts[1].split('\r\n')[0]);
      if(fail&&m.id==='id2'){fail=false;throw Error('interrupted');}
      if(files.has(m.id))return new Response('',{status:409});
      files.set(m.id,{...m,ownedByMe:true,sha256Checksum:await D.sha(parts[2].split('\r\n--')[0]),webViewLink:'https://drive.google.com/file/d/'+m.id+'/view'});
      return ok({id:m.id});
    }
    if(id==='files')return ok({files:[...files.values()].filter(f=>u.searchParams.get('q').includes(f.name))});
    return files.has(id)?ok(files.get(id)):new Response('',{status:404});
  };
  await D.connect('123-test.apps.googleusercontent.com');
  await assert.rejects(D.savePackage(j,out,h),/Primary/);owner=true;
  await assert.rejects(D.savePackage(j,out,h),/connection/);
  assert.equal(files.size,1);
  const saved=await D.savePackage(j,out,h);
  assert.equal(saved.manifest.approval.gate2,'PENDING');
  assert.equal(saved.manifest.exports.pdfLink,files.get('id1').webViewLink);
  const repeat=await D.savePackage(j,out,{...h,generatedAt:'later'});
  assert.equal(counter,3);assert.ok(repeat.files.every(f=>f.reused));
  assert.ok(!JSON.stringify([...memory]).includes('fictional-token'));
  files.get('id1').parents=['wrong'];
  await assert.rejects(D.savePackage(j,out,h),/mismatch/);
});

test('tracker append is scoped, verified after a lost response, and rejects stale rows',async t=>{
  const row=['','Buyer','A','','','','Board','','','','','A-1','a|buyer','https://jobs.test/2'];
  const table=[['Job ID','Revision','PDF','DOCX','Handoff','Posting SHA-256']];
  let writes=0;
  global.FolioATS=A;
  global.FolioDrive={sha:D.sha,metadata:async()=>({version:'1'}),sheets:async(id,path,body)=>{
    if(path.startsWith('?'))return {sheets:[{properties:{title:'Archive old'}},{properties:{title:'Folio files',sheetId:50502}}]};
    if(path.startsWith('/values'))return {valueRanges:[[T.headers,row],[T.headers],[['Job ID','URL','Posting','Requirements','Screening questions']],table].map(values=>({values}))};
    assert.equal(path,':batchUpdate');
    const [guard,op]=body.requests;
    assert.equal(guard.addNamedRange.namedRange.name,'Folio_rev');
    assert.equal(op.appendCells.sheetId,50502);
    writes++;table.push(op.appendCells.rows[0].values.map(v=>v.userEnteredValue.stringValue));
    throw Error('lost response');
  }};
  t.after(()=>{delete global.FolioDrive;delete global.FolioATS;});
  const ref={sheet:'fixture',jobId:'A-1',rowHash:await T.fingerprint((await T.read('fixture')).jobs[0])};
  const saved={key:'rev',files:['pdf','docx','json'].map(webViewLink=>({webViewLink})),manifest:{job:{postingSha256:'digest'}}};
  await T.record(ref,saved,()=>true);await T.record(ref,saved,()=>true);
  assert.equal(writes,1);assert.equal(row[0],'');
  row[1]='Changed';
  await assert.rejects(T.record(ref,saved,()=>true),/changed/);
});
