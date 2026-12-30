'use strict';
/* Folio portable renderer. No résumé content is sent to a server.
   PDF is plain PDF 1.4 text, DOCX is standards-based WordprocessingML in a ZIP.
   The Python renderer remains available on localhost. */
(function (host) {
  const utf8 = s => new TextEncoder().encode(s);
  const assert = (ok, why) => { if (!ok) throw Error(why); };
  const normalize = s => String(s || '').replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"').replace(/\u2013/g, '-').replace(/\s+/g, ' ').trim();
  function clean(s) {
    assert(typeof s === 'string' && s.trim(), 'Complete all source profile fields.');
    s = normalize(s);
    assert(s.length <= 1600, 'Shorten a profile field to under 1,600 characters.');
    assert(!/\u2014|(?:\+?\d[\s().-]*){9,}|@example\.invalid/.test(s),
      'Remove telephone numbers, em dashes, or invalid contact details.');
    assert([...s].every(ch => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 255),
      'Browser export supports Latin text. Review special characters.');
    return s;
  }
  function verify(job) {
    const p = job && job.profile;
    assert(p && Array.isArray(p.roles) && p.roles.length, 'Reviewed source library required.');
    const demo = job.demo === true && p.name === 'Alex Rivera' &&
      /@example\.org/.test(p.contact || '');
    assert(demo || (job.proceed === true && job.verified === true &&
      p.name !== 'Alex Rivera' && !/example\.org/.test(p.contact || '')),
      'Confirm exact-job Gate 1 and review the true master source.');
    for (const field of ['version', 'name', 'headline', 'contact', 'summary',
      'skills', 'certifications', 'education']) clean(p[field]);
    assert(/\S+@\S+\.\S+/.test(p.contact), 'A verified email is required.');
    assert(job.title && job.posting && job.date, 'Add the actual posting and application date.');
    const selected = job.selected || {};
    assert(Object.keys(selected).length === p.roles.length, 'Review role ID selection.');
    let prior = Infinity;
    const seen = new Set();
    for (const role of p.roles) {
      for (const field of ['id', 'title', 'company']) clean(role[field]);
      assert(!seen.has(role.id), 'Duplicate role ID.'); seen.add(role.id);
      const date = s => {
        if (s === 'Present') return Infinity;
        assert(/^[A-Z][a-z]{2} \d{4}$/.test(s) && !isNaN(Date.parse('1 '+s)),
          'Use Mon YYYY dates in each role.');
        return Date.parse('1 '+s);
      };
      const start = date(role.start), end = date(role.end);
      assert(start <= end && start <= prior, 'Check date order and role dates.');
      prior = start;
      assert(Array.isArray(role.bullets) && role.bullets.length, 'Add role evidence.');
      const allowed = new Set();
      for (const bullet of role.bullets) {
        clean(bullet.id);clean(bullet.text);
        assert(!seen.has(bullet.id), 'Duplicate bullet ID.');
        seen.add(bullet.id);
        if (bullet.approved === true) allowed.add(bullet.id);
      }
      const ids = selected[role.id];
      assert(Array.isArray(ids) && ids.length && new Set(ids).size === ids.length &&
        ids.every(id => allowed.has(id)), 'Select distinct approved bullets for each role.');
    }
    return {profile:p,demo};
  }
  const hex = s => {
    const value = s.replace('#','');
    return [0,2,4].map(n => parseInt(value.slice(n,n+2),16)/255);
  };
  function width(text,size,bold) {
    if (typeof document !== 'undefined' && document.createElement) {
      const canvas = width.canvas || (width.canvas = document.createElement('canvas'));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.font = (bold?'bold ':'') + size + 'px Arial';
        return ctx.measureText(text).width;
      }
    }
    return [...text].reduce((n,ch)=>n+size*(/[MW@]/.test(ch)?.85:/[il.,':]/.test(ch)?.25:.54),0);
  }
  const PAGE_LEFT=43, PAGE_TOP=43, PAGE_CAP=706, TEXT_WIDTH=526;
  const LINE_HEIGHT=1.19;
  const fontSize=10;
  function contactLine(contact) {
    const parts=String(contact||'').split(/\s*\|\s*/).map(s=>s.trim()).filter(Boolean);
    const hasLocation=parts.some(s=>/\b(philippines|manila|remote|utc\s*\+?\s*8|quezon|calabarzon)\b/i.test(s));
    return (hasLocation?parts:['Philippines',...parts]).join(' | ');
  }
  function layout(profile, selected, options={}) {
    const groups=[],newGroup=()=>groups.push([]);
    function add(text,size=fontSize,bold=false,space=2,indent=0,color='#203349',hanging=0) {
      const lines=[];
      for(const word of clean(text).split(' ')){
        const n=lines.length-1,offset=indent+(n>0?hanging:0);
        if(n>=0&&width(lines[n]+' '+word,size,bold)<=TEXT_WIDTH-offset)lines[n]+=' '+word;
        else{
          const next=indent+(lines.length?hanging:0);
          assert(width(word,size,bold)<=TEXT_WIDTH-next,'Shorten a long URL or word in the résumé.');
          lines.push(word);
        }
      }
      lines.forEach((value,i)=>groups.at(-1).push({
        text:value,size,bold,indent:indent+(i?hanging:0),color,
        step:size*LINE_HEIGHT+(i===lines.length-1?space:0),
        last:i===lines.length-1}));
    }
    const section=s=>add(s,12,true,3,0,'#006b60');
    newGroup();add(profile.name,20,true,1);
    add(options.headline||profile.headline,11.5,true,2,0,'#006b60');
    add(contactLine(profile.contact),9.5,false,6);
    section('Summary');add(options.summary||profile.summary,10,false,6);
    newGroup();section('Experience');
    let previousCompany=null;
    for(const [i,role] of profile.roles.entries()){
      const selectedIds=selected[role.id]||[];
      if(!selectedIds.length)continue;
      newGroup();
      const company=role.company.trim();
      if(company.toLowerCase()!==previousCompany){
        add(company,10.5,true,1,0,'#203349');
        previousCompany=company.toLowerCase();
      }
      const dates=role.start+' - '+role.end;
      add(role.title+' | '+dates,10.5,true,1,6,'#203349');
      const bullets=new Map(role.bullets.map(b=>[b.id,b.text]));
      for(const id of selectedIds)add('- '+bullets.get(id),10,false,1.5,10,'#203349',width('- ',10,false));
      groups.at(-1).at(-1).step+=2;
    }
    for(const [label,field] of [['Skills','skills'],['Certifications','certifications'],['Education','education']]){
      newGroup();section(label);add(options[field]||profile[field],10,false,5);
    }
    const h=items=>items.flat().reduce((sum,row)=>sum+row.step,0);
    const original=groups.filter(g=>g.length);
    const candidates=[];
    for(let split=2;split<original.length;split++){
      const first=h(original.slice(0,split)),second=h(original.slice(split));
      candidates.push({split,first,second,overflow:Math.max(0,first-PAGE_CAP)+Math.max(0,second-PAGE_CAP)});
    }
    candidates.sort((a,b)=>a.overflow-b.overflow||Math.max(a.first,a.second)-Math.max(b.first,b.second));
    const best=candidates[0];
    assert(best,'At least one experience and qualification section are required.');
    if(best.overflow>0){
      const worst=best.first>=best.second?1:2,amount=Math.ceil(Math.max(best.first,best.second)-PAGE_CAP);
      const order=(options.priority||[]).slice().reverse();
      const suggestions=order.filter(id=>Object.values(selected).some(ids=>ids.includes(id))).slice(0,3);
      throw Error('Page '+worst+' exceeds the two-page limit by '+amount+' pt. '+
        'Consider deselecting lower-priority bullets'+(suggestions.length?': '+suggestions.join(', '):'')+
        '. No bullet was dropped automatically.');
    }
    return [original.slice(0,best.split),original.slice(best.split)];
  }
  const asciiPDF = text => Array.from(text).map(ch=>{
    const n=ch.charCodeAt(0);
    if(ch==='('||ch===')'||ch==='\\')return '\\'+ch;
    if(n<32 || n>126)return '\\'+n.toString(8).padStart(3,'0');
    return ch;
  }).join('');
  function pdfBytes(pages,profile) {
    const objects = [];
    const put=(i,s)=>objects[i-1]=s;
    put(1,'<< /Type /Catalog /Pages 2 0 R >>');
    put(2,'<< /Type /Pages /Count 2 /Kids [5 0 R 7 0 R] >>');
    put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    put(4,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    for(let pi=0;pi<2;pi++){
      put(pi===0?5:7,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(pi===0?6:8)+' 0 R >>');
      let y=792-PAGE_TOP, cmds=[];
      for(const group of pages[pi])for(const row of group){
        const [r,g,b]=hex(row.color);
        cmds.push('BT /F'+(row.bold?'2':'1')+' '+row.size+' Tf '+
          r.toFixed(4)+' '+g.toFixed(4)+' '+b.toFixed(4)+' rg '+
          (PAGE_LEFT+row.indent).toFixed(2)+' '+(y-row.size).toFixed(2)+
          ' Td ('+asciiPDF(row.text)+') Tj ET');
        y-=row.step;
      }
      const stream=cmds.join('\n')+'\n';
      put(pi===0?6:8,'<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
    }
    put(9,'<< /Title ('+asciiPDF(profile.name+' | Resume')+
      ') /Author ('+asciiPDF(profile.name)+') /Producer (Folio browser v0.4) >>');
    let pdf='%PDF-1.4\n',offsets=[0];
    for(let i=0;i<objects.length;i++){
      offsets.push(pdf.length);
      pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';
    }
    const start=pdf.length;
    pdf+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
    for(const pos of offsets.slice(1))pdf+=String(pos).padStart(10,'0')+' 00000 n \n';
    pdf+='trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R /Info 9 0 R >>\n'+
      'startxref\n'+start+'\n%%EOF\n';
    return utf8(pdf);
  }
  function crc32(bytes){
    let crc=-1;
    for(const b of bytes){
      crc^=b;
      for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xEDB88320:0);
    }
    return (crc^-1)>>>0;
  }
  const u16=n=>Uint8Array.of(n&255,(n>>>8)&255);
  const u32=n=>Uint8Array.of(n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255);
  function concat(parts){
    const size=parts.reduce((n,p)=>n+p.length,0), out=new Uint8Array(size);
    let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;
  }
  function makeZip(entries){
    const locals=[],central=[];let offset=0;
    for(const [name,data] of Object.entries(entries)){
      const n=utf8(name),bytes=typeof data==='string'?utf8(data):data,crc=crc32(bytes);
      const local=concat([u32(0x04034b50),u16(20),u16(2048),u16(0),u16(0),u16(0),
        u32(crc),u32(bytes.length),u32(bytes.length),u16(n.length),u16(0),n,bytes]);
      const directory=concat([u32(0x02014b50),u16(20),u16(20),u16(2048),u16(0),
        u16(0),u16(0),u32(crc),u32(bytes.length),u32(bytes.length),u16(n.length),
        u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),n]);
      central.push(directory);locals.push(local);offset+=local.length;
    }
    const centralBytes=concat(central),count=Object.keys(entries).length;
    return concat([...locals,centralBytes,
      u32(0x06054b50),u16(0),u16(0),u16(count),u16(count),
      u32(centralBytes.length),u32(offset),u16(0)]);
  }
  const xml = text => String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  function paragraph(rows) {
    const first=rows[0],last=rows.at(-1),text=rows.map(row=>row.text).join(' ');
    const bullet=text.startsWith('- ')&&first.indent>=7;
    const indent=bullet?'<w:ind w:left="370" w:hanging="170"/>':
      '<w:ind w:left="'+Math.round(first.indent*20)+'"/>';
    const after=Math.max(0,Math.round((last.step-last.size*LINE_HEIGHT)*20));
    return '<w:p><w:pPr>'+indent+'<w:spacing w:after="'+after+
      '" w:line="285" w:lineRule="auto"/></w:pPr><w:r><w:rPr>'+
      '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>'+
      (first.bold?'<w:b/>':'')+'<w:sz w:val="'+Math.round(first.size*2)+'"/>'+
      '<w:color w:val="'+first.color.slice(1).toUpperCase()+'"/></w:rPr>'+
      '<w:t xml:space="preserve">'+xml(text)+'</w:t></w:r></w:p>';
  }
  function docxBytes(pages) {
    const body=[];
    for(let p=0;p<pages.length;p++){
      if(p)body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      for(const block of pages[p]) {
        let lines=[];
        for(const row of block){
          lines.push(row);
          if(row.last){body.push(paragraph(lines));lines=[];}
        }
        assert(!lines.length,'A source paragraph was not finished.');
      }
    }
    body.push('<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>'+
      '<w:pgMar w:top="860" w:right="860" w:bottom="860" w:left="860"/>'+
      '</w:sectPr>');
    const doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+
      '<w:body>'+body.join('')+'</w:body></w:document>';
    return makeZip({
      '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
        '<Default Extension="xml" ContentType="application/xml"/>'+
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'+
        '</Relationships>',
      'word/document.xml':doc
    });
  }
  function base64(bytes) {
    if(typeof Buffer!=='undefined' && typeof window==='undefined')
      return Buffer.from(bytes).toString('base64');
    let s='';for(let i=0;i<bytes.length;i+=32768)
      s+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return btoa(s);
  }
  function filename(job,demo) {
    const slug=s=>String(s||'').replace(/[^a-z0-9]+/gi,'_').replace(/^_|_$/g,'').slice(0,54);
    const p=job.profile;
    const words=p.name.trim().split(/\s+/);
    const owner=demo?'Sample':slug(words[0]+'_'+words.at(-1));
    return [owner,'Resume',slug(job.employer),slug(job.title),job.date].filter(Boolean).join('_')+'.pdf';
  }
  async function render(job) {
    const {profile,demo}=verify(job);
    const pages=layout(profile,job.selected,job.overrides||{});
    const pdf=pdfBytes(pages,profile),docx=docxBytes(pages);
    const text=pages.map(page=>page.flat().map(row=>row.text).join(' ')).join(' ');
    const name=filename(job,demo);
    assert(pdf.length>500 && docx.length>500,'Generated document was empty.');
    return {filename:name,pdf:base64(pdf),docx_filename:name.replace(/\.pdf$/i,'.docx'),
      docx:base64(docx),images:[],text,
      ats_checks:{pdf_pages:2,docx_text_roundtrip:'requires independent parser',
        pdf_text_roundtrip:'requires independent parser',browser_generated:true}};
  }
  const api={clean,verify,layout,pdfBytes,docxBytes,render,filename,contactLine,PAGE_CAP};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  if(host)host.FolioBrowser=api;
})(typeof window!=='undefined'?window:null);
