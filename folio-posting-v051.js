'use strict';
/* Low-click posting parser: qualification sections only; nonqual lines are instructions.
   Stable IDs are content-based so decisions survive reordering and editing other lines. */
(function(host){
  const clean=s=>String(s||'').replace(/^\s*(?:[-•*]|\d+[.)])\s*/,'').trim();
  const plain=s=>clean(s).toLowerCase().replace(/\s+/g,' ');
  const hash=s=>{let h=2166136261;for(const ch of s){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return (h>>>0).toString(36);};
  const requiredHead=/^(?:(?:what (?:we|you) (?:look for|need))|requirements?|qualifications?|required skills|minimum qualifications?|must[- ]haves?|essential (?:skills|requirements)|you(?:'|’)ll (?:need|bring)|skills and experience|who you are)\s*:?$/i;
  const preferredHead=/^(?:nice[- ]to[- ]haves?|preferred (?:skills|qualifications|experience)|bonus points|desirable skills)\s*:?$/i;
  const instructionsHead=/^(?:(?:job )?overview|about (?:us|the role|the company|you)|responsibilities|what you(?:'|’)ll do|your duties|benefits|perks|compensation|salary|how to apply|application process|selection process|equal opportunity|next steps|working hours|who we are|the opportunity|why join us|what we offer)\s*:?$/i;
  const individualRequired=/\b(?:required|must have|must be|mandatory|essential|minimum of|at least|proficien(?:t|cy) in|experience (?:with|in)|knowledge of|ability to|qualification)\b/i;
  const individualPreferred=/\b(?:preferred|nice to have|bonus points|a plus|desirable)\b/i;
  const process=/\b(?:apply now|send (?:your|us)|submit your|email your|subject line|application form|attach a|cover letter|video introduction|click the link)\b/i;
  function parse(posting){
    const lines=String(posting||'').split(/\r?\n+/).map(clean).filter(Boolean);
    const seen=new Map();let section='Instruction';
    return lines.map((text,i)=>{
      const line=plain(text),requiredHeader=requiredHead.test(text),preferredHeader=preferredHead.test(text),
        instructionHeader=instructionsHead.test(text);
      const header=requiredHeader||preferredHeader||instructionHeader ||
        (/^[A-Z][A-Za-z &/()'-]{3,65}:$/.test(text) && !individualRequired.test(text));
      if(requiredHeader)section='Requirement';
      else if(preferredHeader)section='Preference';
      else if(instructionHeader||header)section='Instruction';
      let kind='Instruction';
      if(!header && !process.test(text)){
        if(individualPreferred.test(text)||section==='Preference')kind='Preference';
        else if(section==='Requirement'||individualRequired.test(text))kind='Requirement';
      }
      const mandatory=!header&&/\b(?:must|required|mandatory|essential|minimum|at least)\b/i.test(text);
      const root='req-'+hash(line),n=(seen.get(root)||0)+1;seen.set(root,n);
      return {id:n===1?root:root+'-'+n,text,kind,header,mandatory,order:i};
    });
  }
  function bulkInstruction(posting,decisions=[]){
    const current=parse(posting);
    const old=new Map(decisions.map(x=>[x.id,x]));
    return current.map(r=>{
      const prior=old.get(r.id);
      if(prior?.reviewed || r.kind==='Requirement')return prior||null;
      return {id:r.id,text:r.text,kind:'Instruction',state:'Unverified',
        reviewed:false,evidenceId:null,reviewerNote:prior?.reviewerNote||''};
    }).filter(Boolean);
  }
  const api={parse,bulkInstruction};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioPosting=api;
})(typeof window!=='undefined'?window:null);
