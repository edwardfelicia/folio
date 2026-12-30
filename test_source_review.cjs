'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./source-review.js');
const profile = () => ({version:'Demo 1',name:'Alex Sample',contact:'alex@fictional.test',
  headline:'Project Manager',summary:'Managed delivery',skills:'Excel',certifications:'Course',education:'BA',
  roles:[{id:'r1',company:'Example Co',title:'Manager',start:'Jan 2020',end:'Present',bullets:[
    {id:'b1',text:'Old approved wording',approved:true},
    {id:'b2',text:'Another approved wording',approved:true}]}]});
const job = () => ({id:'job1',title:'Project manager',posting:'project',date:'2026-12-30',
  profile:profile(),selected:{r1:['b1','b2']},proceed:true,verified:true,demo:false,ratings:[{}]});

test('stable bullet ID has old and new wording on a separate reviewed change',()=>{
 const old=profile(), next=profile(); next.version='Demo 2';next.roles[0].bullets[0].text='New verified wording';
 const changes=S.changes(old,next), entry=changes.find(x=>x.id==='r1/b1');
 assert.equal(entry.oldValue,'Old approved wording');
 assert.equal(entry.newValue,'New verified wording');
 assert.deepEqual(S.reviewNeeded(changes).map(x=>x.id),['r1/b1']);
 assert.throws(()=>S.requireReviewed(changes,new Set()),/r1 \/ b1/);
 assert.equal(S.requireReviewed(changes,new Set(['r1/b1'])),true);
});

test('changes in a removed bullet require global review but cannot be selected',()=>{
 const old=profile(),next=profile();next.version='Demo 2';next.roles[0].bullets.pop();
 const changes=S.changes(old,next);
 assert.equal(changes.find(x=>x.kind==='bullet').newValue,'(removed)');
 assert.equal(S.reviewNeeded(changes).length,0);
});

test('duplicate IDs and missing approval flags fail validation',()=>{
 const x=profile();x.roles[0].bullets[1].id='b1';
 assert.throws(()=>S.validate(x),/unique stable ID/);
 const y=profile();delete y.roles[0].bullets[0].approved;
 assert.throws(()=>S.validate(y),/approval/);
});

test('forking stores original draft, resets Gate 1, retains source versions',()=>{
 const j=job(),next=profile();next.version='Demo 2';next.roles[0].bullets[0].text='Changed text';
 let seq=0;const fork=S.forkDraft(j,[],next,()=> 'id'+(++seq));
 assert.equal(fork.saved.length,1);
 assert.equal(fork.saved[0].profile.roles[0].bullets[0].text,'Old approved wording');
 assert.equal(fork.next.profile.roles[0].bullets[0].text,'Changed text');
 assert.equal(fork.next.proceed,false);
 assert.equal(fork.next.id,'id1');
});

test('fork never overwrites prior saved draft; saves unsaved old version separately',()=>{
 const old=job(),changed=job();changed.posting='updated posting';
 const next=profile();next.version='Demo 2';next.roles[0].bullets[0].text='Changed text';
 let seq=0;const fork=S.forkDraft(changed,[old],next,()=> 'id'+(++seq));
 assert.equal(fork.saved.length,2);
 assert.equal(fork.saved[0].posting,'updated posting');
 assert.equal(fork.saved[1].posting,'project');
 assert.equal(fork.next.id,'id2');
});

test('fork does not auto-archive demo; retains immutable original object',()=>{
 const original=job();original.demo=true;
 const newProfile=profile();newProfile.version='Demo 2';newProfile.roles[0].bullets[0].text='Changed';
 const out=S.forkDraft(original,[],newProfile,()=> 'new');
 assert.equal(out.saved.length,0);
 assert.equal(original.profile.version,'Demo 1');
});

test('rejects profile with no approved bullet in a role',()=>{
 const next=profile();next.roles[0].bullets.forEach(b=>b.approved=false);
 assert.throws(()=>S.forkDraft(job(),[],next,()=> 'new'),/at least one source bullet/);
});
