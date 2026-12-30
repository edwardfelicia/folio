'use strict';
/* Browser-only, least-privilege Google Drive upload. Tokens are never stored.
   Designed for EJ Resume; no source-library upload and no application submission. */
(function (host) {
  const FOLDER_ID = '16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-';
  const FOLDER_URL = 'https://drive.google.com/drive/folders/' + FOLDER_ID;
  const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
  let token = null, expiry = 0, desktopFolder = null, busy = false;

  const check = (ok,msg)=>{if(!ok)throw Error(msg)};
  const encoder = new TextEncoder();
  const fromBase64 = value => {
    if(typeof Buffer!=='undefined' && typeof window==='undefined')
      return new Uint8Array(Buffer.from(value,'base64'));
    const raw=atob(value),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return bytes;
  };
  const configKey='folio.drive.oauth.client.v1';
  const saveKey='folio.drive.autosave.v1';
  const pickerKey='folio.drive.picker.api.v1';
  const appIdKey='folio.drive.picker.app.v1';
  const hintKey='folio.drive.account.hint.v051';
  const folderKey='folio.drive.folder.grant.v051';
  const masterIdKey='folio.master.drive.id.v051';
  const trackerIdKey='folio.tracker.drive.id.v051';
  let googleClient=null;
  function getClientId(){
    try{return localStorage.getItem(configKey)||'';}catch{return '';}
  }
  function setClientId(value){
    check(/^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(value),
      'Paste a Google OAuth Web Application client ID, not a password or secret.');
    try{localStorage.setItem(configKey,value);}catch{}
    return value;
  }
  function pickerConfig(){
    try {return {apiKey:localStorage.getItem(pickerKey)||'',
      appId:localStorage.getItem(appIdKey)||''};}
    catch{return {apiKey:'',appId:''};}
  }
  function setPickerConfig(apiKey,appId){
    check(/^[a-z0-9_-]{20,}$/i.test(apiKey),'Paste a browser API key, not an OAuth secret.');
    check(/^\d{6,}$/.test(appId),'Paste the numeric Google Cloud Project Number.');
    try{localStorage.setItem(pickerKey,apiKey);localStorage.setItem(appIdKey,appId);}catch{}
  }
  function loadPickerLibrary(){
    if(typeof window==='undefined')return Promise.reject(Error('Browser required.'));
    const boot=()=>new Promise((resolve,reject)=>{
      google.accounts?.oauth2; // Use the same signed-in Google account as Drive.
      if(window.google?.picker){resolve();return;}
      if(!window.gapi){reject(Error('Google Picker loader did not start.'));return;}
      gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('Google Picker unavailable.'))});
    });
    if(window.google?.picker)return Promise.resolve();
    if(window.gapi)return boot();
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.async=true;
      script.src='https://apis.google.com/js/api.js';
      script.onload=()=>boot().then(resolve,reject);
      script.onerror=()=>reject(Error('Google Picker script blocked by browser or network.'));
      document.head.append(script);
    });
  }
  async function authorizeFolder(apiKey,appId){
    check(isConnected(),'Connect Google first so the folder grant uses your approved account.');
    setPickerConfig(apiKey,appId);
    await loadPickerLibrary();
    return new Promise((resolve,reject)=>{
      try{
        const view=new google.picker.DocsView(google.picker.ViewId.FOLDERS);
        view.setIncludeFolders(true);view.setSelectFolderEnabled(true);
        const picker=new google.picker.PickerBuilder().setOAuthToken(token)
          .setDeveloperKey(apiKey).setAppId(appId).addView(view)
          .setCallback(data=>{
            if(data.action===google.picker.Action.CANCEL){reject(Error('Folder selection canceled.'));return;}
            if(data.action!==google.picker.Action.PICKED)return;
            const selected=(data.docs||[])[0]?.id;
            if(selected!==FOLDER_ID){
              reject(Error('Choose the exact EJ Resume folder. Nothing was uploaded.'));
              return;
            }
            rememberId('folder',selected);
            destination().then(resolve,reject);
          }).build();
        picker.setVisible(true);
      }catch(e){reject(e);}
    });
  }
  function enabled(){
    try{return localStorage.getItem(saveKey)!=='off';}catch{return true;}
  }
  function setEnabled(value) {
    try{localStorage.setItem(saveKey,value?'on':'off');}catch{}
  }
  function isConnected(){return !!token && Date.now()<expiry-60*1000;}
  function usingDesktop(){return !!desktopFolder;}
  const getHint=()=>{try{return localStorage.getItem(hintKey)||'';}catch{return '';}};
  function setHint(value){
    const hint=String(value||'').trim();
    check(!hint||/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(hint),'Enter a valid Google email hint or leave it blank.');
    try{localStorage.setItem(hintKey,hint);}catch{}
    return hint;
  }
  const storage=(kind)=>kind==='master'?masterIdKey:kind==='tracker'?trackerIdKey:folderKey;
  function rememberId(kind,id){
    check(/^[A-Za-z0-9_-]{10,}$/.test(id),'Invalid Google file ID.');
    try{localStorage.setItem(storage(kind),id);}catch{}
    return id;
  }
  function knownId(kind){
    try{return localStorage.getItem(storage(kind))||'';}catch{return '';}
  }
  function parseDriveId(value){
    const x=String(value||'').trim();
    const match=x.match(/(?:\/d\/|\/folders\/)([A-Za-z0-9_-]{10,})/);
    const id=match?match[1]:x;
    check(/^[A-Za-z0-9_-]{10,}$/.test(id),'Paste a valid private Google Drive file URL or ID.');
    return id;
  }
  function loadGoogleScript() {
    if(typeof window==='undefined')return Promise.reject(Error('Browser required.'));
    if(window.google?.accounts?.oauth2)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://accounts.google.com/gsi/client';script.async=true;
      script.onload=()=>window.google?.accounts?.oauth2?resolve():reject(Error('Google authorization library unavailable.'));
      script.onerror=()=>reject(Error('Google sign-in was blocked. Check the browser connection.'));
      document.head.append(script);
    });
  }
  async function connect(clientId=getClientId(),options={}){
    const id=clientId||getClientId();
    setClientId(id);
    if(options.hint!==undefined)setHint(options.hint);
    await loadGoogleScript();
    return new Promise((resolve,reject)=>{
      let settled=false;
      const end=(error,response)=>{
        if(settled)return;settled=true;
        if(error){reject(error);return;}
        if(!response?.access_token){reject(Error(response?.error||'Google access was not granted.'));return;}
        token=response.access_token;expiry=Date.now()+Number(response.expires_in||3500)*1000;
        resolve({folder:FOLDER_URL,scope:DRIVE_FILE_SCOPE});
      };
      googleClient=google.accounts.oauth2.initTokenClient({
        client_id:id,scope:DRIVE_FILE_SCOPE,include_granted_scopes:false,
        login_hint:getHint()||undefined,
        error_callback:e=>end(Error('Google login unavailable: '+String(e?.type||'popup blocked'))),
        callback:r=>r?.error?end(Error(r.error)):end(null,r)
      });
      try{googleClient.requestAccessToken({prompt:options.prompt===undefined?'':options.prompt,
        login_hint:getHint()||undefined});}
      catch(e){end(e);}
    });
  }
  async function resumeWithoutPrompt(){
    if(isConnected())return true;
    if(!getClientId())return false;
    try{await connect(getClientId(),{prompt:'none'});return isConnected();}
    catch{return false;} // No retry or consent popup on load; action button remains available.
  }
  async function ensureConnected(){
    if(isConnected())return true;
    await connect(getClientId(),{prompt:''}); // MUST be invoked from user's click.
    return isConnected();
  }
  function disconnect(){
    if(token && typeof window!=='undefined' && window.google?.accounts?.oauth2)
      window.google.accounts.oauth2.revoke(token,()=>{});
    token=null;expiry=0;desktopFolder=null;
  }
  async function chooseDesktopFolder(){
    check(typeof window!=='undefined' && typeof window.showDirectoryPicker==='function',
      'A Chromium desktop browser is required for local synced-folder saving.');
    const folder=await window.showDirectoryPicker({mode:'readwrite'});
    check(folder.name==='EJ Resume','Select EJ Resume only.');desktopFolder=folder;
    return desktopFolder.name;
  }
  function errorDetail(status,json) {

    if(status===401)return 'Google authorization expired. Connect Google again.';
    if(status===403 || status===404)return 'Google denied this folder. The drive.file scope may need the EJ Resume folder selected via Google Picker, or a Google Cloud OAuth setup with an appropriate folder grant. Inspect Drive for partial files.';
    return 'Google Drive upload failed (HTTP '+status+'). Check permissions and retry.';
  }
  async function api(path,options={},binary=false,sheet=false) {
    check(isConnected(),'Connect your Google account before saving to Drive.');
    let response;
    try {
      response=await fetch((sheet?'https://sheets.googleapis.com':'https://www.googleapis.com')+path,{
        ...options,headers:{Authorization:'Bearer '+token,...(options.headers||{})}
      });
    }catch{throw Error('Google Drive connection failed. Keep the local copy.');}
    if(response.ok&&binary)return response.arrayBuffer();
    const json=await response.json().catch(()=>({}));
    if(!response.ok){const err=Error(errorDetail(response.status,json));err.status=response.status;throw err;}
    return json;
  }
  function escapeQuery(s){return String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'");}
  async function lookup(name,key) {
    const q="'"+FOLDER_ID+"' in parents and name = '"+escapeQuery(name)+
      "' and trashed = false";
    const query=new URLSearchParams({q,fields:'files(id,name,mimeType,parents,appProperties,webViewLink),nextPageToken',pageSize:'100'});
    const res=await api('/drive/v3/files?'+query.toString());
    return (res.files||[]).find(file=>file.appProperties?.folioRevision===key &&
      Array.isArray(file.parents) && file.parents.includes(FOLDER_ID));
  }
  const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
    typeof bytes==='string'?encoder.encode(bytes):bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  const trackerHash='2152819be7888ffe8882e477a71001a55c4acdc246959a329649c0da104b6da6';
  const masterHash='b94905dbd5c99d9ae61c2d66aceaf8ef1e0fe48da5039e2903bfe978f0b20594';
  async function metadata(id){
    check(/^[\w-]+$/.test(id),'Select a valid Drive item.');
    const m=await api('/drive/v3/files/'+id+'?fields=id,name,version,mimeType,trashed,ownedByMe,parents,capabilities(canAddChildren),shared,sha256Checksum,webViewLink,appProperties');
    check(m.id===id && m.ownedByMe && !m.trashed,'Choose an item owned by your Primary account.');
    return m;
  }
  async function destination(){
    const m=await metadata(FOLDER_ID);
    check(m.mimeType==='application/vnd.google-apps.folder' && m.capabilities?.canAddChildren,'Authorize the EJ Resume folder first.');
    return m;
  }
  async function pick(kind){
    check(isConnected(),'Connect Google first.');
    const {apiKey,appId}=pickerConfig();
    check(apiKey&&appId,'Enter Picker settings and authorize EJ Resume first.');
    await loadPickerLibrary();
    return new Promise((resolve,reject)=>{
      const view=new google.picker.DocsView(kind==='tracker'?google.picker.ViewId.SPREADSHEETS:google.picker.ViewId.DOCS);
      view.setIncludeFolders(true);
      new google.picker.PickerBuilder().setOAuthToken(token).setDeveloperKey(apiKey).setAppId(appId)
        .addView(view).setCallback(d=>{
          if(d.action===google.picker.Action.PICKED){const id=d.docs[0]?.id;rememberId(kind,id);resolve(id);}
          if(d.action===google.picker.Action.CANCEL)reject(Error('Selection canceled.'));
        }).build().setVisible(true);
    });
  }
  async function source(id){
    const m=await metadata(id);
    check(m.parents?.length===1 && await sha(m.parents[0])===masterHash,'Select a file directly in Master Resume.');
    check(/\.(json|pdf|docx)$/i.test(m.name),'Choose JSON, PDF or DOCX.');
    rememberId('master',id);
    return m;
  }
  async function readMaster(id){
    const m=await source(id);
    const data=await api('/drive/v3/files/'+id+'?alt=media',{},true);
    check(m.sha256Checksum===await sha(data),'Source changed or incomplete. Reload the master.');
    return {file:new File([data],m.name,{type:m.mimeType}),ref:{id,version:m.version,hash:m.sha256Checksum}};
  }
  async function sheets(id,path,body){
    check(await sha(id)===trackerHash,'Choose the original PM Job Scan Tracker.');
    return api('/v4/spreadsheets/'+id+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{},false,true);
  }
  async function verify(id,file,key){
    const m=await metadata(id);
    check(m.name===file.name && m.mimeType===file.mime && m.parents?.length===1 &&
      m.parents[0]===FOLDER_ID && m.appProperties?.folioRevision===key &&
      m.sha256Checksum===await sha(file.bytes) && /^https:\/\/(drive|docs)\.google\.com\//.test(m.webViewLink)
      && m.webViewLink.includes(id),'File, checksum, link or folder mismatch. Inspect Drive before retrying.');
    return {id,name:m.name,webViewLink:m.webViewLink};
  }
  async function upload(file,key) {
    const {name,bytes,mime}=file;
    const old=await lookup(name,key);
    if(old)return {...await verify(old.id,file,key),reused:true};
    // A lost response must never allocate a second file on retry.
    const slot='folio.upload.'+key+mime;
    let id=localStorage.getItem(slot);
    if(id){
      try{return {...await verify(id,file,key),reused:true};}
      catch(e){if(e.message.includes('mismatch'))throw e;}
    }else{
      id=(await api('/drive/v3/files/generateIds?count=1&space=drive')).ids[0];
      check(id,'No upload ID returned.');
      localStorage.setItem(slot,id);
    }
    const meta={id,name,mimeType:mime,parents:[FOLDER_ID],appProperties:{folioVersion:'v0.5',folioRevision:key}};
    const boundary='folio_'+crypto.randomUUID();
    const type='multipart/related; boundary='+boundary;
    const payload=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: '+mime+'\r\n\r\n',
      bytes,'\r\n--'+boundary+'--\r\n'],{type});
    try{
      const result=await api('/upload/drive/v3/files?uploadType=multipart&fields=id',{
        method:'POST',headers:{'Content-Type':type},body:payload});
      check(result.id===id,'Unexpected upload response.');
    }catch(error){
      try{return {...await verify(id,file,key),reused:true};}catch{throw error;}
    }
    return verify(id,file,key);
  }
  async function saveLocal(name,bytes){
    check(desktopFolder,'Choose the synced EJ Resume folder on this computer first.');
    const file=await desktopFolder.getFileHandle(name,{create:true});
    const existing=await file.getFile();
    if(existing.size){
      check(await sha(await existing.arrayBuffer())===await sha(bytes),'Local filename conflict. Preserve both copies manually.');
      return {name,local:true,reused:true};
    }
    const out=await file.createWritable();
    try {await out.write(bytes);await out.close();}
    catch(e){try{await out.abort();}catch{}throw e;}
    check(await sha(await (await file.getFile()).arrayBuffer())===await sha(bytes),'Local verification failed.');
    return {name,local:true,webViewLink:null};
  }
  const digest = str => {
    let h=2166136261;
    for(const c of String(str)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
    return (h>>>0).toString(16).padStart(8,'0');
  };
  function packageItems(job,output,handoff){
    check(job && job.demo!==true && job.proceed===true && job.verified===true,
      'Gate 1 and verified real source required. Fictional demos are never uploaded.');
    check(output?.pdf && output?.docx && output?.filename && output?.docx_filename,
      'Create and visually review both resume exports first.');
    const first=fromBase64(output.pdf),second=fromBase64(output.docx);
    check(first.length>500 && second.length>500,'Resume exports are empty.');
    const fname='Folio_handoff_'+digest(job.employer+'|'+job.title+'|'+job.posting)+'.json';
    const record={...handoff,
      approval:{...handoff.approval,gate2:'PENDING',submission:'NOT_SENT'}};
    // The handoff carries requirement reviews, not the personal source-library text.
    return [
      {name:output.filename,mime:'application/pdf',bytes:first},
      {name:output.docx_filename,mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',bytes:second},
      {name:fname,mime:'application/json',bytes:encoder.encode(JSON.stringify(record,null,2))}
    ];
  }
  async function savePackage(job,output,handoff,current=()=>true) {
    check(!busy,'A Drive upload is already running.');
    check(isConnected() || usingDesktop(),
      'Connect Google Drive or select a local Google Drive sync folder first.');
    busy=true;const results=[];
    try {
      const cloud=isConnected(),session=token;
      if(cloud)await destination();
      const stable={...handoff,generatedAt:undefined};
      const key=await sha(JSON.stringify([stable,output.pdf,output.docx]));
      const files=packageItems(job,output,handoff);
      for(const f of files)f.name=f.name.replace(/(\.\w+)$/,'_'+key.slice(0,12)+'$1');
      handoff={...stable,revision:key,exports:{...stable.exports,pdf:files[0].name,docx:files[1].name}};
      for(const [index,file] of files.entries()){
        if(index===2){
          // The operator receives verified Drive URLs, not just filenames.
          const manifest={...handoff,
            approval:{...handoff.approval,gate2:'PENDING',submission:'NOT_SENT'},
            exports:{...handoff.exports,
              pdfLink:results[0]?.webViewLink||null,
              docxLink:results[1]?.webViewLink||null,
              folderUrl:isConnected()?FOLDER_URL:null}};
          file.bytes=encoder.encode(JSON.stringify(manifest,null,2));
        }
        check(current()&&session===token&&cloud===isConnected(),'Review or session changed. Check partial files before retry.');
        results.push(cloud?await upload(file,key):await saveLocal(file.name,file.bytes));
      }
      return {files:results,manifest:JSON.parse(new TextDecoder().decode(files[2].bytes)),folderUrl:cloud?FOLDER_URL:null,key};
    } finally{busy=false;}
  }
  const apiObject={sha,source,readMaster,metadata,sheets,pick,destination,verify,getHint,setHint,knownId,rememberId,parseDriveId,resumeWithoutPrompt,ensureConnected,FOLDER_ID,FOLDER_URL,DRIVE_FILE_SCOPE,getClientId,setClientId,pickerConfig,setPickerConfig,authorizeFolder,
    enabled,setEnabled,isConnected,usingDesktop,connect,disconnect,
    chooseDesktopFolder,savePackage,packageItems,fromBase64,digest};
  if(typeof module!=='undefined'&&module.exports)module.exports=apiObject;
  if(host)host.FolioDrive=apiObject;
})(typeof window!=='undefined'?window:null);
