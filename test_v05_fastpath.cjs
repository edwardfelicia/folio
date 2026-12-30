'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Renderer=require('./folio-browser-renderer.js');
const base=require('./example.json');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');

function fixture(){
  const p=structuredClone(base);p.name='Alex Rivera';
  p.contact='alex@example.org | LinkedIn | Philippines (UTC+8)';
  p.roles=[];
  const companies=['Aster Studio','Aster Studio','Birch Supply','Cobalt Systems','Cobalt Systems',
    'Delta Logistics','Elm Factory','Fjord Products','Garnet Group','Garnet Group','Helix Apps'];
  for(let i=0;i<11;i++){
    const start=2026-i;const bullets=[];
    for(let j=0;j<2;j++){
      bullets.push({id:'b'+i+'_'+j,approved:true,
        text:'Coordinated multi-team planning, stakeholder reviews, supplier intake, implementation follow-through, quality checks and weekly leadership updates for a verified example project '+(i+1)+' with delivery milestone '+(j+1)+'.'});
    }
    p.roles.push({id:'r'+i,company:companies[i],title:'Digital Operations Project Manager',
      start:'Jan '+start,end:i===0?'Present':'Dec '+start,bullets});
  }
  return p;
}
test('eleven roles and twenty-two long bullets fit two pages without dropping any approved material',async()=>{
 const profile=fixture();
 const selected=Object.fromEntries(profile.roles.map(r=>[r.id,r.bullets.map(b=>b.id)]));
 const result=await Renderer.render({demo:true,profile,selected,title:'Operations Manager',
  employer:'Fictional',date:'2026-12-30',posting:'Digital operations, supplier and leadership coordination required.'});
 assert.equal(result.ats_checks.pdf_pages,2);
 for(const r of profile.roles)for(const b of r.bullets)
   assert.ok(result.text.includes(b.text),b.id+' is missing from output');
 assert.equal((result.text.match(/Coordinated multi-team planning/g)||[]).length,22);
 const layout=Renderer.layout(profile,selected);
 assert.equal(layout.length,2);
 assert.ok(!result.text.includes('Philippines | alex@example.org | LinkedIn | Philippines'));
 assert.ok(!result.text.includes('| |'));
 assert.ok(result.pdf.startsWith('JVBERi0xLjQ'), 'PDF signature');
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'folio-22-'));
 try{
  const pdf=path.join(scratch,'complete.pdf'),docx=path.join(scratch,'complete.docx');
  fs.writeFileSync(pdf,Buffer.from(result.pdf,'base64'));
  fs.writeFileSync(docx,Buffer.from(result.docx,'base64'));
  const python=[
   'from pypdf import PdfReader',
   'from docx import Document',
   'import sys,subprocess,shutil,os',
   'pdf,docx=sys.argv[1:3]',
   'assert len(PdfReader(pdf).pages)==2',
   'd=Document(docx)',
   't=" ".join(x.text for x in d.paragraphs)',
   'assert t.count("Coordinated multi-team planning")==22',
   'assert t.count("Digital Operations Project Manager")==11',
   'assert "Garnet Group" in t',
   'lo=shutil.which("libreoffice") or shutil.which("soffice")',
   'if os.getenv("FOLIO_REQUIRE_LO"): assert lo',
   'if lo:',
   ' out=os.path.join(os.path.dirname(pdf),"rendered");os.makedirs(out,exist_ok=True)',
   ' p=subprocess.run([lo,"-env:UserInstallation=file://"+os.path.join(out,"profile"),"--headless","--convert-to","pdf","--outdir",out,docx],capture_output=True,text=True,timeout=120)',
   ' assert p.returncode==0,p.stderr',
   ' pages=PdfReader(os.path.join(out,"complete.pdf")).pages',
   ' assert len(pages)==2,"Word/LibreOffice generated "+str(len(pages))+" pages"',
   ' words=" ".join(page.extract_text() for page in pages)',
   ' assert words.count("Coordinated multi-team planning")==22',
  ].join('\n');
  const proof=spawnSync('python',['-c',python,pdf,docx],{encoding:'utf8',timeout:150000});
  assert.equal(proof.status,0,(proof.stdout||'')+(proof.stderr||''));
 }finally{fs.rmSync(scratch,{recursive:true,force:true});}
});
test('render contacts do not duplicate the country',()=>{
 assert.equal(Renderer.contactLine('alex@example.org | Philippines | Portfolio'),
   'alex@example.org | Philippines | Portfolio');
 assert.equal(Renderer.contactLine('alex@example.org | Portfolio'),
   'Philippines | alex@example.org | Portfolio');
});
test('overlong content identifies page and excess points rather than deleting evidence',()=>{
 const p=fixture();
 for(const role of p.roles)for(const bullet of role.bullets)
   bullet.text+=' '.repeat(1)+'A long expanded review detail '.repeat(23);
 const selected=Object.fromEntries(p.roles.map(r=>[r.id,r.bullets.map(b=>b.id)]));
 assert.throws(()=>Renderer.layout(p,selected),/Page [12] exceeds the two-page limit by \d+ pt/);
});
