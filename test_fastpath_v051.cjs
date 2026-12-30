'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Fit=require('./folio-layout-v051.js');
const Renderer=require('./folio-browser-renderer.js');
const Posting=require('./folio-posting-v051.js');
const ATS=require('./ats-review.js');
const Parser=require('./folio-master-parser-v051.js');
const Drive=require('./folio-drive.js');
function master22(){
  const companies=['Cedar Workshop','Cedar Workshop','Bayview Commerce','Delta Delivery',
    'Echo Web Studio','Foxline Digital','Fjord Agency','Fjord Agency',
    'Gateway Services','Harbor Manufacturing','Harbor Manufacturing'];
  const titles=['Supply Lead','Custom Project Lead','Commerce Operations Manager','Program Coordinator',
    'Delivery Manager','IT Project Manager','Software PM','QA Trainee',
    'Founder and Manager','Production Supervisor','Manufacturing Trainee'];
  const dates=['Dec 2026','Jun 2026','May 2025','Sep 2024','Jul 2024',
    'Apr 2024','Aug 2023','Apr 2023','Jun 2021','Jun 2020','Feb 2018'];
  const ends=['Present','Dec 2026','Jun 2026','Aug 2026','Nov 2024',
    'Nov 2024','Feb 2024','Sep 2023','Dec 2022','May 2021','May 2020'];
  const long='Coordinated parallel customer delivery, supplier communications, task ownership, inventory reporting and regular leadership updates across distributed operational workstreams.';
  return {version:'Synthetic audited master v2',name:'Alex Rivera',
    headline:'Digital Operations Project Manager | Delivery and Systems Improvement',
    contact:'alex.rivera@example.org | Fictional portfolio | Philippines, Remote (UTC+8)',
    summary:'Digital project manager with software delivery experience and earlier operations leadership. Coordinates software and commerce releases, stakeholder handoffs, QA and production systems with documented controls. Experience includes project recovery, operations, supplier coordination and responsible team reporting.',
    skills:'Delivery: project recovery, requirements, SDLC, scope control, QA, vendor coordination, SOPs, reporting. Methods: Agile, Scrum, Kanban, hybrid, ClickUp, Jira, Notion, Figma. Technology: Shopify, BigCommerce, JavaScript, GitHub, Microsoft Excel, Google Workspace, automation.',
    certifications:'Project Management Fundamentals; Professional Workflow and Operations Certification; Agile Basics; ClickUp Operations Training; Remote Work Training.',
    education:'BS Mechanical Engineering, Example University, 2012 - 2017. Academic distinctions and completed professional training.',
    roles:dates.map((start,i)=>({id:'r'+i,company:companies[i],title:titles[i],
      start,end:ends[i],bullets:[0,1].map(j=>({id:'b'+i+'_'+j,approved:true,
        text:(j===0?'Built and improved internal operational workflows and documented approvals. ':'')+long}))}))};
}
function job(){
  const profile=master22();
  return {id:'test',demo:true,title:'Operations Lead',employer:'Fictional Goods',
    date:'2026-12-30',posting:'What we look for:\n- Operational documentation required\n- Project recovery required',
    profile,selected:Object.fromEntries(profile.roles.map(r=>[r.id,r.bullets.map(b=>b.id)])),
    proceed:false,verified:false};
}
test('22 bullets and all 11 roles fit in two pages under compact ATS layout',async()=>{
  const j=job(),m=Fit.measure(j.profile,j.selected,j);
  assert.ok(m.fit,'Overflow '+JSON.stringify({heights:m.heights,cap:m.cap,candidates:m.dropCandidates}));
  assert.equal(m.pages.length,2);
  assert.equal(m.cap,705.6);
  assert.ok([10,9.5].includes(m.bodySize));
  assert.equal(m.pages.flat(2).filter(x=>x.kind==='bullet'&&x.text.startsWith('- ')).length,22);
  assert.equal(m.pages.flat(2).filter(x=>x.kind==='role').length,11);
  assert.equal(m.pages.flat(2).filter(x=>x.kind==='company').length,8);
  const out=await Renderer.render(j);
  assert.equal(out.ats_checks.pageFit.fit,true);
  assert.equal(Buffer.from(out.pdf,'base64').subarray(0,5).toString(),'%PDF-');
  assert.equal(Buffer.from(out.docx,'base64').subarray(0,2).toString(),'PK');
});
test('no redundant location or pipe separators in résumé contact',()=>{
  const j=job(),rows=Fit.layout(j.profile,j.selected,j).flat(2);
  const contact=rows.filter(r=>r.kind==='contact').map(r=>r.text).join(' ');
  assert.equal((contact.match(/Philippines/g)||[]).length,1);
  assert.ok(!contact.includes('| |'));
});
test('overflows name the page, point difference and low-priority evidence; no silent dropping',()=>{
  const j=job();j.profile.summary=('A very long audited summary with appropriate repeated details. ').repeat(65);
  const m=Fit.measure(j.profile,j.selected,j);
  assert.equal(m.fit,false);assert.ok(m.overBy>0);
  assert.throws(()=>Fit.layout(j.profile,j.selected,j),/Page [12] exceeds the two-page limit by \d+ pt/);
});
test('posted requirements do not create dozens of mandatory review cards',()=>{
  const text='About the role\n'+Array.from({length:34},(_,i)=>'Overview note '+i).join('\n')+
    '\nBenefits\n'+Array.from({length:15},(_,i)=>'Benefit '+i).join('\n')+
    '\nWhat we look for:\n- Project reporting required\n- Excel required\nPreferred qualifications:\n- Scrum preferred\nHow to apply\n- Send your resume';
  const parsed=Posting.parse(text);
  assert.equal(parsed.length,58);
  assert.equal(parsed.filter(x=>x.kind==='Requirement').length,2);
  assert.equal(parsed.filter(x=>x.kind==='Preference').length,1);
  assert.ok(parsed.filter(x=>x.kind==='Instruction').length>50);
  assert.equal(Posting.bulkInstruction(text,[]).filter(x=>x.kind==='Instruction').length>50,true);
});
test('unchanged requirement IDs retain verified decisions after other lines move',()=>{
  const first='Requirements\nExcel required\nBenefits\nFree coffee';
  const second='About us\nWe work remotely\nRequirements\nExcel required\nBenefits\nFree coffee';
  const a=ATS.requirements(first).find(x=>x.text==='Excel required');
  const b=ATS.requirements(second).find(x=>x.text==='Excel required');
  assert.equal(a.id,b.id);
  const j=job();
  const dec=[{id:a.id,text:a.text,kind:'Requirement',state:'Supported',
    evidenceId:'source/skills',reviewed:true}];
  const m=ATS.mapRequirements(second,j.profile,dec).find(x=>x.id===a.id);
  assert.equal(m.state,'Supported');assert.equal(m.reviewed,true);
});
test('PDF parser handles grouped employers, dated roles, standalone bullets and page 2',()=>{
  const fixture='EDWARD EXAMPLE RIVERA\nDelivery Project Manager\n'+
    'alex@example.org | Philippines\nSUMMARY\nCoordinated releases and operations.\n'+
    'PROFESSIONAL EXPERIENCE\nCedar Workshop | Contract\nJun 2026 - Present | Remote\n'+
    'Operations Manager | Dec 2026 - Present\n• Built a supplier coordination pipeline.\n'+
    '•\nImproved inventory reporting with approved data.\n'+
    'Custom Order Manager | Jun 2026 - Dec 2026\n• Documented production handoffs.\n'+
    '• Coordinated design review.\nBayview Commerce | E-commerce Manager, Contract\n'+
    'Sep 2024 - Aug 2026 | Remote\n• Led launch reviews.\n• Improved reporting.\n'+
    'PROFESSIONAL EXPERIENCE (CONTINUED)\nHarbor Manufacturing | Production Supervisor\n'+
    'Jun 2020 - May 2021\n• Supervised production.\n• Recognized for line quality.\n'+
    'SELECTED WORK\nProject examples\nSKILLS AND TOOLS\nExcel, Kanban, ClickUp\n'+
    'EDUCATION AND COMPLETED TRAINING\nMechanical Engineering, Example University. '+
    'Career Essentials in Project Management (2026).';
  const data=Parser.extract(fixture);
  assert.equal(data.detectedRoles,4);
  assert.equal(data.detectedBullets,8);
  assert.ok(data.profile.roles.every(r=>r.bullets.every(b=>b.approved===false)));
  assert.equal(data.profile.roles[0].company,data.profile.roles[1].company);
  assert.equal(data.profile.roles[2].company,'Bayview Commerce');
});
test('browser agent code has no blocking alert/confirm dialogs',()=>{
  const scripts=['app.js','folio-workflow.js','folio-drive.js'];
  for(const name of scripts)assert.doesNotMatch(fs.readFileSync(name,'utf8'),/\b(?:alert|confirm)\(/);
});
test('folder, tracker and master IDs validate without disclosing private IDs in source',()=>{
  assert.equal(Drive.parseDriveId('https://drive.google.com/file/d/ABCdefghi_12345/view'),'ABCdefghi_12345');
  assert.throws(()=>Drive.parseDriveId('https://evil.example.invalid/private'),/valid private Google/);
  assert.equal(Drive.FOLDER_ID,'16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-');
  assert.ok(!fs.readFileSync('folio-workflow.js','utf8').includes('1dZLKL42KzFD4HjxlffC6riIPRISIvDyz'));
});
