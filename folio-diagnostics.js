'use strict';
/* Client-only, content-free diagnostics. No telemetry leaves this browser. */
(function(host){
  const VERSION='0.5.1';
  const BUILD='2026-12-30';
  const events=[];
  function record(code,status='error'){
    const safe=String(code||'UNKNOWN').toUpperCase().replace(/[^A-Z0-9_-]/g,'_').slice(0,40);
    events.push({at:new Date().toISOString(),code:safe,status:status==='ok'?'ok':'error'});
    if(events.length>30)events.shift();
  }
  function report(){
    return {app:'Folio',version:VERSION,build:BUILD,origin:
      typeof location!=='undefined'?location.origin:'test',
      userAgent:typeof navigator!=='undefined'?String(navigator.userAgent).slice(0,160):'test',
      events:events.slice(),
      note:'Does not include résumé text, posting content, contact details or OAuth tokens.'};
  }
  function install(){
    if(typeof window==='undefined')return;
    window.addEventListener('error',()=>record('SCRIPT_ERROR'));
    window.addEventListener('unhandledrejection',()=>record('PROMISE_ERROR'));
  }
  const api={VERSION,BUILD,record,report,install};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(host)host.FolioDiagnostics=api;
})(typeof window!=='undefined'?window:null);
