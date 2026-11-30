/* ChordStage standalone backup import. No network; never clears IndexedDB.
 * Supports ChordStage backup exports v1/v2 and the read-only recovery export.
 */
'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const MAX_BYTES=24*1024*1024, MAX_SONGS=6000, MAX_SETLISTS=1000;
  const readable=x=>x instanceof Error?x.message:String(x||'Unknown error');
  const trim=(value,limit)=>String(value??'').trim().slice(0,limit);
  const timestamp=()=>Date.now();
  function uid(){
    if(typeof crypto!=='undefined'&&crypto.randomUUID)return crypto.randomUUID();
    return 'restored-'+timestamp()+'-'+Math.random().toString(36).slice(2);
  }
  function normalizeSong(song){
    if(!song||typeof song!=='object'||Array.isArray(song))return null;
    const title=trim(song.title,140);if(!title)return null;
    const type=song.kind==='lyrics'||(Array.isArray(song.lyricSections)&&!song.composition)?'lyrics':'chords';
    const sections=Array.isArray(song.lyricSections)?song.lyricSections.slice(0,80).filter(s=>s&&typeof s==='object').map(s=>({
      title:trim(s.title,65)||'Lyrics',
      text:String(s.text??'').slice(0,100000)
    })):[];
    let chart=String(song.chart??'').slice(0,120000);
    if(type==='lyrics'&&!chart&&sections.length)chart=sections.map(s=>s.title+':\n'+s.text).join('\n\n');
    const bpm=Math.max(30,Math.min(300,Number(song.bpm)||90));
    return {
      id:typeof song.id==='string'&&song.id.trim()&&song.id.length<=120?song.id:uid(),
      title,artist:trim(song.artist,140),kind:type,
      key:trim(song.key,6)||'C',bpm,chart,
      timeSignature:trim(song.timeSignature,8)||'4/4',
      composition:song.composition&&typeof song.composition==='object'&&!Array.isArray(song.composition)?song.composition:null,
      lyricSections:type==='lyrics'?sections:undefined,
      cues:Array.isArray(song.cues)?song.cues.slice(0,3000).map(c=>({t:Math.max(0,Number(c?.t)||0),chord:trim(c?.chord,30)})):[],
      updatedAt:Number(song.updatedAt)||timestamp()
    };
  }
  function normalizeSetlist(item){
    if(!item||typeof item!=='object'||Array.isArray(item))return null;
    const name=trim(item.name,120);if(!name)return null;
    return {
      id:typeof item.id==='string'&&item.id.trim()&&item.id.length<=120?item.id:uid(),
      name,details:String(item.details??'').slice(0,1500),
      songIds:Array.isArray(item.songIds)?item.songIds.filter(v=>typeof v==='string'&&v.length<=120).slice(0,300):[],
      updatedAt:Number(item.updatedAt)||timestamp()
    };
  }
  function inspect(text){
    let raw;
    try{raw=JSON.parse(String(text).replace(/^\uFEFF/,''));}
    catch(error){throw new Error('This file is not valid JSON. Select the original .json backup, not a ZIP or edited text file.');}
    // Official exports have format ChordStage. Accept legacy plain song arrays
    // only when they look like actual song records.
    let songArray,lists;
    if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&raw.format==='ChordStage'){
      songArray=raw.songs;lists=raw.setlists??[];
    }else if(Array.isArray(raw)&&raw.some(x=>x&&typeof x.title==='string')){
      songArray=raw;lists=[];
    }else{
      throw new Error('Not a recognized ChordStage backup. Expected a file with "format": "ChordStage" and a "songs" list.');
    }
    if(!Array.isArray(songArray))throw new Error('The backup has no valid "songs" list.');
    if(!Array.isArray(lists))throw new Error('The backup "setlists" value is not a list.');
    if(songArray.length>MAX_SONGS||lists.length>MAX_SETLISTS)throw new Error('Backup exceeds supported song or setlist limits.');
    const songs=songArray.map(normalizeSong).filter(Boolean);
    const setlists=lists.map(normalizeSetlist).filter(Boolean);
    if(!songs.length&&!setlists.length)throw new Error('The backup contains no usable songs or setlists.');
    return {songs,setlists,invalidSongs:songArray.length-songs.length,invalidSetlists:lists.length-setlists.length};
  }
  function openDB(name,createStores){
    return new Promise((resolve,reject)=>{
      // Opening without version retains all existing storage and never demands a migration.
      const r=indexedDB.open(name);
      r.onupgradeneeded=()=>{
        const db=r.result;
        for(const store of createStores)if(!db.objectStoreNames.contains(store))db.createObjectStore(store,{keyPath:'id'});
      };
      r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>db.close();resolve(db);};
      r.onerror=()=>reject(new Error('Cannot access local storage: '+readable(r.error)));
      r.onblocked=()=>reject(new Error('Storage is in use by another ChordStage tab. Close other tabs and retry.'));
    });
  }
  function getAll(db,name){
    if(!db.objectStoreNames.contains(name))return Promise.resolve([]);
    return new Promise((resolve,reject)=>{
      try{
        const req=db.transaction(name,'readonly').objectStore(name).getAll();
        req.onsuccess=()=>resolve(req.result||[]);
        req.onerror=()=>reject(req.error||new Error('Cannot read '+name));
      }catch(err){reject(err);}
    });
  }
  function writeBatch(db,name,items){
    if(!items.length)return Promise.resolve(0);
    return new Promise((resolve,reject)=>{
      try{
        const tx=db.transaction(name,'readwrite');
        for(const item of items)tx.objectStore(name).put(item);
        tx.oncomplete=()=>resolve(items.length);
        tx.onerror=()=>reject(tx.error||new Error('Cannot write '+name));
        tx.onabort=()=>reject(tx.error||new Error('Storage update cancelled'));
      }catch(err){reject(err);}
    });
  }
  let prepared=null,local=null,busy=false;
  const fields=()=>({
    file:$('restoreFile'),status:$('restoreStatus'),summary:$('restoreSummary'),
    preview:$('restorePreview'),commit:$('restoreConfirm'),
    replace:$('restoreReplace')
  });
  function show(message,isError=false){
    const f=fields();f.status.textContent=message;
    f.status.classList.toggle('error',isError);
  }
  async function prepare(){
    const f=fields();prepared=null;f.commit.disabled=true;
    const file=f.file.files?.[0];
    if(!file){show('Choose your ChordStage JSON backup file.');return;}
    if(file.size>MAX_BYTES){show('The selected file exceeds the 24 MB safety limit.',true);return;}
    show('Reading backup file…');
    try{
      const data=inspect(await file.text());
      prepared=data;
      f.summary.textContent=data.songs.length+' songs and '+data.setlists.length+' setlists found in '+file.name;
      f.preview.replaceChildren();
      for(const item of data.songs.slice(0,30)){
        const row=document.createElement('li');
        row.textContent=item.title+' — '+(item.kind==='lyrics'?'Lyrics':'Chords');
        f.preview.append(row);
      }
      if(data.songs.length>30){const row=document.createElement('li');row.textContent='…and '+(data.songs.length-30)+' more songs';f.preview.append(row);}
      const warnings=data.invalidSongs+data.invalidSetlists;
      show('Backup is readable. '+(warnings?warnings+' invalid records will be skipped. ':'')+'Existing songs will be kept unless you enable replacement.');
      f.commit.disabled=false;
    }catch(e){f.summary.textContent='';f.preview.replaceChildren();show(readable(e),true);}
  }
  async function restore(){
    if(busy||!prepared)return;
    busy=true;const f=fields();f.commit.disabled=true;const allowReplace=f.replace.checked;
    const dbName='chordstage-library';
    let db=null,extraDB=null,report={songs:0,setlists:0,skippedSongs:0,skippedSetlists:0};
    try{
      show('Opening local song storage…');
      db=await openDB(dbName,['songs','audio']);
      if(!db.objectStoreNames.contains('songs'))throw new Error('The songs database is missing its songs store.');
      const existing=await getAll(db,'songs');
      const existingIds=new Set(existing.map(s=>s.id));
      const toWrite=prepared.songs.filter(s=>allowReplace||!existingIds.has(s.id));
      report.skippedSongs=prepared.songs.length-toWrite.length;
      if(toWrite.length)report.songs=await writeBatch(db,'songs',toWrite);
      // Setlists may be in main DB for v2 installations or a separate DB for v1.
      if(prepared.setlists.length){
        const hasMainSetlists=db.objectStoreNames.contains('setlists');
        extraDB=hasMainSetlists?db:await openDB('chordstage-setlists',['setlists']);
        const oldLists=await getAll(extraDB,'setlists');
        const listIds=new Set(oldLists.map(s=>s.id));
        const toImport=prepared.setlists.filter(s=>allowReplace||!listIds.has(s.id));
        report.skippedSetlists=prepared.setlists.length-toImport.length;
        if(toImport.length)report.setlists=await writeBatch(extraDB,'setlists',toImport);
      }
      local=report;
      show('Restore complete: '+report.songs+' songs and '+report.setlists+' setlists added'+
        (report.skippedSongs+report.skippedSetlists?' ('+(report.skippedSongs+report.skippedSetlists)+' existing items kept).':'.')+
        ' Open ChordStage and refresh to see them.');
      f.summary.textContent='Success — your other stored songs were preserved.';
      f.replace.checked=false;
    }catch(e){
      show('Restore stopped: '+readable(e)+'. Songs already written were not deleted. Close other ChordStage tabs before retrying.',true);
      f.commit.disabled=false;
    }finally{
      if(extraDB&&extraDB!==db)extraDB.close();
      if(db)db.close();
      busy=false;
    }
  }
  function init(){
    const f=fields();if(!f.file||!f.commit)return;
    f.file.addEventListener('change',prepare);
    f.commit.addEventListener('click',restore);
    show('Choose a backup to inspect it before restoring.');
  }
  if(typeof document!=='undefined'){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
    else init();
  }
  window.ChordStageBackupRestore={inspect,normalizeSong,normalizeSetlist};
})();