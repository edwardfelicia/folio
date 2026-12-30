'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Renderer=require('./folio-browser-renderer.js');
const base=require('./example.json');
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
