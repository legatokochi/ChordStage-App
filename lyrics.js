/* ChordStage — Vocalist Lyrics Library. Local-first, no external lyrics retrieval. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const TYPES=['Intro','Verse 1','Verse 2','Verse 3','Verse 4','Pre-Chorus','Chorus','Post-Chorus','Bridge','Interlude','Instrumental','Solo','Outro','Ending','Spoken','Custom'];
  const MAX_SECTIONS=80, MAX_TEXT=100000;
  let api=null, draft=[],editing=null,busy=false,dirty=false;

  function heading(name) {
    return String(name||'Section').replace(/[\r\n<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,65)||'Section';
  }
  function normalize(input) {
    if(!Array.isArray(input))return [];
    const output=[];let remaining=MAX_TEXT;
    for(const item of input.slice(0,MAX_SECTIONS)) {
      if(!item || typeof item!=='object')continue;
      const text=String(item.text||'').replace(/\r\n?/g,'\n').slice(0,remaining);
      remaining-=text.length;
      output.push({title:heading(item.title),text});
      if(remaining<=0)break;
    }
    return output;
  }
  function toText(sections) {
    return normalize(sections).map(s=>s.title+':\n'+s.text.trimEnd()).join('\n\n');
  }
  function render(host,sections) {
    host.replaceChildren();
    const content=normalize(sections);
    if(!content.length)return false;
    for(const section of content){
      const wrap=document.createElement('section');wrap.className='lyrics-sheet-section';
      const name=document.createElement('h3');name.className='lyrics-sheet-heading';name.textContent=section.title;
      const text=document.createElement('div');text.className='lyrics-sheet-text';text.textContent=section.text||' ';
      wrap.append(name,text);host.append(wrap);
    }
    return true;
  }
  function clearMessage(){const el=$('lyricsFormMessage');if(el){el.textContent='';el.classList.add('hidden');}}
  function notify(msg){
    const el=$('lyricsFormMessage');
    if(el){el.textContent=msg;el.classList.remove('hidden');el.scrollIntoView?.({block:'nearest'});}
    // The regular app toast sits behind <dialog>; keep errors visible inside the editor.
  }
  function markDirty(){dirty=true;clearMessage();}

  // Returning a copy lets Save incorporate paste-box contents without requiring
  // the vocalist to press "Add pasted lyrics" first.
  function includePendingPaste(sections,pending){
    const base=normalize(sections);
    const text=String(pending||'').replace(/\r\n?/g,'\n');
    if(!text.trim())return {sections:base,error:null};
    const count=base.reduce((n,part)=>n+part.text.length,0);
    if(count+text.length>MAX_TEXT)return {sections:base,error:'Lyrics exceed the 100,000-character limit'};
    if(base.length===1&&!base[0].text.trim())base[0].text=text;
    else{
      if(base.length>=MAX_SECTIONS)return {sections:base,error:'Maximum 80 sections reached. Please clear or combine sections before pasting.'};
      base.push({title:'Pasted Lyrics',text});
    }
    return {sections:base,error:null};
  }
  function button(label,title,handler,className='lyrics-tool'){
    const b=document.createElement('button');b.type='button';b.className=className;b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.addEventListener('click',handler);return b;
  }
  function drawSections(focusIndex=null){
    const box=$('lyricsSections');box.replaceChildren();
    draft.forEach((section,i)=>{
      const card=document.createElement('div');card.className='lyrics-section-card';
      const top=document.createElement('div');top.className='lyrics-section-top';
      const name=document.createElement('input');name.type='text';name.maxLength=65;name.value=section.title;name.className='lyrics-section-name';name.setAttribute('aria-label','Section heading '+(i+1));
      name.addEventListener('input',()=>{section.title=name.value;markDirty();});
      const actions=document.createElement('div');actions.className='lyrics-section-actions';
      const up=button('↑','Move '+section.title+' up',()=>move(i,-1));up.disabled=i===0;
      const down=button('↓','Move '+section.title+' down',()=>move(i,1));down.disabled=i===draft.length-1;
      const copy=button('⧉','Duplicate '+section.title,()=>duplicate(i));
      const remove=button('×','Remove '+section.title,()=>removeSection(i),'lyrics-tool lyrics-remove');
      actions.append(up,down,copy,remove);top.append(name,actions);
      const lyrics=document.createElement('textarea');lyrics.rows=5;lyrics.maxLength=MAX_TEXT;lyrics.value=section.text;lyrics.className='lyrics-section-textarea';lyrics.setAttribute('aria-label',section.title+' lyrics');lyrics.placeholder='Type or paste lyrics here. Line breaks and blank lines are preserved.';
      lyrics.addEventListener('input',()=>{section.text=lyrics.value;markDirty();$('lyricsCharCount').textContent=totalCharacters()+' characters';});
      card.append(top,lyrics);box.append(card);
      if(i===focusIndex)requestAnimationFrame(()=>lyrics.focus());
    });
    $('lyricsCharCount').textContent=totalCharacters()+' characters';
    $('lyricsSectionCount').textContent=draft.length+' '+(draft.length===1?'section':'sections');
  }
  const totalCharacters=()=>draft.reduce((n,s)=>n+s.text.length,0);
  function move(i,d){
    const j=i+d;if(j<0||j>=draft.length)return;
    [draft[i],draft[j]]=[draft[j],draft[i]];markDirty();drawSections();
    $('lyricsSections').children[j]?.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  function duplicate(i){
    if(draft.length>=MAX_SECTIONS){notify('Maximum 80 sections');return;}
    draft.splice(i+1,0,{...draft[i]});markDirty();drawSections(i+1);
  }
  function removeSection(i){
    const section=draft[i];
    if(section.text.trim()&&!confirm('Remove '+section.title+' and its lyrics?'))return;
    draft.splice(i,1);if(!draft.length)draft=[{title:'Verse 1',text:''}];
    markDirty();drawSections();
  }
  function addSection(){
    if(draft.length>=MAX_SECTIONS){notify('Maximum 80 sections');return;}
    const val=$('lyricsSectionType').value;
    const title=val==='Custom'?$('lyricsCustomHeading').value.trim():val;
    if(!title){$('lyricsCustomHeading').focus();notify('Enter a custom section name');return;}
    draft.push({title:heading(title),text:''});
    $('lyricsCustomHeading').value='';markDirty();drawSections(draft.length-1);
    $('lyricsSections').lastElementChild?.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  function pasteLyrics(){
    const text=$('lyricsQuickPaste').value;
    if(!text.trim()){notify('Paste the lyrics first');return;}
    if(totalCharacters()+text.length>MAX_TEXT){notify('Lyrics exceed the 100,000-character limit');return;}
    // Paste into a new section if the current section already has content.
    if(draft.length===1&&!draft[0].text.trim())draft[0].text=text;
    else {
      if(draft.length>=MAX_SECTIONS){notify('Maximum 80 sections');return;}
      draft.push({title:'Pasted Lyrics',text});
    }
    $('lyricsQuickPaste').value='';markDirty();drawSections();
    notify('Lyrics added. Edit or rearrange the sections as you wish.');
  }
  function open(song=null){
    editing=song||null;busy=false;dirty=false;clearMessage();
    draft=normalize(song?.lyricSections);
    if(!draft.length)draft=[{title:'Verse 1',text:''}];
    $('lyricsHeading').textContent=song?'Edit lyrics':'Add lyrics song';
    $('lyricsTitle').value=song?.title||'';
    $('lyricsArtist').value=song?.artist||'';
    $('lyricsBpm').value=Number(song?.bpm)||90;
    $('lyricsLanguage').value=song?.tags?.language||'';
    $('lyricsPace').value=song?.tags?.pace||'';
    $('lyricsQuickPaste').value='';
    $('lyricsDeleteBtn').classList.toggle('hidden',!song);
    drawSections();
    $('lyricsDialog').showModal();
  }
  function close(){
    if(dirty&&!confirm('Discard unsaved changes to this lyrics song?'))return;
    $('lyricsDialog').close();
  }
  async function save(event){
    event.preventDefault();if(busy)return;
    const title=$('lyricsTitle').value.trim();
    if(!title){notify('Enter a song title');$('lyricsTitle').focus();return;}
    const bpm=Math.round(Number($('lyricsBpm').value));
    if(!Number.isFinite(bpm)||bpm<30||bpm>300){notify('Tempo must be between 30 and 300 BPM');return;}
    const merged=includePendingPaste(draft,$('lyricsQuickPaste').value);
    if(merged.error){notify(merged.error);return;}
    const sections=merged.sections;
    if(!sections.some(s=>s.text.trim())){notify('Enter or paste some lyrics before saving');return;}
    const song={
      id:editing?.id||api.uid(),kind:'lyrics',title:title.slice(0,140),
      artist:$('lyricsArtist').value.trim().slice(0,140),bpm,key:'C',timeSignature:'4/4',
      tags:{language:$('lyricsLanguage').value,pace:$('lyricsPace').value},
      lyricSections:sections,chart:toText(sections),composition:null,
      cues:[],updatedAt:Date.now()
    };
    busy=true;$('lyricsSaveBtn').disabled=true;
    $('lyricsSaveBtn').textContent='Saving…';clearMessage();
    try{
      await api.saveSong(song);
      draft=sections;
      $('lyricsQuickPaste').value='';
      dirty=false;
      $('lyricsDialog').close();
      api.toast(editing?'Lyrics updated':'Lyrics added to your Vocal Library');
    }catch(e){notify('Could not save lyrics: '+(e?.message||'Unknown storage error'));}
    finally{busy=false;$('lyricsSaveBtn').disabled=false;$('lyricsSaveBtn').textContent='Save lyrics song';}
  }
  async function removeSong(){
    if(!editing)return;
    if(!confirm('Delete '+editing.title+' from your Vocal Library?'))return;
    try{await api.deleteSong(editing.id);dirty=false;$('lyricsDialog').close();notify('Lyrics song deleted');}
    catch(e){notify('Could not delete: '+e.message);}
  }
  function init(config){
    api=config;
    const sel=$('lyricsSectionType');
    for(const name of TYPES){const o=document.createElement('option');o.value=name;o.textContent=name;sel.add(o);}
    sel.value='Chorus';
    sel.addEventListener('change',()=>$('lyricsCustomHeading').classList.toggle('hidden',sel.value!=='Custom'));
    $('lyricsAddSectionBtn').addEventListener('click',addSection);
    $('lyricsPasteBtn').addEventListener('click',pasteLyrics);
    $('lyricsCloseBtn').addEventListener('click',close);
    $('lyricsCancelBtn').addEventListener('click',close);
    $('lyricsDeleteBtn').addEventListener('click',removeSong);
    $('lyricsForm').addEventListener('submit',save);
    $('lyricsQuickPaste').addEventListener('input',markDirty);
    $('lyricsTitle').addEventListener('input',markDirty);
    $('lyricsArtist').addEventListener('input',markDirty);
    $('lyricsBpm').addEventListener('input',markDirty);
    $('lyricsLanguage').addEventListener('change',markDirty);
    $('lyricsPace').addEventListener('change',markDirty);
    $('lyricsDialog').addEventListener('cancel',event=>{if(dirty){event.preventDefault();close();}});
  }
  window.ChordStageLyrics={init,open,normalize,toText,render,includePendingPaste};
})();