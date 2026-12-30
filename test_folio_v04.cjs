'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const Renderer=require('./folio-browser-renderer.js');
const Importer=require('./folio-import.js');
const Drive=require('./folio-drive.js');
const Diagnostics=require('./folio-diagnostics.js');
const ATS=require('./ats-review.js');
const example=require('./example.json');
const job=()=>({id:'fictional-01',demo:true,profile:structuredClone(example),
  selected:Object.fromEntries(example.roles.map(r=>[r.id,r.bullets.filter(b=>b.approved).map(b=>b.id)])),
  title:'Operations Manager',employer:'Northline Goods',date:'2026-12-30',
  posting:'Inventory planning required\nExcel required\nScrum preferred'});
test('text generator uses true text-aligned hanging indent for multiline bullets',()=>{
  const groups=Renderer.layout(example,job().selected);
  let found=0;
  for(const group of groups.flat())for(let i=0;i<group.length-1;i++){
    const first=group[i],next=group[i+1];
    if(first.text.startsWith('- ') && !first.last){
      assert.ok(next.indent>first.indent,'continuation must indent past dash');
      assert.ok(!next.text.startsWith('- '));
      found++;
    }
  }
  assert.ok(found>=1,'synthetic fixture must exercise wrapped bullets');
});
test('browser exports native PDF and editable two-page Word without sending source text to a server',async()=>{
  const out=await Renderer.render(job());
  const pdf=Buffer.from(out.pdf,'base64'),docx=Buffer.from(out.docx,'base64');
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  assert.equal(docx.subarray(0,2).toString(),'PK');
  assert.ok(out.filename.startsWith('Sample_'));
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'folio-browser-'));
  try{
    const pdfPath=path.join(tmp,'resume.pdf'),docxPath=path.join(tmp,'resume.docx');
    fs.writeFileSync(pdfPath,pdf);fs.writeFileSync(docxPath,docx);
    const check=String.raw`from pypdf import PdfReader
from docx import Document
import sys,os,subprocess,shutil
pdf,docx=sys.argv[1:3]
p=PdfReader(pdf)
assert len(p.pages)==2, len(p.pages)
pdftext=' '.join(x.extract_text() for x in p.pages)
assert 'Built an inventory planning workbook' in pdftext
assert 'Harbor Paper' in pdftext
d=Document(docx)
t=' '.join(p.text for p in d.paragraphs)
assert 'Built an inventory planning workbook' in t
assert len([p for p in d.paragraphs if p.text.startswith('- ')])>=5
for p in d.paragraphs:
    if p.text.startswith('- '):
        assert p.paragraph_format.first_line_indent.pt < 0
lo=shutil.which('libreoffice') or shutil.which('soffice')
if os.environ.get('FOLIO_REQUIRE_LO'):
    assert lo, 'LibreOffice required for Word page regression'
if lo:
    output=os.path.join(os.path.dirname(pdf),'word_output')
    os.makedirs(output,exist_ok=True)
    ret=subprocess.run([lo,'-env:UserInstallation=file://'+os.path.join(os.path.dirname(pdf),'lo-profile'),'--headless','--convert-to','pdf','--outdir',output,docx],capture_output=True,text=True,timeout=120)
    assert ret.returncode==0,ret.stderr
    rendered=os.path.join(output,'resume.pdf')
    assert os.path.isfile(rendered),'LibreOffice did not create output PDF'
    assert len(PdfReader(rendered).pages)==2,'Browser Word output needs two pages'
`;
    // The DOCX conversion may replace the generated PDF at this path; text checks run first.
    const r=spawnSync('python',['-c',check,pdfPath,docxPath],{encoding:'utf8',timeout:150000});
    assert.equal(r.status,0,(r.stderr||'')+(r.stdout||''));
  } finally {fs.rmSync(tmp,{recursive:true,force:true});}
});
test('browser export forbids unreviewed real job',async()=>{
  const draft=job();draft.demo=false;draft.proceed=false;
  await assert.rejects(Renderer.render(draft),/Gate 1/);
});
test('master text extraction never marks imported bullet evidence approved',()=>{
  const raw='EDWARD ALEX RIVERA\nOperations Project Manager\nalex@work.test | Philippines\n'+
    'SUMMARY\nOrganizes delivery and supplier followups.\nPROFESSIONAL EXPERIENCE\n'+
    'Harbor Paper | Operations Project Manager\nJan 2024 - Present\n'+
    '• Coordinated supplier quotes for weekly orders.\n'+
    '• Prepared weekly inventory worksheet in Excel.\n'+
    'SKILLS AND TOOLS\nExcel, operations, ClickUp\n'+
    'EDUCATION AND COMPLETED TRAINING\nIndustrial Engineering, Example University.';
  const p=Importer.candidateFromText(raw);
  assert.ok(p.detectedRoles>=1,JSON.stringify(p.warnings));
  assert.ok(p.profile.roles.every(r=>r.bullets.every(b=>b.approved===false)));
  assert.equal(p.approved,false);
});
test('Drive destination and package never include the full verified source-library text',()=>{
  assert.equal(Drive.FOLDER_ID,'16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-');
  assert.equal(Drive.DRIVE_FILE_SCOPE,'https://www.googleapis.com/auth/drive.file');
  const j=job();j.demo=false;j.proceed=true;j.verified=true;
  const fakeOut={filename:'candidate.pdf',pdf:Buffer.alloc(600,65).toString('base64'),
    docx_filename:'candidate.docx',docx:Buffer.alloc(600,66).toString('base64')};
  const h=ATS.handoff(j,{pdf:'candidate.pdf',docx:'candidate.docx'},[],[]);
  const items=Drive.packageItems(j,fakeOut,h);
  assert.equal(items.length,3);
  assert.ok(items[2].name.endsWith('.json'));
  assert.ok(!new TextDecoder().decode(items[2].bytes).includes('Built an inventory'));
});
test('user-visible diagnostics contain no job text or contact fields',()=>{
  Diagnostics.record('PDF_DOWNLOAD_FAILED');
  const body=JSON.stringify(Diagnostics.report());
  assert.ok(body.includes('0.5.0'));
  assert.ok(!body.includes('Alex Rivera'));
  assert.ok(!body.includes('example.org'));
});

test('localhost server permits official Picker subresources and narrow OAuth domains',()=>{
  const c=fs.readFileSync('./server.py','utf8');
  assert.ok(c.includes('https://apis.google.com'));
  assert.ok(c.includes('https://docs.google.com'));
  assert.ok(c.includes('https://accounts.google.com'));
  assert.ok(c.includes('https://www.googleapis.com'));
  assert.ok(!c.includes('https://*.google.com'));
});

require('./test_integration.cjs');
