'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright');
async function poll(url){for(let i=0;i<110;i++){try{if((await fetch(url)).ok)return;}catch{}
 await new Promise(r=>setTimeout(r,240));}throw Error('Static test server unavailable');}
(async()=>{
 const port=8771,root=fs.mkdtempSync(path.join(os.tmpdir(),'folio-quick-'));
 fs.symlinkSync(process.cwd(),path.join(root,'folio'),'dir');
 const url='http://127.0.0.1:'+port+'/folio/';
 const server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1','--directory',root],
 {stdio:['ignore','pipe','pipe']});
 let browser;
 try{
  await poll(url+'example.json');
  browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1400,height:900}});
  const dialogs=[],errors=[];
  page.on('dialog',d=>{dialogs.push(d.message());d.dismiss();});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  await page.locator('#name').getByText('Operations Manager').waitFor();
  await page.evaluate(()=>{
    const profile=structuredClone(example);
    profile.name='Taylor Morgan';profile.contact='taylor@fictional.test | Philippines';
    profile.version='Synthetic reviewed master v7';
    const ref={id:'synthetic-master',version:'7',hash:'synthetic-checksum'};
    localStorage.setItem('folio.master.v5',JSON.stringify({profile,ref}));
    localStorage.setItem('folio.tracker.v5',JSON.stringify('synthetic-tracker'));
    FolioDrive.isConnected=()=>true;
    FolioDrive.source=async()=>({version:'7',sha256Checksum:'synthetic-checksum'});
    FolioTracker.fingerprint=async()=> 'stable-intake-sha';
    FolioTracker.check=async()=>{};
    FolioTracker.read=async()=>({
      jobs:[0,1].map(i=>({id:'synthetic-job-'+i,status:'',title:'Operations Manager',
        employer:'Fictional Company '+i,board:'Test',url:'https://fictional.test/jobs/'+i,
        key:'company-'+i,normalized:'company-'+i,tab:'Jobs',row:[],
        posting:'What we look for\nExcel required.\nSupplier coordination required.',
        requirements:'What we look for\nExcel required.\nSupplier coordination required.',
        questions:'',ambiguous:false,duplicates:[],previous:0,intake:[]})),
      files:[]});
    FolioDrive.savePackage=async(j,out,handoff)=>{
      const i=j.jobId.split('-').at(-1),url=id=>'https://drive.google.com/file/d/'+id+'/view';
      const files=['pdf','docx','handoff'].map((type,k)=>{
        const id='fake-'+i+'-'+type;
        return {id,name:'synthetic-'+i+'.'+type,webViewLink:url(id),reused:false};});
      return {files,folderUrl:FolioDrive.FOLDER_URL,key:'synthetic-sha-'+i,
        manifest:{...handoff,exports:{...handoff.exports,pdfLink:url(files[0].id),docxLink:url(files[1].id)}}};
    };
    FolioTracker.record=async()=>{window.__written=(window.__written||0)+1;};
    window.__written=0;
  });
  await page.locator('#sync').click();
  await page.waitForFunction(()=>document.querySelector('#chooseJob')?.options.length===3,null,{timeout:30000});
  for(const i of [0,1]){
    await page.locator('nav [data-page=job]').click();
    await page.locator('#chooseJob').selectOption(String(i));
    assert.ok((await page.locator('#source').innerText()).includes('Synthetic reviewed master v7'));
    await page.locator('#proceed').check();
    await page.waitForFunction(()=>job?.proceed===true);
    await page.locator('#runJob').click();
    await page.locator('#matches [data-requirement-type="Requirement"]').first().waitFor();
    const reqs=page.locator('#matches [data-requirement-type="Requirement"]');
    assert.equal(await reqs.count(),2);
    for(let k=0;k<2;k++){
      const card=reqs.nth(k);
      await card.locator('[data-agent=requirement-status]').selectOption('Supported');
      await card.locator('[data-agent=requirement-evidence]').fill('source/skills');
      await card.locator('[data-agent=requirement-evidence]').dispatchEvent('change');
      await card.locator('[data-agent=requirement-verified]').check();
    }
    await page.locator('nav [data-page=review]').click();
    await page.locator('#pages iframe').first().waitFor();
    await page.locator('#visual').check();
    await page.waitForFunction(()=>{
      try{return !!JSON.parse(document.querySelector('#compactStatus').textContent).saved.pdf;}catch{return false;}
    },null,{timeout:30000});
    const status=JSON.parse(await page.locator('#compactStatus').textContent());
    assert.equal(status.job.gate1,true);assert.equal(status.job.gate2,'PENDING');
    assert.equal(status.pageFit,'two_pages');
    assert.ok(status.saved.pdf.includes(String(i)));
    assert.equal(status.sharingChanged,false);
    assert.equal(await page.locator('#status').innerText(),'Saved locally');
  }
  const wrote=await page.evaluate(()=>window.__written);
  assert.equal(wrote,2,'Two job packages should update the test-only mock register.');
  assert.deepEqual(dialogs,[],'No native JS alert or confirmation dialogs allowed.');
  assert.deepEqual(errors,[],'No browser runtime errors allowed.');
  console.log('TWO JOBS PASS: cached master, Gate 1, reviewed requirements, PDF/Word fit, mock save and file IDs without dialogs.');
 }finally{await browser?.close();server.kill();fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
