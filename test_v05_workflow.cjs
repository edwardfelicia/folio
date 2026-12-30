'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ATS=require('./ats-review.js');
const Import=require('./folio-import.js');
const Fast=require('./folio-fastpath.js');
const Renderer=require('./folio-browser-renderer.js');
const example=require('./example.json');
test('58 lines with benefits and process do not require manual qualification review',()=>{
 const lines=['About the role','We are hiring a remote delivery manager.','Benefits',
 'Flexible schedule','Paid vacation','What we look for',
 'Minimum 3 years of project management experience.','Experience with Excel and supplier coordination.',
 'ClickUp preferred.','How to apply','Send your resume to us.'];
 while(lines.length<58)lines.splice(4,0,'Great benefits and collaborative team overview '+lines.length+'.');
 const parsed=ATS.requirements(lines.join('\n'));
 assert.equal(parsed.length,58);
 assert.equal(parsed.filter(x=>x.kind==='Requirement').length,2);
 assert.equal(parsed.filter(x=>x.kind==='Preference').length,1);
 assert.equal(parsed.filter(x=>x.kind==='Instruction').length,55);
 const updated=ATS.markOtherInstructions([],lines.join('\n'));
 assert.equal(updated.filter(x=>x.kind==='Instruction').length,55);
});
test('mandatory-looking application instructions remain Instruction in process section',()=>{
 const posting='How to apply\nYou must submit the form.\nWhat we look for\nYou must have Excel experience.';
 const r=ATS.requirements(posting);
 assert.equal(r[1].kind,'Instruction');
 assert.equal(r[3].kind,'Requirement');
});
test('posting reorder preserves reviewed decisions by matching text identity',()=>{
 const old='What we look for\nExcel required.\nClickUp preferred.';
 const results=ATS.mapRequirements(old,example,[{id:'req-2',key:'line-'+ATS.digest(ATS.normalize('Excel required.')),text:'Excel required.',
   state:'Supported',evidenceId:'source/skills',reviewed:true,kind:'Requirement'}]);
 const next=Fast.keepDecisions(results,'What we look for\nClickUp preferred.\nExcel required.',ATS);
 const checked=ATS.mapRequirements('What we look for\nClickUp preferred.\nExcel required.',example,next);
 assert.equal(checked.find(x=>x.text==='Excel required.').state,'Supported');
 assert.equal(checked.find(x=>x.text==='Excel required.').reviewed,true);
});
test('job overrides leave the verified master unchanged',()=>{
 const p=structuredClone(example);
 const j={profile:p,overrides:{headline:'Product Delivery Manager',summary:'Approved job-specific summary.',skills:'Excel, Shopify'}};
 const before=JSON.stringify(p),o=Fast.overrides(j);
 Renderer.layout(p,Object.fromEntries(p.roles.map(r=>[r.id,r.bullets.filter(b=>b.approved).map(b=>b.id)])),o);
 assert.equal(JSON.stringify(p),before);
 assert.equal(o.headline,'Product Delivery Manager');
});
test('PDF-like master text maps nested roles and wrapped bullets, all unapproved',()=>{
 const source=[
 'SAMPLE PERSON','Digital Project Manager | Operations and Systems',
 'sample@example.org | Philippines','SUMMARY','Digital project manager supporting operations and delivery.',
 'PROFESSIONAL EXPERIENCE','Norse Foundry LLC | Contract','Jun 2026 - Present | Remote',
 'Supply Chain Project Manager | Dec 2026 - Present',
 '• Run monthly reorder reviews in Shopify','and coordinate supplier requests.',
 'Custom Order Project Manager | Jun 2026 - Dec 2026','• Built the ClickUp custom-order pipeline.',
 'Ozarke | E-commerce Project Manager, Contract','Sep 2024 - Aug 2026 | Remote',
 '• Coordinated product launches and marketing schedules.',
 'PROFESSIONAL EXPERIENCE (CONTINUED)','Universal Robina Corporation | Production Supervisor',
 'Jun 2020 - May 2021','• Coordinated manufacturing line operations.',
 'SELECTED WORK','Portfolio case studies and project delivery.',
 'SKILLS AND TOOLS','ClickUp, Shopify, Excel, project delivery.',
 'EDUCATION AND COMPLETED TRAINING',
 'BS Mechanical Engineering. Career Essentials in Generative AI by Microsoft and LinkedIn (2026).'
 ].join('\n');
 const r=Import.candidateFromText(source);
 assert.equal(r.detectedRoles,4,JSON.stringify(r.warnings));
 assert.equal(r.detectedBullets,4);
 assert.ok(r.profile.roles.every(role=>role.bullets.every(b=>b.approved===false)));
 assert.ok(r.profile.roles[0].bullets[0].text.includes('coordinate supplier requests'));
});
test('frontend has no blocking native alert or confirm dialogs',()=>{
 const fs=require('node:fs');
 for(const file of ['app.js','folio-workflow.js','folio-fastpath-ui.js'])
  assert.ok(!/\b(?:alert|confirm)\s*\(/.test(fs.readFileSync(file,'utf8')),file+' has a native dialog');
});
test('agent status includes stable IDs and gates without personal source paragraphs',()=>{
 const p=structuredClone(example);
 const j={id:'job-1',jobId:'job-1',profile:p,posting:'What we look for\nExcel required.',
   selected:Object.fromEntries(p.roles.map(r=>[r.id,r.bullets.filter(b=>b.approved).map(b=>b.id)])),
   proceed:true,sourceRef:{id:'source-id',version:'7',hash:'sha-hash'}};
 const s=Fast.readStatus(j,Renderer,ATS,{files:[{id:'p'},{id:'d'},{id:'h'}]});
 assert.equal(s.job.gate1,true);assert.equal(s.job.gate2,'PENDING');
 assert.deepEqual(s.saved,{pdf:'p',docx:'d',handoff:'h'});
 assert.equal(s.sharingChanged,false);
});
