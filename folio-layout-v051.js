'use strict';
/* Folio layout v0.5.1. Same row plan is consumed by PDF and DOCX writers.
   Compact ATS-readable, two-page Letter layout; never drops evidence silently. */
(function(host){
  const PAGE_HEIGHT=792, MARGIN=43.2, CAP=PAGE_HEIGHT-MARGIN*2;
  const SECTION_COLOR='#006b60',BODY='#203349',SUBTLE='#466076';
  const clean=s=>String(s||'').replace(/[\u2018\u2019]/g,"'")
    .replace(/[\u201c\u201d]/g,'"').replace(/\u2013/g,'-').replace(/\s+/g,' ').trim();
  const textWidth=(text,size,bold=false)=>{
    if(typeof document!=='undefined'&&document.createElement){
      const canvas=textWidth.canvas||(textWidth.canvas=document.createElement('canvas'));
      const c=canvas.getContext?.('2d');
      if(c){c.font=(bold?'bold ':'')+size+'px Arial';return c.measureText(text).width;}
    }
    return [...String(text)].reduce((n,ch)=>n+size*(/[MW@]/.test(ch)?.85:/[il.,':]/.test(ch)?.27:.51),0);
  };
  function makeGroups(profile,selected,bodySize=10){
    const groups=[];
    const group=()=>{const g=[];groups.push(g);return g;};
    const add=(g,value,{size=bodySize,bold=false,gap=2,color=BODY,indent=0,hanging=0,kind='text'}={})=>{
      const text=clean(value);if(!text)return;
      const chunks=text.split(' '),lines=[];
      const maxWidth=612-MARGIN*2-2; // inner page width, calibrated with the PDF coordinates
      for(const word of chunks){
        const i=lines.length-1, offset=indent+(i>0?hanging:0);
        if(i>=0&&textWidth(lines[i]+' '+word,size,bold)<=maxWidth-offset)
          lines[i]+=' '+word;
        else{
          const nextIndent=indent+(lines.length?hanging:0);
          if(textWidth(word,size,bold)>maxWidth-nextIndent)
            throw Error('Long word or URL cannot fit on a résumé page: '+word.slice(0,50));
          lines.push(word);
        }
      }
      const lineHeight=Math.max(1.17,1.2)*size;
      lines.forEach((part,i)=>{
        g.push({text:part,size,bold,indent:indent+(i?hanging:0),color,kind,
          step:lineHeight+(i===lines.length-1?gap:0),last:i===lines.length-1});
      });
    };
    const section=(g,name)=>add(g,name,{size:12,bold:true,gap:3,color:SECTION_COLOR,kind:'section'});
    const intro=group();
    add(intro,profile.name,{size:19,bold:true,gap:1,kind:'name'});
    add(intro,profile.headline,{size:11,bold:true,gap:2,color:SECTION_COLOR,kind:'headline'});
    const contact=clean(profile.contact);
    const hasPlace=/\bphilippines\b|\bremote\b|\butc\s*[+-]\s*8\b/i.test(contact);
    add(intro,(hasPlace?'':'Philippines | ')+contact.replace(/\s*\|\s*\|+/g,' | ').replace(/^\s*\|\s*|\s*\|\s*$/g,''),{size:9,gap:7,kind:'contact'});
    section(intro,'Summary');add(intro,profile.summary,{gap:6});
    section(intro,'Experience');
    let previousCompany='';
    for(const role of profile.roles){
      const sameCompany=role.company===previousCompany;
      const g=sameCompany?groups.at(-1):group();
      if(!sameCompany)add(g,role.company,{size:10.5,bold:true,gap:1.8,color:SECTION_COLOR,kind:'company'});
      add(g,role.title+' | '+role.start+' - '+role.end,{size:10.5,bold:true,gap:2,kind:'role'});
      const byId=new Map((role.bullets||[]).map(b=>[b.id,b.text]));
      const chosen=selected[role.id]||[];
      for(const id of chosen){
        const bullet=byId.get(id);
        if(!bullet)throw Error('Selected evidence ID missing: '+role.id+'/'+id);
        add(g,'- '+bullet,{size:bodySize,gap:1.5,indent:7,
          hanging:textWidth('- ',bodySize),kind:'bullet',bold:false});
      }
      if(g.length)g.at(-1).step+=3.2;
      previousCompany=role.company;
    }
    for(const [key,title] of [['skills','Skills'],['certifications','Certifications'],['education','Education']]){
      const g=group();
      section(g,title);
      add(g,profile[key],{size:bodySize,gap:4});
    }
    return groups;
  }
  const height=groups=>groups.flat().reduce((n,r)=>n+r.step,0);
  function split(groups){
    // Keep whole role groups together; split only between groups.
    let best=null;
    for(let i=2;i<groups.length;i++){
      const left=height(groups.slice(0,i)),right=height(groups.slice(i));
      const excess=Math.max(0,left-CAP,right-CAP);
      const score=excess*100+Math.abs(left-right);
      if(!best||score<best.score)best={pages:[groups.slice(0,i),groups.slice(i)],
        heights:[left,right],score,splitIndex:i};
    }
    return best;
  }
  function worstBullets(profile,selected,job={}){
    const requirementText=String(job.requirements||job.posting||'').toLowerCase();
    const req=new Set((requirementText.match(/[a-z][a-z0-9]+/g)||[]).filter(w=>w.length>3));
    const out=[];
    for(const role of profile.roles){
      const chosen=selected[role.id]||[];
      if(chosen.length<=1)continue;
      for(let i=0;i<chosen.length;i++){
        const b=role.bullets.find(b=>b.id===chosen[i]);
        if(!b)continue;
        const words=new Set((b.text.toLowerCase().match(/[a-z][a-z0-9]+/g)||[]).filter(w=>w.length>3));
        const score=[...words].filter(w=>req.has(w)).length;
        out.push({id:b.id,roleId:role.id,score,chars:b.text.length});
      }
    }
    return out.sort((a,b)=>a.score-b.score||b.chars-a.chars).slice(0,5);
  }
  function measure(profile,selected,job={}){
    let best=null;
    for(const size of [10,9.5]){
      const groups=makeGroups(profile,selected,size);
      if(groups.length<3)throw Error('At least one work-history group is required.');
      const candidate={...split(groups),size,cap:CAP,margins:MARGIN};
      if(!best||Math.max(...candidate.heights)<Math.max(...best.heights))best=candidate;
      if(candidate.heights.every(n=>n<=CAP+0.01)){
        return {...candidate,fit:true,bodySize:size,pagesCount:2,
          overBy:0,dropCandidates:[]};
      }
    }
    const page=best.heights[0]>=best.heights[1]?1:2,overBy=Math.max(0,Math.ceil(best.heights[page-1]-CAP));
    return {...best,fit:false,bodySize:best.size,pagesCount:2,
      page,overBy,dropCandidates:worstBullets(profile,selected,job)};
  }
  function layout(profile,selected,job={}){
    const m=measure(profile,selected,job);
    if(!m.fit){
      const err=Error('Page '+m.page+' exceeds the two-page limit by '+m.overBy+
        ' pt. Consider lowering priority for: '+
        (m.dropCandidates.map(x=>x.roleId+'/'+x.id).join(', ')||'summary or long headings')+
        '. Nothing was removed automatically.');
      err.code='PAGE_OVERFLOW';err.details={page:m.page,overBy:m.overBy,
        dropCandidates:m.dropCandidates,cap:m.cap,size:m.size};
      throw err;
    }
    return m.pages;
  }
  function pick(job){
    const source=job.profile;if(!source?.roles?.length)throw Error('Load a reviewed master first.');
    const profile={...source};
    for(const field of ['headline','summary','skills'])
      if(typeof job.overrides?.[field]==='string'&&job.overrides[field].trim())
        profile[field]=job.overrides[field].trim();
    const selected=Object.fromEntries(profile.roles.map(role=>[role.id,
      role.bullets.filter(b=>b.approved===true).map(b=>b.id)]));
    const dropped=[];
    const check=()=>measure(profile,selected,job);
    let m=check();
    if(m.fit)return {selected,dropped,fit:m};
    // Only change tentative picks; never alter master evidence, Gate 1 or requirement decisions.
    for(let turn=0;turn<120&&!m.fit;turn++){
      const candidates=worstBullets(profile,selected,job);
      if(!candidates.length)break;
      const low=candidates[0],list=selected[low.roleId];
      selected[low.roleId]=list.filter(id=>id!==low.id);
      dropped.push(low);
      m=check();
    }
    return {selected,dropped,fit:m};
  }
  const api={PAGE_HEIGHT,MARGIN,CAP,measure,layout,pick,makeGroups,textWidth};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioFit=api;
})(typeof window!=='undefined'?window:null);
