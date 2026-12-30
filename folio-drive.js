'use strict';
/* Browser-only, least-privilege Google Drive upload. Tokens are never stored.
   Designed for EJ Resume; no source-library upload and no application submission. */
(function (host) {
  const FOLDER_ID = '16jqZSE0HfeDCG4tTGlYsCekPaw_XG67-';
  const FOLDER_URL = 'https://drive.google.com/drive/folders/' + FOLDER_ID;
  const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
  let token = null, expiry = 0, desktopFolder = null, busy = false;
  const seen = new Map();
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
            resolve({id:selected,url:FOLDER_URL});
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
  async function connect(clientId) {
    setClientId(clientId);
    await loadGoogleScript();
    return new Promise((resolve,reject)=>{
      const client=google.accounts.oauth2.initTokenClient({
        client_id:clientId,
        scope:DRIVE_FILE_SCOPE,
        callback:r=>{
          if(r.error || !r.access_token) {reject(Error(r.error||'Google authorization was not granted.'));return;}
          token=r.access_token;expiry=Date.now()+Number(r.expires_in||3500)*1000;
          resolve({folder:FOLDER_URL,scope:DRIVE_FILE_SCOPE});
        }
      });
      try{client.requestAccessToken({prompt:'consent'});}catch(e){reject(e);}
    });
  }
  function disconnect(){
    if(token && typeof window!=='undefined' && window.google?.accounts?.oauth2)
      window.google.accounts.oauth2.revoke(token,()=>{});
    token=null;expiry=0;desktopFolder=null;seen.clear();
  }
  async function chooseDesktopFolder(){
    check(typeof window!=='undefined' && typeof window.showDirectoryPicker==='function',
      'A Chromium desktop browser is required for local synced-folder saving.');
    desktopFolder=await window.showDirectoryPicker({mode:'readwrite'});
    return desktopFolder.name;
  }
  function errorDetail(status,json) {
    const inner=json?.error?.message||'';
    if(status===401)return 'Google authorization expired. Connect Google again.';
    if(status===403 || status===404)return 'Google denied this folder. The drive.file scope may need the EJ Resume folder selected via Google Picker, or a Google Cloud OAuth setup with an appropriate folder grant. No file was saved.';
    return 'Google Drive upload failed (HTTP '+status+'). '+String(inner).slice(0,180);
  }
  async function api(path,options={}) {
    check(isConnected(),'Connect your Google account before saving to Drive.');
    let response;
    try {
      response=await fetch('https://www.googleapis.com'+path,{
        ...options,headers:{Authorization:'Bearer '+token,...(options.headers||{})}
      });
    }catch{throw Error('Google Drive connection failed. Keep the local copy.');}
    const json=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(errorDetail(response.status,json));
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
  async function upload(name,bytes,mime,key) {
    const old=await lookup(name,key);
    if(old)return {id:old.id,name:old.name,
      webViewLink:old.webViewLink||'https://drive.google.com/file/d/'+encodeURIComponent(old.id)+'/view',
      reused:true};
    const metadata={name,mimeType:mime,parents:[FOLDER_ID],
      appProperties:{folioVersion:'v0.4',folioRevision:key}};
    const boundary='folio_'+Math.random().toString(36).slice(2);
    const payload=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: '+mime+'\r\n\r\n',
      bytes,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary});
    const info=await api('/upload/drive/v3/files?uploadType=multipart&fields=id,name,parents,webViewLink,mimeType',{
      method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:payload
    });
    check(info.id && (info.parents||[]).includes(FOLDER_ID),
      'Google did not confirm the requested EJ Resume parent folder. Review Drive.');
    return {id:info.id,name:info.name,
      webViewLink:info.webViewLink||'https://drive.google.com/file/d/'+encodeURIComponent(info.id)+'/view',
      reused:false};
  }
  async function saveLocal(name,bytes){
    check(desktopFolder,'Choose the synced EJ Resume folder on this computer first.');
    const file=await desktopFolder.getFileHandle(name,{create:true});
    const out=await file.createWritable();
    try {await out.write(bytes);await out.close();}
    catch(e){try{await out.abort();}catch{}throw e;}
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
  async function savePackage(job,output,handoff) {
    check(!busy,'A Drive upload is already running.');
    check(isConnected() || usingDesktop(),
      'Connect Google Drive or select a local Google Drive sync folder first.');
    busy=true;const results=[];
    try {
      const key=digest(JSON.stringify({job:job.id,date:job.date,
        posting:job.posting,profileVersion:job.profile?.version,
        selected:job.selected,requirements:handoff.requirements,
        pdf:output.pdf.slice(0,100),docx:output.docx.slice(0,100)}));
      const files=packageItems(job,output,handoff);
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
        const k=file.name+'|'+key;
        const item=seen.get(k) ||
          (isConnected() ? await upload(file.name,file.bytes,file.mime,key) :
            await saveLocal(file.name,file.bytes));
        seen.set(k,item);
        results.push(item);
      }
      return {files:results,folderUrl:isConnected()?FOLDER_URL:null,key};
    } finally{busy=false;}
  }
  const apiObject={FOLDER_ID,FOLDER_URL,DRIVE_FILE_SCOPE,getClientId,setClientId,pickerConfig,setPickerConfig,authorizeFolder,
    enabled,setEnabled,isConnected,usingDesktop,connect,disconnect,
    chooseDesktopFolder,savePackage,packageItems,fromBase64,digest};
  if(typeof module!=='undefined'&&module.exports)module.exports=apiObject;
  if(host)host.FolioDrive=apiObject;
})(typeof window!=='undefined'?window:null);
