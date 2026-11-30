/* Emergency local data export, independent of main ChordStage initialization.
   Read only: never upgrades, deletes, or clears existing browser data. */
'use strict';
(() => {
  const button=document.getElementById('recoverBackupBtn');
  const status=document.getElementById('appLoadStatus');
  if(!button)return;
  function show(message){if(status)status.textContent=message;}
  function openExisting(name){
    return new Promise((resolve,reject)=>{
      let finished=false;
      const req=indexedDB.open(name);
      req.onupgradeneeded=event=>{
        // If no database existed, abort rather than creating an empty one.
        event.target.transaction.abort();
      };
      req.onsuccess=()=>{
        const db=req.result;
        db.onversionchange=()=>db.close();
        finished=true;resolve(db);
      };
      req.onerror=()=>{if(!finished)reject(req.error||new Error('Could not open '+name));};
      req.onblocked=()=>reject(new Error('Database is blocked by another tab'));
    });
  }
  function getAll(db,store){
    if(!db.objectStoreNames.contains(store))return Promise.resolve([]);
    return new Promise((resolve,reject)=>{
      try{
        const tx=db.transaction(store,'readonly');
        const req=tx.objectStore(store).getAll();
        req.onsuccess=()=>resolve(req.result||[]);
        req.onerror=()=>reject(req.error||new Error('Read failed'));
      }catch(error){reject(error);}
    });
  }
  async function exportLocal(){
    button.disabled=true;show('Reading existing local song storage…');
    let db=null;
    try{
      db=await openExisting('chordstage-library');
      const songs=await getAll(db,'songs');
      let setlists=await getAll(db,'setlists');
      db.close();db=null;
      try{
        const other=await openExisting('chordstage-setlists');
        const extra=await getAll(other,'setlists');
        other.close();
        for(const entry of extra){if(!setlists.some(s=>s.id===entry.id))setlists.push(entry);}
      }catch(error){console.info('Separate setlist database not found or unavailable',error);}
      const data={format:'ChordStage',version:2,exportedAt:new Date().toISOString(),
        note:'Emergency read-only export: songs, lyrics and setlists; excludes audio recordings.',
        songs,setlists};
      const json=JSON.stringify(data,null,2);
      const blob=new Blob([json],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;
      a.download='chordstage-recovery-'+new Date().toISOString().slice(0,10)+'.json';
      document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),3000);
      show('Recovery backup downloaded: '+songs.length+' songs and '+setlists.length+' setlists. Keep this file safe.');
    }catch(error){
      console.error('Recovery backup failed',error);
      show('Backup could not be read: '+(error?.message||'Unknown error')+'. Keep this browser data and close other ChordStage tabs.');
    }finally{try{db?.close();}catch(e){}button.disabled=false;}
  }
  button.addEventListener('click',exportLocal);
})();
