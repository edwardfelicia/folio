'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
async function poll(url){
  for(let i=0;i<100;i++){
    try{const r=await fetch(url);if(r.ok)return;}catch{}
    await new Promise(ok=>setTimeout(ok,250));
  }
  throw Error('Static server failed to launch');
}
(async()=>{
 const port=8765,url='http://127.0.0.1:'+port;
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'folio-pages-subpath-'));
 fs.symlinkSync(process.cwd(),path.join(root,'folio'),'dir');
 const entry=url+'/folio/';
 const server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1','--directory',root],
   {stdio:['ignore','pipe','pipe']});
 let browser;
 try{
  await poll(entry+'example.json');
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1320,height:860}});
  page.on('dialog',dialog=>dialog.accept());
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(entry);
  await page.locator('#name').getByText('Operations Manager').waitFor();
  await page.locator('#pages iframe.pdf-preview').waitFor({timeout:45000});
  assert.equal(await page.locator('#version').innerText(),'v0.5.1');
  assert.ok((await page.locator('#driveSettings').innerText()).includes('EJ Resume'));
  await page.locator('nav [data-page=review]').click();
  await page.locator('#visual').check();
  assert.equal(await page.locator('#download').isDisabled(),false);
  assert.equal(await page.locator('#downloadDocx').isDisabled(),false);
  const exports={};
  for(const [control,end,magic] of [
    ['download','.pdf','%PDF-'],['downloadDocx','.docx','PK']]){
    const ready=page.waitForEvent('download');
    await page.locator('#'+control).click();
    const dl=await ready;
    assert.ok(dl.suggestedFilename().endsWith(end),dl.suggestedFilename());
    const file=path.join(os.tmpdir(),'folio-static-'+Date.now()+end);
    await dl.saveAs(file);
    const binary=fs.readFileSync(file);fs.unlinkSync(file);
    exports[end]=binary;
    assert.ok(binary.subarray(0,5).toString().startsWith(magic));
  }
  await page.locator('nav [data-page=job]').click();
  await page.locator('#driveSettings > summary').click();
  await page.locator('#connectDrive').click();
  assert.ok((await page.locator('#driveStatus').innerText()).includes('client ID'));
  await page.locator('nav [data-page=job]').click();
  await page.locator('#library').evaluate(el=>el.open=true);
  await page.locator('#masterImport').evaluate(el=>el.open=true);
  const master=String.raw`EDWARD ALEX RIVERA
Operations Project Manager
alex@work.test | Philippines
SUMMARY
Organizes delivery.
PROFESSIONAL EXPERIENCE
Harbor Paper | Operations Project Manager
Jan 2024 - Present
• Coordinated supplier invoices and checked purchase order records.
SKILLS AND TOOLS
Excel, ClickUp
EDUCATION AND COMPLETED TRAINING
Mechanical Engineering, Example University.
`;
  await page.locator('#masterFile').setInputFiles({
    name:'fictional-master.txt',mimeType:'text/plain',buffer:Buffer.from(master)
  });
  await page.locator('#masterExtract').waitFor({state:'visible'});
  assert.ok((await page.locator('#masterExtract').inputValue()).includes('Harbor Paper'));
  for(const [extension,mime] of [['.pdf','application/pdf'],['.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document']]){
    await page.locator('#masterExtract').fill('');
    await page.locator('#masterFile').setInputFiles({name:'fictional-master'+extension,mimeType:mime,buffer:exports[extension]});
    try{
      await page.waitForFunction(()=>document.querySelector('#masterExtract')?.value.includes('Aster Workshop'),null,{timeout:35000});
    }catch{
      throw Error(extension+' import failed: '+await page.locator('#importWarnings').innerText());
    }
  }
  await page.locator('#buildMaster').click();
  const generated=JSON.parse(await page.locator('#profile').inputValue());
  assert.ok(generated.roles.length>=1);
  assert.ok(generated.roles[0].bullets.every(b=>b.approved===false));
  await page.setViewportSize({width:375,height:812});
  assert.ok((await page.evaluate(()=>document.documentElement.scrollWidth))<=377,
    'Responsive screen has horizontal overflow');
  const fixture=JSON.parse(fs.readFileSync('./example.json'));
  await page.locator('#localMaster').setInputFiles({name:'master.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({profile:fixture,proceed:true,verified:true}))});
  await page.locator('#reviewMaster button').waitFor();
  assert.equal(await page.locator('#reviewMaster input[data-bullet]:checked').count(),0);
  assert.ok(await page.locator('#reviewMaster input:checked').count()<=1,
    'Only the nonapproval remember-master checkbox may be checked by default.');
  assert.equal(await page.locator('#reviewMaster textarea').first().inputValue(),fixture.version);
  assert.ok(await page.locator('#reviewMaster input[data-bullet]').count()>0);
  assert.ok((await page.evaluate(()=>document.documentElement.scrollWidth))<=377);
  await page.locator('#reviewMaster button').click();
  assert.ok((await page.locator('#flowStatus').innerText()).includes('Verify the profile'));
  await page.locator('#newJob').click();
  await page.getByText('Offline job and recovery',{exact:true}).click();
  await page.locator('#recoverOn').check();
  await page.locator('#title').fill('Fictional recovery');
  await page.reload();
  await page.locator('#name').getByText('Operations Manager').waitFor();
  await page.getByText('Offline job and recovery',{exact:true}).click();
  await page.locator('#recover').click();
  assert.equal(await page.locator('#title').inputValue(),'Fictional recovery');
  assert.equal(await page.locator('#proceed').isChecked(),false);
  assert.deepEqual(errors,[]);
  console.log('STATIC PASS: browser PDF and DOCX exports, version, Drive settings, TXT import, reviewer gate and mobile.');
 }finally{await browser?.close();server.kill();fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
