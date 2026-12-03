/* ChordStage — local-first songbook. No accounts, tracking or third-party libraries. */
'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const SHARPS=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const FLATS=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  const NAME_TO_PC=new Map([...SHARPS,...FLATS].map(n=>[n,SHARPS.indexOf(n)>=0?SHARPS.indexOf(n):FLATS.indexOf(n)]));
  const audio=$('audioPlayer');
  let db,songs=[],selected=null,editorId=null,audioUrl=null,pendingAnalysis=null,installEvent=null;
  let offset=0,fontSize=Math.max(15,Math.min(56,Number(localStorage.getItem('cs-font'))||22));
  let currentTab='chart',scrollRunning=false,scrollFrame=0,lastScrollAt=0,toastTimer,libraryType='chords',setlistsActive=false,currentSetlistId=null;
  const isLyrics=s=>s?.kind==='lyrics';
  const LANGUAGES=['English','Hindi','Tamil','Telugu','Kannada','Malayalam','Other'];
  const PACES=['Slow','Medium','Fast'];
  function songTags(song){const t=song?.tags&&typeof song.tags==='object'?song.tags:{};return {language:LANGUAGES.includes(t.language)?t.language:'',pace:PACES.includes(t.pace)?t.pace:''};}

  function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3500);}
  function uid(){return (globalThis.crypto&&crypto.randomUUID)?crypto.randomUUID():`song-${Date.now()}-${Math.random().toString(36).slice(2)}`;}
  // Open the existing song/audio database at its CURRENT version. Forcing
  // a schema upgrade blocks on older installed tabs that keep v1 open, leaving
  // every app button without handlers while main() awaits the database.
  // A v2 database already containing setlists is reused unchanged.
  let setlistsDB=null;
  function openDB(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('chordstage-library');
      req.onupgradeneeded=()=>{
        const d=req.result;
        if(!d.objectStoreNames.contains('songs'))d.createObjectStore('songs',{keyPath:'id'});
        if(!d.objectStoreNames.contains('audio'))d.createObjectStore('audio',{keyPath:'id'});
      };
      req.onsuccess=()=>{
        const connection=req.result;
        connection.onversionchange=()=>connection.close();
        resolve(connection);
      };
      req.onerror=()=>reject(req.error||new Error('Could not open local song database'));
      req.onblocked=()=>{console.warn('ChordStage song database is blocked by another open tab');};
    });
  }
  function openSetlistsDB(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('chordstage-setlists',1);
      req.onupgradeneeded=()=>{
        const d=req.result;
        if(!d.objectStoreNames.contains('setlists'))d.createObjectStore('setlists',{keyPath:'id'});
      };
      req.onsuccess=()=>{
        setlistsDB=req.result;
        setlistsDB.onversionchange=()=>setlistsDB?.close();
        resolve();
      };
      req.onerror=()=>reject(req.error||new Error('Could not open local setlists database'));
      req.onblocked=()=>reject(new Error('Setlists database blocked by another tab'));
    });
  }
  async function prepareSetlistsStore(){
    // Keep existing v2 setlists in place; never downgrade or clear that DB.
    if(db.objectStoreNames.contains('setlists'))return;
    await openSetlistsDB();
  }
  function databaseFor(store){
    if(store==='setlists'&&setlistsDB)return setlistsDB;
    return db;
  }
  function read(store,key){
    return new Promise((resolve,reject)=>{
      try{
        const q=databaseFor(store).transaction(store,'readonly').objectStore(store);
        const r=key===undefined?q.getAll():q.get(key);
        r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||new Error('Could not read local '+store));
      }catch(e){reject(e);}
    });
  }
  function write(store,value,remove=false){
    return new Promise((resolve,reject)=>{
      try{
        const tx=databaseFor(store).transaction(store,'readwrite');
        tx.objectStore(store)[remove?'delete':'put'](value);
        tx.oncomplete=()=>resolve();
        tx.onerror=()=>reject(tx.error||new Error('Could not save to device'));
        tx.onabort=()=>reject(tx.error||new Error('Storage transaction failed'));
      }catch(e){reject(e);}
    });
  }
  async function saveSong(song){song.tags=songTags(song);song.updatedAt=Date.now();await write('songs',song);const i=songs.findIndex(s=>s.id===song.id);if(i<0)songs.push(song);else songs[i]=song;selected=song;renderLibrary();renderSong();}
  async function seedLibrary(){const demo={id:uid(),title:'Midnight Roads',artist:'Your first stage chart',key:'C',bpm:94,chart:'Intro:\n[C]   [G]   [Am]   [F]\n\nVerse 1:\n[C]We set our sails for the [G]morning light\n[Am]Chasing every star [F]through the night\n[C]Every mile a story [G]left to tell\n[Am]Follow that old rhythm [F]we know well\n\nChorus:\n[F]Take me down those [C]midnight roads\n[G]Where the wild wind [Am]comes and goes\n[F]Hold the note and [C]let it ring\n[G]We still have a [C]song to sing',cues:[{t:0,chord:'C'},{t:2.6,chord:'G'},{t:5.2,chord:'Am'},{t:7.9,chord:'F'},{t:10.5,chord:'C'}],updatedAt:Date.now()};await write('songs',demo);songs=[demo];}
  function normOffset(n){return ((n%12)+12)%12;}
  function transposeRoot(root,steps,preferFlat){const pc=NAME_TO_PC.get(root);if(pc===undefined)return root;return (preferFlat?FLATS:SHARPS)[normOffset(pc+steps)];}
  function transposeChord(raw,steps){const chord=String(raw||'').trim();if(!steps||!chord)return chord;const m=chord.match(/^([A-G](?:#|b)?)([^/]*?)(?:\/([A-G](?:#|b)?))?$/);if(!m)return chord;const flat=chord.includes('b')||['F','Bb','Eb','Ab','Db','Gb'].includes(selected?.key);return transposeRoot(m[1],steps,flat)+m[2]+(m[3]?'/'+transposeRoot(m[3],steps,flat):'');}
  function formatOffset(){return offset===0?'Original':`${offset>0?'+':''}${offset} st`}
  function formatDuration(time){if(!Number.isFinite(time))return '0:00';const s=Math.max(0,Math.floor(time));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
  function renderLibrary(){
    const list=$('songList');list.replaceChildren();const q=$('searchInput').value.trim().toLocaleLowerCase();
    if(setlistsActive){
      $('library-tag-filters')?.classList.add('hidden');
      const m=$('searchInput').value.trim();
      $('librarySetlists').classList.add('active');$('librarySetlists').setAttribute('aria-pressed','true');
      $('libraryChords').classList.remove('active');$('libraryLyrics').classList.remove('active');
      $('libraryChords').setAttribute('aria-pressed','false');$('libraryLyrics').setAttribute('aria-pressed','false');
      $('searchInput').placeholder='Search setlists';
      $('newSongBtn').textContent='＋ Create setlist';
      $('songCount').textContent=window.ChordStageSetlists?.all().length||0;
      $('libraryHeading').textContent='Setlists';
      window.ChordStageSetlists?.renderSidebar(list,m);
      return;
    }
    $('library-tag-filters')?.classList.remove('hidden');
    $('librarySetlists').classList.remove('active');$('librarySetlists').setAttribute('aria-pressed','false');
    $('libraryHeading').textContent='Song Library';
    const matches=s=>libraryType==='lyrics'?isLyrics(s):!isLyrics(s);
    const languageFilter=$('filterLanguage').value,paceFilter=$('filterPace').value;
    const filtered=[...songs].filter(matches).sort((a,b)=>a.title.localeCompare(b.title)).filter(s=>{
      const tags=songTags(s);
      return (s.title+' '+(s.artist||'')).toLocaleLowerCase().includes(q)
        &&(!languageFilter||tags.language===languageFilter)
        &&(!paceFilter||tags.pace===paceFilter);
    });
    $('songCount').textContent=songs.filter(matches).length;
    $('libraryChords').classList.toggle('active',libraryType==='chords');$('libraryLyrics').classList.toggle('active',libraryType==='lyrics');
    $('libraryChords').setAttribute('aria-pressed',String(libraryType==='chords'));
    $('libraryLyrics').setAttribute('aria-pressed',String(libraryType==='lyrics'));
    $('newSongBtn').textContent=libraryType==='lyrics'?'＋ Add lyrics song':'＋ Add chord song';
    $('searchInput').placeholder=libraryType==='lyrics'?'Search lyrics titles or artists':'Search chord songs or artists';
    for(const song of filtered){
      const button=document.createElement('button');button.className='song-item'+(selected?.id===song.id?' active':'');button.setAttribute('role','listitem');
      const title=document.createElement('strong');title.textContent=song.title;
      const info=document.createElement('small');info.textContent=`${song.artist||'Unknown artist'}  ·  ${isLyrics(song)?(song.lyricSections?.length||0)+' sections':song.key||'C'}`;
      button.append(title,info);
      const tags=songTags(song),tagLine=document.createElement('span');tagLine.className='song-tag-line';
      for(const value of [tags.language,tags.pace])if(value){const chip=document.createElement('span');chip.className='song-tag-chip';chip.textContent=value;tagLine.append(chip);}
      if(tagLine.childElementCount)button.append(tagLine);
      button.addEventListener('click',()=>{selectSong(song.id);$('sidebar').classList.remove('open');});list.append(button);
    }
    if(!filtered.length){const e=document.createElement('p');e.style.cssText='padding:12px;color:#8290a7;font-size:13px';e.textContent=(q||languageFilter||paceFilter)?'No songs match your search and tag filters.':libraryType==='lyrics'?'No lyrics yet. Tap Add lyrics song to begin.':'No chord songs in this library.';list.append(e);}
  }
  function switchLibrary(type){
    setlistsActive=false;$('searchInput').value='';$('setlistWorkspace').classList.add('hidden');
    libraryType=type==='lyrics'?'lyrics':'chords';localStorage.setItem('cs-library-type',libraryType);
    const first=songs.find(s=>libraryType==='lyrics'?isLyrics(s):!isLyrics(s));
    if(first)selectSong(first.id);
    else{stopScroll();audio.pause();selected=null;renderLibrary();renderSong();}
    renderLibrary();
  }
  function updateSetlistSongNav(){const prev=$('setlistPrevSong'),next=$('setlistNextSong');if(!prev||!next)return;const list=window.ChordStageSetlists?.all?.().find(item=>item.id===currentSetlistId);const index=list?list.songIds.indexOf(selected?.id):-1;const active=Boolean(list&&index>=0);prev.disabled=!active||index<=0;next.disabled=!active||index>=list.songIds.length-1;prev.classList.toggle('song-nav-enabled',!prev.disabled);next.classList.toggle('song-nav-enabled',!next.disabled);}
  function navigateSetlistSong(direction){const list=window.ChordStageSetlists?.all?.().find(item=>item.id===currentSetlistId);if(!list||!selected)return;const index=list.songIds.indexOf(selected.id);const target=list.songIds[index+direction];if(!target)return;if(!songs.some(song=>song.id===target)){toast('This song is no longer in the library');return;}selectSong(target,true);}
  function selectSong(id,keepSetlistContext=false){const s=songs.find(song=>song.id===id);if(!s)return;if(!keepSetlistContext)currentSetlistId=null;setlistsActive=false;$('setlistWorkspace').classList.add('hidden');stopScroll();audio.pause();selected=s;libraryType=isLyrics(s)?'lyrics':'chords';localStorage.setItem('cs-library-type',libraryType);offset=0;pendingAnalysis=null;localStorage.setItem('cs-selected',id);renderLibrary();renderSong();loadAudio();updateSetlistSongNav();if(keepScreenAwake&&document.body.classList.contains('stage-active'))requestScreenWakeLock();}
  function lineElement(line){const row=document.createElement('div');row.className='chart-line';if(!line.trim()){row.textContent='\u00a0';return row;}const re=/\[([^\]]+)\]/g;let matches=[...line.matchAll(re)];if(!matches.length){row.classList.add(/^\s*(intro|verse|chorus|bridge|outro|interlude|pre-chorus|solo|instrumental|ending|refrain)[\w\s-]*:/i.test(line)?'section-line':'plain-line');row.textContent=line;return row;}let first=matches[0].index;if(first>0)row.append(document.createTextNode(line.slice(0,first)));for(let i=0;i<matches.length;i++){const match=matches[i],end=match.index+match[0].length,next=matches[i+1]?.index??line.length;const pair=document.createElement('span');pair.className='chord-pair';const chord=document.createElement('span');chord.className='chord-label';chord.textContent=transposeChord(match[1],offset);const lyric=document.createElement('span');lyric.className='lyric-text';lyric.textContent=line.slice(end,next)||'\u00a0';pair.append(chord,lyric);row.append(pair);}return row;}
  function renderChart(){const paper=$('chartPaper');paper.replaceChildren();paper.style.setProperty('--chart-font',fontSize+'px');
    const lyrics=isLyrics(selected);
    const composition=selected?.composition;
    const renderedLyrics=Boolean(lyrics&&window.ChordStageLyrics?.render(paper,selected?.lyricSections));
    const structured=Boolean(!lyrics&&composition&&window.ChordStageNotation?.render(paper,composition,chord=>transposeChord(chord,offset)));
    paper.classList.toggle('structured-chart',structured);
    paper.classList.toggle('lyrics-sheet',renderedLyrics);
    if(!structured&&!renderedLyrics){for(const line of String(selected?.chart||'').split(/\r?\n/))paper.append(lineElement(line));}
    if(!structured&&!renderedLyrics&&!selected?.chart?.trim()){const e=document.createElement('p');e.className='no-chords';e.textContent='No chart yet. Tap Edit to add chords and lyrics.';paper.append(e);}
    const key=transposeRoot(selected?.key||'C',offset,Boolean(selected?.key?.includes('b')));
    $('songMeta').textContent=lyrics?`Lyrics · ${selected?.bpm||90} BPM`:`Key of ${key}  ·  ${selected?.bpm||90} BPM${selected?.timeSignature?'  ·  '+selected.timeSignature:''}`;
    $('transposeLabel').textContent=formatOffset();$('fontLabel').textContent=fontSize;$('chartContainer').scrollTop=0;
  }
  function renderSong(){const has=Boolean(selected);updateSetlistSongNav();$('songWorkspace').classList.toggle('hidden',setlistsActive||!has);$('emptyState').classList.toggle('hidden',setlistsActive||has);
    document.body.classList.toggle('lyrics-mode',has&&isLyrics(selected));
    $('mainChartTab').textContent=has&&isLyrics(selected)?'LYRICS':'CHORD SHEET';
    if(!has)return;
    $('songTitle').textContent=selected.title;$('songArtist').textContent=selected.artist||'Unknown artist';
    if(isLyrics(selected))setTab('chart');
    renderChart();renderCues();updatePlayer();
  }
  function setTab(name){if(isLyrics(selected))name='chart';stopScroll();currentTab=name;for(const n of ['chart','play','timings','analyze'])$(n+'Panel').classList.toggle('hidden',n!==name);document.querySelectorAll('.tab').forEach(el=>el.classList.toggle('active',el.dataset.tab===name));if(name==='timings')renderCues();if(name==='play')updatePlayer();}
  function setFont(next){fontSize=Math.max(15,Math.min(56,next));localStorage.setItem('cs-font',String(fontSize));$('chartPaper').style.setProperty('--chart-font',fontSize+'px');$('fontLabel').textContent=fontSize;}
  function scrollTick(ts){if(!scrollRunning)return;let seconds=Math.min(.1,(ts-lastScrollAt)/1000);lastScrollAt=ts;const mode=$('bpmMode').checked;const val=Number($('scrollSpeed').value);const velocity=mode?(Number(selected?.bpm||90)/60)*val:val;const c=$('chartContainer');c.scrollTop+=velocity*seconds;if(c.scrollTop+c.clientHeight>=c.scrollHeight-2){stopScroll();toast('Reached the bottom of the chart');return;}scrollFrame=requestAnimationFrame(scrollTick);}
  function stopScroll(){scrollRunning=false;cancelAnimationFrame(scrollFrame);$('scrollToggle').textContent='▶ Auto-scroll';}
  function toggleScroll(){if(scrollRunning){stopScroll();return;}if(!$('chartContainer').scrollHeight||!selected)return;scrollRunning=true;lastScrollAt=performance.now();$('scrollToggle').textContent='Ⅱ Pause scroll';scrollFrame=requestAnimationFrame(scrollTick);}
  function updateScrollSetting(){const b=$('bpmMode').checked,v=$('scrollSpeed').value;$('scrollSettingLabel').textContent=b?'PIXELS / BEAT':'SCROLL SPEED';$('scrollSpeedLabel').textContent=`${v} ${b?'px/beat':'px/s'}`;localStorage.setItem('cs-bpmMode',b?'1':'0');localStorage.setItem('cs-scrollSpeed',v);}
  function safeTime(x){return Math.max(0,Math.round((Number(x)||0)*100)/100);}
  function sortedCues(){return [...(selected?.cues||[])].filter(c=>Number.isFinite(Number(c.t))).sort((a,b)=>Number(a.t)-Number(b.t));}
  function currentCueAt(time,cues){let i=-1;for(let j=0;j<cues.length;j++){if(Number(cues[j].t)<=time+0.025)i=j;else break;}return i;}
  function updatePlayer(){const cues=sortedCues();const now=Number(audio.currentTime)||0;const idx=currentCueAt(now,cues);$('currentChord').textContent=idx>=0?transposeChord(cues[idx].chord,offset):'—';$('nextChord').textContent=cues[idx+1]?transposeChord(cues[idx+1].chord,offset):'—';$('nextCountdown').textContent=cues[idx+1]?`in ${(Number(cues[idx+1].t)-now).toFixed(1)}s`:'—';$('audioTime').textContent=formatDuration(now);$('audioDuration').textContent=formatDuration(audio.duration);$('seekSlider').value=Number.isFinite(audio.duration)&&audio.duration>0?Math.round(now/audio.duration*1000):0;$('playBtn').textContent=audio.paused?'▶':'Ⅱ';$('playBtn').disabled=!audio.src;$('skipBackBtn').disabled=!audio.src;$('skipAheadBtn').disabled=!audio.src;const pills=$('cueStrip').children;for(let i=0;i<pills.length;i++)pills[i].classList.toggle('active',i===idx);}
  function renderCues(){if(!selected)return;const cues=sortedCues();$('timingCount').textContent=`${cues.length} changes`;const strip=$('cueStrip');strip.replaceChildren();for(const [i,c] of cues.entries()){const b=document.createElement('button');b.className='cue-pill';const name=document.createElement('strong');name.textContent=transposeChord(c.chord,offset);const t=document.createElement('small');t.textContent=formatDuration(Number(c.t));b.append(name,t);b.title=`Jump to ${c.chord} at ${c.t}s`;b.addEventListener('click',()=>{if(audio.src){audio.currentTime=Number(c.t);updatePlayer();}else toast('Attach a recording in Play Along first');});strip.append(b);}const rows=$('cueRows');rows.replaceChildren();if(!cues.length){const p=document.createElement('p');p.style.cssText='padding:15px;color:#8996af;font-size:13px';p.textContent='No chord timings yet. Add a change or run the audio analyzer.';rows.append(p);}for(const cue of cues){const row=document.createElement('div');row.className='cue-edit-row';const time=document.createElement('input');time.type='number';time.min='0';time.step='.01';time.value=cue.t;time.setAttribute('aria-label','Chord start time in seconds');const name=document.createElement('input');name.value=cue.chord;name.maxLength=30;name.setAttribute('aria-label','Chord symbol');const actions=document.createElement('div');actions.className='cue-row-actions';const jump=document.createElement('button');jump.className='button button-secondary';jump.textContent='▶';jump.title='Jump to cue';jump.addEventListener('click',()=>{if(audio.src){audio.currentTime=Number(cue.t);setTab('play');}else toast('Attach a recording first');});const remove=document.createElement('button');remove.className='button button-danger';remove.textContent='×';remove.title='Delete cue';remove.addEventListener('click',async()=>{selected.cues=selected.cues.filter(c=>c!==cue);try{await saveSong(selected);toast('Timing deleted');}catch(err){toast('Could not delete: '+err.message);}});actions.append(jump,remove);row.append(time,name,actions);time.addEventListener('change',async()=>{cue.t=safeTime(time.value);try{await saveSong(selected);}catch(e){toast(e.message);}});name.addEventListener('change',async()=>{cue.chord=name.value.trim();try{await saveSong(selected);}catch(e){toast(e.message);}});rows.append(row);}updatePlayer();}
  function addCue(time,chord){if(!selected)return;selected.cues=Array.isArray(selected.cues)?selected.cues:[];selected.cues.push({t:safeTime(time),chord:String(chord||'C').trim().slice(0,30)||'C'});saveSong(selected).then(()=>toast('Chord timing saved')).catch(e=>toast(e.message));}
  async function loadAudio(){if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl=null;}audio.removeAttribute('src');audio.load();$('audioName').textContent='No recording attached';$('removeAudioBtn').classList.add('hidden');if(!selected){updatePlayer();return;}const songId=selected.id;try{const item=await read('audio',songId);if(!selected||selected.id!==songId)return;if(item?.blob){audioUrl=URL.createObjectURL(item.blob);audio.src=audioUrl;audio.load();$('audioName').textContent=item.name||'Attached recording';$('removeAudioBtn').classList.remove('hidden');}}catch(e){toast('Could not read recording: '+e.message);}updatePlayer();}
  async function attachAudio(file){if(!file||!selected)return;if(file.size>130*1024*1024){toast('File exceeds the 130 MB per-recording limit');return;}const id=selected.id;try{await write('audio',{id,blob:file,name:file.name,type:file.type||''});await loadAudio();toast('Audio saved on this device. Remember to keep your original file.');}catch(e){toast('Could not save audio. Check available device storage.');}}
  function exportBackup(){const data={format:'ChordStage',version:1,exportedAt:new Date().toISOString(),note:'Chord charts, lyric arrangements, song tags and setlists are included. Audio recordings are NOT included.',songs:songs.map(s=>({id:s.id,title:s.title,artist:s.artist,key:s.key,bpm:s.bpm,chart:s.chart,cues:s.cues||[],timeSignature:s.timeSignature||'4/4',composition:s.composition||null,kind:isLyrics(s)?'lyrics':'chords',lyricSections:isLyrics(s)?s.lyricSections||[]:undefined,tags:songTags(s),updatedAt:s.updatedAt})),setlists:window.ChordStageSetlists?.all()||[]};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`chordstage-backup-${new Date().toISOString().slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Songs, lyrics, setlists and timings exported (audio excluded)');}
  function normaliseImported(x){if(!x||typeof x!=='object'||typeof x.title!=='string'||!x.title.trim())return null;return{id:typeof x.id==='string'&&x.id.length<120?x.id:uid(),title:x.title.slice(0,140).trim(),artist:String(x.artist||'').slice(0,140),key:SHARPS.includes(x.key)||FLATS.includes(x.key)?x.key:'C',bpm:Math.max(30,Math.min(300,Number(x.bpm)||90)),kind:x.kind==='lyrics'?'lyrics':'chords',lyricSections:x.kind==='lyrics'&&window.ChordStageLyrics?window.ChordStageLyrics.normalize(x.lyricSections||[{title:'Lyrics',text:x.chart||''}]):undefined,timeSignature:String(x.timeSignature||'4/4').slice(0,8),composition:x.composition&&window.ChordStageComposer?window.ChordStageComposer.normalize(x.composition):null,tags:{language:LANGUAGES.includes(x.tags?.language)?x.tags.language:'',pace:PACES.includes(x.tags?.pace)?x.tags.pace:''},chart:String(x.chart||'').slice(0,100000),cues:Array.isArray(x.cues)?x.cues.slice(0,3000).map(c=>({t:safeTime(c.t),chord:String(c.chord||'').slice(0,30)})):[],updatedAt:Date.now()};}
  async function importBackup(file){
    if(!file)return;
    if(file.size>8*1024*1024){toast('Backup too large');return;}
    try{
      const json=JSON.parse(await file.text());
      if(json.format!=='ChordStage'||!Array.isArray(json.songs)||json.songs.length>3000)throw new Error('This is not a valid ChordStage backup.');
      const valid=json.songs.map(normaliseImported).filter(Boolean);
      const importedSetlists=window.ChordStageSetlists?.importData(json.setlists||[])||[];
      if(!valid.length&&!importedSetlists.length)throw new Error('No valid songs or setlists in backup');
      const overlap=valid.filter(s=>songs.some(existing=>existing.id===s.id)).length;
      const setlistOverlap=importedSetlists.filter(s=>(window.ChordStageSetlists?.all()||[]).some(old=>old.id===s.id)).length;
      if((overlap||setlistOverlap)&&!confirm(`${overlap} matching songs and ${setlistOverlap} matching setlists will be replaced. Continue?`))return;
      for(const song of valid){await write('songs',song);const index=songs.findIndex(s=>s.id===song.id);if(index>=0)songs[index]=song;else songs.push(song);}
      const setlistCount=await window.ChordStageSetlists?.restore(importedSetlists)||0;
      if(valid.length)selectSong(valid[0].id);
      else if(setlistCount)openSetlists();
      renderLibrary();
      toast(`Restored ${valid.length} songs and ${setlistCount} setlists. Audio excluded.`);
    }catch(e){toast('Restore failed: '+e.message);}
    finally{$('backupInput').value='';}
  }
  function openEditor(newSong=false){editorId=newSong?null:selected?.id||null;const song=newSong?{title:'',artist:'',key:'C',bpm:90,chart:'',cues:[]}:selected;if(!song)return;$('editorHeading').textContent=newSong?'Add a new song':'Edit song';$('editTitle').value=song.title;$('editArtist').value=song.artist||'';$('editKey').value=song.key||'C';$('editBpm').value=song.bpm||90;$('editChart').value=song.chart||'';const tags=songTags(song);$('editLanguage').value=tags.language;$('editPace').value=tags.pace;$('deleteSongBtn').classList.toggle('hidden',newSong);$('editorDialog').showModal();}
  async function handleSave(e){e.preventDefault();const title=$('editTitle').value.trim();if(!title){$('editTitle').focus();toast('Enter a song title');return;}const original=editorId?songs.find(s=>s.id===editorId):null;const song={id:original?.id||uid(),title,artist:$('editArtist').value.trim(),key:$('editKey').value,bpm:Math.max(30,Math.min(300,Number($('editBpm').value)||90)),chart:$('editChart').value,tags:{language:$('editLanguage').value,pace:$('editPace').value},timeSignature:original?.timeSignature||'4/4',composition:null,cues:original?.cues||[],updatedAt:Date.now()};try{await saveSong(song);$('editorDialog').close();offset=0;localStorage.setItem('cs-selected',song.id);renderSong();if(!original)await loadAudio();toast(original?'Song updated':'Song added to library');}catch(err){toast('Could not save song: '+err.message);}}
  async function deleteCurrentSong(){if(!editorId||!confirm(`Delete “${selected.title}”? This also deletes its attached recording from this device.`))return;try{await write('songs',editorId,true);await write('audio',editorId,true);songs=songs.filter(s=>s.id!==editorId);$('editorDialog').close();selected=null;if(songs.length)selectSong(songs[0].id);else{audio.pause();audio.removeAttribute('src');audio.load();localStorage.removeItem('cs-selected');renderSong();renderLibrary();}toast('Song and attached recording deleted');}catch(e){toast('Could not delete song: '+e.message);}}
  let keepScreenAwake=localStorage.getItem('cs-keep-screen-awake')==='1';
  async function requestScreenWakeLock(){
    if(!keepScreenAwake||!document.body.classList.contains('stage-active')||document.visibilityState==='hidden')return;
    if(!('wakeLock' in navigator)){toast('Screen wake lock is not supported by this browser');updateWakeButton();return;}
    try{
      if(window._csWakeLock&&!window._csWakeLock.released)return;
      window._csWakeLock=await navigator.wakeLock.request('screen');
      window._csWakeLock.addEventListener('release',()=>{window._csWakeLock=null;updateWakeButton();if(keepScreenAwake&&document.body.classList.contains('stage-active')&&document.visibilityState!=='hidden')requestScreenWakeLock();});
      updateWakeButton();
    }catch(e){window._csWakeLock=null;toast('Could not keep the screen awake. Check browser or battery settings.');updateWakeButton();}
  }
  function updateWakeButton(){
    const button=$('stageWakeToggle');if(!button)return;
    button.textContent=keepScreenAwake?'☀ Screen awake: ON':'☀ Keep screen awake: OFF';
    button.classList.toggle('is-awake',keepScreenAwake);
    button.setAttribute('aria-pressed',String(keepScreenAwake));
  }
  async function toggleScreenAwake(){
    keepScreenAwake=!keepScreenAwake;
    localStorage.setItem('cs-keep-screen-awake',keepScreenAwake?'1':'0');
    if(keepScreenAwake)await requestScreenWakeLock();
    else{try{await window._csWakeLock?.release();}catch(e){}window._csWakeLock=null;updateWakeButton();}
  }
  async function stageMode(){
    setTab('chart');document.body.classList.add('stage-active');
    let exit=$('stageExit');
    if(!exit){exit=document.createElement('button');exit.id='stageExit';exit.className='stage-exit';exit.textContent='✕ Exit stage';exit.addEventListener('click',exitStage);document.body.append(exit);}
    exit.classList.remove('hidden');
    let wake=$('stageWakeToggle');
    if(!wake){wake=document.createElement('button');wake.id='stageWakeToggle';wake.type='button';wake.className='stage-wake-toggle';wake.addEventListener('click',toggleScreenAwake);document.body.append(wake);}
    wake.classList.remove('hidden');updateWakeButton();
    try{if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();}catch(e){/* fullscreen is optional on mobile browsers */}
    if(keepScreenAwake)await requestScreenWakeLock();
  }
  async function exitStage(){
    document.body.classList.remove('stage-active');$('stageExit')?.classList.add('hidden');$('stageWakeToggle')?.classList.add('hidden');
    stopScroll();
    try{await window._csWakeLock?.release();}catch(e){}window._csWakeLock=null;
    try{if(document.fullscreenElement)await document.exitFullscreen();}catch(e){}
  }
  async function analyze(){if(!audio.src){toast('Attach an audio file in Play Along first');setTab('play');return;}if(!window.ChordStageAnalyzer){toast('The audio analyzer did not load');return;}const run=$('analyzeBtn');run.disabled=true;pendingAnalysis=null;$('analysisResult').classList.add('hidden');$('analysisProgress').classList.remove('hidden');$('analysisProgress').textContent='Decoding and analyzing your recording locally…';try{const result=await window.ChordStageAnalyzer.analyze(audioUrl||audio.src,p=>{$('analysisProgress').textContent=`Estimating harmony… ${Math.round(p*100)}%`;});if(!result.cues.length)throw new Error('No clear harmonic segments found. Try a different recording.');pendingAnalysis=result.cues;$('analysisSummary').textContent=`Found ${result.cues.length} estimated changes over ${formatDuration(result.duration)}. ${result.truncated?'Only the first 12 minutes were analyzed. ':''}These are major/minor triad estimates, not a verified transcription.`;$('analysisResult').classList.remove('hidden');toast('Estimated chords ready for review');}catch(e){toast('Analysis failed: '+e.message);}finally{run.disabled=false;$('analysisProgress').classList.add('hidden');}}
  function openSetlists(){
    setlistsActive=true;$('searchInput').value='';stopScroll();audio.pause();
    $('setlistWorkspace').classList.remove('hidden');
    $('songWorkspace').classList.add('hidden');
    $('emptyState').classList.add('hidden');
    renderLibrary();window.ChordStageSetlists?.renderWorkspace();
    $('sidebar').classList.remove('open');
  }
  function refreshSetlists(){renderLibrary();window.ChordStageSetlists?.renderWorkspace();}
  function chooseNewSong(){
    if(setlistsActive)window.ChordStageSetlists?.openEditor();
    else if(libraryType==='lyrics')window.ChordStageLyrics?.open(null);
    else openComposerFor(null);
  }
   function openComposerFor(song){ if(!window.ChordStageComposer){toast('Chord Composer is unavailable');return;} window.ChordStageComposer.open(song); }
   function connectEvents(){for(const key of [...new Set([...SHARPS,...FLATS])]){const option=document.createElement('option');option.value=key;option.textContent=key;$('editKey').append(option);}
    $('libraryChords').addEventListener('click',()=>switchLibrary('chords'));$('libraryLyrics').addEventListener('click',()=>switchLibrary('lyrics'));
    $('librarySetlists').addEventListener('click',openSetlists);
    $('setlistLibraryToggle').addEventListener('click',()=>$('sidebar').classList.add('open'));
    $('searchInput').addEventListener('input',renderLibrary);$('filterLanguage').addEventListener('change',renderLibrary);$('filterPace').addEventListener('change',renderLibrary);$('newSongBtn').addEventListener('click',chooseNewSong);$('emptyAddBtn').addEventListener('click',chooseNewSong);$('newSongClose').addEventListener('click',()=>$('newSongDialog').close());$('newSongQuick').addEventListener('click',()=>{$('newSongDialog').close();openEditor(true);});$('newSongCompose').addEventListener('click',()=>{$('newSongDialog').close();openComposerFor(null);});$('editSongBtn').addEventListener('click',()=>isLyrics(selected)?window.ChordStageLyrics?.open(selected):selected?.composition?openComposerFor(selected):openEditor(false));$('cancelEditor').addEventListener('click',()=>$('editorDialog').close());$('cancelEditorTop').addEventListener('click',()=>$('editorDialog').close());$('editorForm').addEventListener('submit',handleSave);$('deleteSongBtn').addEventListener('click',deleteCurrentSong);
    $('libraryToggle').addEventListener('click',()=>$('sidebar').classList.add('open'));$('closeSidebar').addEventListener('click',()=>$('sidebar').classList.remove('open'));
    document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>setTab(t.dataset.tab)));$('stageBtn').addEventListener('click',stageMode);document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&document.body.classList.contains('stage-active'))exitStage();});
    $('transposeDown').addEventListener('click',()=>{offset=Math.max(-11,offset-1);renderChart();renderCues();});$('transposeUp').addEventListener('click',()=>{offset=Math.min(11,offset+1);renderChart();renderCues();});$('transposeReset').addEventListener('click',()=>{offset=0;renderChart();renderCues();});
    $('fontDown').addEventListener('click',()=>setFont(fontSize-2));$('fontUp').addEventListener('click',()=>setFont(fontSize+2));$('setlistPrevSong').addEventListener('click',()=>navigateSetlistSong(-1));$('setlistNextSong').addEventListener('click',()=>navigateSetlistSong(1));$('scrollToggle').addEventListener('click',toggleScroll);$('scrollSpeed').addEventListener('input',updateScrollSetting);$('bpmMode').addEventListener('change',updateScrollSetting);
    $('audioInput').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)attachAudio(f);e.target.value='';});$('removeAudioBtn').addEventListener('click',async()=>{if(!selected||!confirm('Remove the locally saved recording for this song?'))return;try{await write('audio',selected.id,true);await loadAudio();toast('Recording removed');}catch(e){toast(e.message);}});
    $('playBtn').addEventListener('click',()=>{if(!audio.src)return;if(audio.paused)audio.play().catch(e=>toast('Playback not supported: '+e.message));else audio.pause();});$('skipBackBtn').addEventListener('click',()=>{audio.currentTime=Math.max(0,audio.currentTime-5);});$('skipAheadBtn').addEventListener('click',()=>{audio.currentTime=Math.min(audio.duration||0,audio.currentTime+5);});$('seekSlider').addEventListener('input',e=>{if(Number.isFinite(audio.duration))audio.currentTime=(Number(e.target.value)/1000)*audio.duration;});for(const type of ['timeupdate','durationchange','play','pause','seeked','ended','loadedmetadata'])audio.addEventListener(type,updatePlayer);audio.addEventListener('error',()=>{if(audio.src)toast('Your browser cannot play this audio format. Try MP3 or WAV.');});
    $('addCueBtn').addEventListener('click',()=>addCue(Number.isFinite(audio.currentTime)?audio.currentTime:0,'C'));$('markNowBtn').addEventListener('click',()=>{const suggestion=sortedCues().at(-1)?.chord||'C';const name=prompt('Chord at the current playback time:',suggestion);if(name!==null)addCue(audio.currentTime,name);});
    $('analyzeBtn').addEventListener('click',analyze);$('applyAnalysisBtn').addEventListener('click',async()=>{if(!pendingAnalysis||!selected)return;if(selected.cues?.length&&!confirm('Replace existing chord timings with estimated changes?'))return;selected.cues=pendingAnalysis.map(c=>({...c}));try{await saveSong(selected);pendingAnalysis=null;setTab('timings');toast('Draft chord timings saved. Review them carefully.');}catch(e){toast(e.message);}});$('editLyricsBtn').addEventListener('click',()=>selected?.composition?openComposerFor(selected):openEditor(false));
    $('exportBtn').addEventListener('click',exportBackup);$('backupInput').addEventListener('change',e=>importBackup(e.target.files?.[0]));
    window.addEventListener('online',updateNetwork);window.addEventListener('offline',updateNetwork);window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('installBtn').classList.remove('hidden');});$('installBtn').addEventListener('click',async()=>{if(!installEvent)return;installEvent.prompt();await installEvent.userChoice;installEvent=null;$('installBtn').classList.add('hidden');});window.addEventListener('appinstalled',()=>toast('ChordStage installed!'));
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&scrollRunning){stopScroll();toast('Auto-scroll paused while the app was in the background');}else if(!document.hidden&&keepScreenAwake&&document.body.classList.contains('stage-active')){requestScreenWakeLock();}});
  }
  function updateNetwork(){$('connectionDot').classList.toggle('offline',!navigator.onLine);$('connectionText').textContent=navigator.onLine?'LOCAL FIRST':'OFFLINE READY';}
  // Check for updated app files before any IndexedDB operation can block initialization.
  function registerUpdates(){
    if(!('serviceWorker' in navigator)||!location.protocol.startsWith('http'))return;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(!sessionStorage.getItem('cs-v18-reloaded')){
        sessionStorage.setItem('cs-v18-reloaded','1');
        location.reload();
      }
    });
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
      .then(reg=>reg.update().catch(()=>{}))
      .catch(error=>console.warn('Offline update check failed:',error));
  }
  // Initialise the UI before waiting on any local storage operation.
  // Browser tabs with an older IndexedDB connection must never freeze all buttons.
  async function main(){
    try{registerUpdates();}catch(e){console.warn('Update registration failed:',e);}
    try{
      if(window.ChordStageSetlists)window.ChordStageSetlists.init({
        read,write,uid,toast,getSongs:()=>songs,
        openSong:(id,setlistId)=>{currentSetlistId=setlistId||null;selectSong(id,true);$('sidebar').classList.remove('open');},
        refresh:refreshSetlists
      });
      if(window.ChordStageLyrics)window.ChordStageLyrics.init({
        uid,saveSong,toast,
        deleteSong:async id=>{
          await write('songs',id,true);await write('audio',id,true);
          songs=songs.filter(s=>s.id!==id);
          if(selected?.id===id){
            selected=null;const next=songs.find(s=>isLyrics(s));
            if(next)selectSong(next.id);
            else{localStorage.removeItem('cs-selected');renderSong();renderLibrary();}
          }else renderLibrary();
        }
      });
      if(window.ChordStageComposer)window.ChordStageComposer.init({
        uid,saveSong,toast,
        openTextEditor:()=>{
          if(confirm('Editing as text removes the structured bar editor for this arrangement. Continue?'))openEditor(false);
          else openComposerFor(selected);
        },
        onSaved:async song=>{
          offset=0;localStorage.setItem('cs-selected',song.id);renderSong();await loadAudio();
        }
      });
      connectEvents();
      $('appLoadStatus').textContent='Loading saved songs…';
    }catch(e){
      console.error('ChordStage controls failed to initialize',e);
      $('appLoadStatus').textContent='App controls error — use Recover backup';
      return;
    }
    try{
      db=await openDB();
      songs=await read('songs');
      if(!Array.isArray(songs))songs=[];
      // Store the user's songs first, before ever touching Setlists storage.
      const remembered=localStorage.getItem('cs-selected');
      libraryType=localStorage.getItem('cs-library-type')==='lyrics'?'lyrics':'chords';
      selected=songs.find(s=>s.id===remembered)
        ||songs.find(s=>libraryType==='lyrics'?isLyrics(s):!isLyrics(s))
        ||songs[0]||null;
      if(selected)libraryType=isLyrics(selected)?'lyrics':'chords';
      if(!songs.length){await seedLibrary();selected=songs[0]||null;}
      $('fontLabel').textContent=fontSize;
      $('chartPaper').style.setProperty('--chart-font',fontSize+'px');
      $('bpmMode').checked=localStorage.getItem('cs-bpmMode')==='1';
      $('scrollSpeed').value=localStorage.getItem('cs-scrollSpeed')||30;
      updateScrollSetting();updateNetwork();renderLibrary();renderSong();setTab('chart');
      $('appLoadStatus').textContent=songs.length+' saved '+(songs.length===1?'song':'songs')+' loaded';
      await loadAudio();
    }catch(e){
      console.error('ChordStage could not read saved songs',e);
      $('appLoadStatus').textContent='Song storage error — use Recover backup';
      toast('Could not read saved songs. Do not clear site data. Use Recover backup.');
      return;
    }
    // Setlists are optional; errors here cannot prevent chord/lyrics access.
    try{
      await prepareSetlistsStore();
      await window.ChordStageSetlists?.load();
      renderLibrary();
    }catch(e){
      console.warn('Setlists failed to load, but songs remain available',e);
      toast('Setlist storage unavailable. Your songs can still be opened.');
    }
  }
  main();
  // Small pure functions exposed for automated verification.
  window.ChordStageMath={transposeRoot,transposeChord,formatDuration,normOffset};
})();