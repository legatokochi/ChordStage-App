/* ChordStage Setlists — local-first named playlists for chord and lyric songs. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const MAX_SETLISTS=500, MAX_ENTRIES=300;
  let api=null, setlists=[], selectedId=null, editingId=null, draftIds=[], busy=false, search='', filter='all', listLanguage='', listPace='', pickerLanguage='', pickerPace='', rearranging=false, dragRow=null, dragPointerId=null;
  const LANGUAGES=['English','Hindi','Tamil','Telugu','Kannada','Malayalam','Other'];
  const PACES=['Slow','Medium','Fast'];
  function songTags(song){const t=song?.tags&&typeof song.tags==='object'?song.tags:{};return {language:LANGUAGES.includes(t.language)?t.language:'',pace:PACES.includes(t.pace)?t.pace:''};}
  function fillTagSelect(select,values,placeholder,selected){select.replaceChildren();const all=document.createElement('option');all.value='';all.textContent=placeholder;select.append(all);for(const value of values){const o=document.createElement('option');o.value=value;o.textContent=value;select.append(o);}select.value=selected||'';}
  const safe = (v,max) => String(v ?? '').trim().slice(0,max);

  function normalizeSetlist(input){
    if(!input || typeof input!=='object' || !safe(input.name,120))return null;
    const ids=Array.isArray(input.songIds)?input.songIds:[];
    return {
      id:typeof input.id==='string' && input.id.length<120 && input.id.trim()?input.id:api?.uid?.()||('setlist-'+Date.now()),
      name:safe(input.name,120),
      details:String(input.details||'').slice(0,1500),
      songIds:ids.slice(0,MAX_ENTRIES).filter(x=>typeof x==='string'&&x.length>0&&x.length<120),
      updatedAt:Number.isFinite(Number(input.updatedAt))?Number(input.updatedAt):Date.now()
    };
  }
  function all(){return [...setlists];}
  function songById(id){return api.getSongs().find(s=>s.id===id);}
  function current(){return setlists.find(s=>s.id===selectedId)||null;}
  function button(txt,kind,callback,title=txt){
    const b=document.createElement('button');b.type='button';b.className=kind;b.textContent=txt;b.title=title;b.addEventListener('click',callback);return b;
  }
  function text(tag,cls,value){
    const e=document.createElement(tag);e.className=cls;e.textContent=value;return e;
  }
  function feedback(message){
    const el=$('setlistFormMessage');el.textContent=message;el.classList.remove('hidden');el.scrollIntoView?.({block:'nearest'});
  }
  function clearFeedback(){$('setlistFormMessage').classList.add('hidden');$('setlistFormMessage').textContent='';}

  function renderSidebar(host,q=''){
    host.replaceChildren();
    const query=String(q).trim().toLocaleLowerCase();
    const results=setlists.filter(s=>[s.name,s.details].join(' ').toLocaleLowerCase().includes(query))
      .sort((a,b)=>a.name.localeCompare(b.name));
    for(const s of results){
      const b=button('', 'song-item setlist-sidebar-item'+(s.id===selectedId?' active':''),()=>open(s.id));
      b.append(text('strong','',s.name),text('small','',s.songIds.length+' '+(s.songIds.length===1?'song':'songs')));
      host.append(b);
    }
    if(!results.length)host.append(text('p','setlist-empty-note',query?'No matching setlists':'No setlists yet. Create your first setlist.'));
  }
  function renderWorkspace(){
    const s=current();
    const blank=$('setlistWelcome'),content=$('setlistContent');
    blank.classList.toggle('hidden',!!s);content.classList.toggle('hidden',!s);
    if(!s)return;
    $('setlistTitle').textContent=s.name;
    $('setlistDetails').textContent=s.details||'No details added';
    $('setlistSongCount').textContent=s.songIds.length+' '+(s.songIds.length===1?'song':'songs');
    const languageSelect=$('setlistFilterLanguage'),paceSelect=$('setlistFilterPace');
    fillTagSelect(languageSelect,LANGUAGES,'All languages',listLanguage);
    fillTagSelect(paceSelect,PACES,'All paces',listPace);
    const hasListFilter=!!(listLanguage||listPace);
    if(hasListFilter)rearranging=false;
    const arrangeBtn=$('setlistRearrangeBtn');
    arrangeBtn.disabled=hasListFilter;
    arrangeBtn.title=hasListFilter?'Clear filters to rearrange the full setlist':'Rearrange songs';
    arrangeBtn.textContent=rearranging?'✓ Done rearranging':'↕ Rearrange';
    arrangeBtn.classList.toggle('setlist-rearrange-active',rearranging);
    arrangeBtn.setAttribute('aria-pressed',String(rearranging));
    const host=$('setlistSongs');host.classList.toggle('is-rearranging',rearranging);host.replaceChildren();
    if(!s.songIds.length)host.append(text('p','setlist-empty-note','No songs added. Tap Edit setlist to find songs.'));
    const visible=s.songIds.map((id,i)=>({id,i,song:songById(id)})).filter(({song})=>{const tags=songTags(song);return (!listLanguage||tags.language===listLanguage)&&(!listPace||tags.pace===listPace);});
    if(!visible.length&&s.songIds.length)host.append(text('p','setlist-empty-note','No songs match these filters. Clear filters to see the full setlist.'));
    visible.forEach(({id,i,song})=>{
      const row=document.createElement('div');row.className='setlist-song-row';row.dataset.songId=id;
      if(rearranging)row.style.setProperty('--reorder-index',i);
      const left=document.createElement('div');left.className='setlist-song-main';
      left.append(text('span','setlist-song-number',String(i+1).padStart(2,'0')));
      const info=document.createElement('div');info.className='setlist-song-info';
      info.append(text('strong','',song?.title||'Unavailable song'));
      info.append(text('small','',song?(song.artist||'Unknown artist')+' · '+(song.kind==='lyrics'?'Lyrics':'Chords'):'This song was deleted or is not on this device'));
      left.append(info);row.append(left);
      if(rearranging){
        const handle=button('⠿','setlist-drag-handle',()=>{},'Drag to change playing order');
        handle.setAttribute('aria-label','Drag to move '+(song?.title||'song'));
        row.append(handle);
        row.addEventListener('pointerdown',startDrag);
      }
      const openBtn=button('Open','button button-secondary',()=>{if(song)api.openSong(song.id,s.id);},'Open song in the ChordStage reader');
      if(!song)openBtn.disabled=true;
      row.append(openBtn);host.append(row);
    });
  }
  function startDrag(event){
    if(!rearranging||event.button!==0)return;
    if(event.target.closest('button')&&!event.target.closest('.setlist-drag-handle'))return;
    const row=event.currentTarget.closest('.setlist-song-row');if(!row)return;
    event.preventDefault();dragRow=row;dragPointerId=event.pointerId;
    row.classList.add('is-dragging');
    try{row.setPointerCapture(event.pointerId);}catch{}
    document.addEventListener('pointermove',moveDrag,{passive:false});
    document.addEventListener('pointerup',endDrag,{once:true});
    document.addEventListener('pointercancel',endDrag,{once:true});
  }
  function moveDrag(event){
    if(!dragRow||event.pointerId!==dragPointerId)return;
    event.preventDefault();
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.setlist-song-row');
    if(!target||target===dragRow||target.parentElement!==dragRow.parentElement)return;
    const host=target.parentElement;
    const siblings=[...host.querySelectorAll('.setlist-song-row')];
    const beforeRects=new Map(siblings.filter(row=>row!==dragRow).map(row=>[row,row.getBoundingClientRect()]));
    const rect=target.getBoundingClientRect();
    const before=event.clientY<rect.top+rect.height/2;
    host.insertBefore(dragRow,before?target:target.nextSibling);
    for(const row of siblings){
      if(row===dragRow)continue;
      const old=beforeRects.get(row),next=row.getBoundingClientRect();
      const dy=old.top-next.top;
      if(Math.abs(dy)<1)continue;
      row.style.transition='none';row.style.transform=`translateY(${dy}px)`;
      requestAnimationFrame(()=>{row.style.transition='transform 190ms cubic-bezier(.2,.8,.2,1)';row.style.transform='';});
    }
  }
  async function endDrag(event){
    if(!dragRow||event.pointerId!==dragPointerId)return;
    document.removeEventListener('pointermove',moveDrag);
    dragRow.classList.remove('is-dragging');dragRow=null;dragPointerId=null;
    const s=current();if(!s)return;
    const order=[...$('setlistSongs').querySelectorAll('.setlist-song-row')].map(row=>row.dataset.songId);
    if(order.length!==s.songIds.length||order.every((id,i)=>id===s.songIds[i]))return;
    s.songIds=order;s.updatedAt=Date.now();
    try{await api.write('setlists',s);api.toast('Playing order saved');}
    catch(err){api.toast('Could not save the new order: '+(err?.message||'Storage error'));}
    renderWorkspace();
  }
  function toggleRearrange(){rearranging=!rearranging;renderWorkspace();}
  function renderPicker(){
    const list=$('setlistSongPicker');list.replaceChildren();
    const needle=search.trim().toLocaleLowerCase();
    const songs=api.getSongs().filter(s=>(filter==='all'||(filter==='lyrics')===(s.kind==='lyrics')) &&
      (s.title+' '+(s.artist||'')).toLocaleLowerCase().includes(needle)).filter(s=>{const tags=songTags(s);return (!pickerLanguage||tags.language===pickerLanguage)&&(!pickerPace||tags.pace===pickerPace);})
      .sort((a,b)=>a.title.localeCompare(b.title));
    $('setlistPickerCount').textContent=songs.length+' available';
    if(!songs.length){list.append(text('p','setlist-empty-note','No matching songs. Add songs to the Chords or Lyrics library first.'));return;}
    for(const s of songs){
      const row=document.createElement('div');row.className='setlist-picker-row';
      const info=document.createElement('div');info.className='setlist-song-info';
      info.append(text('strong','',s.title),text('small','',(s.artist||'Unknown artist')+' · '+(s.kind==='lyrics'?'Lyrics':'Chords')));
      row.append(info);
      const b=button('＋ Add','button button-accent',()=>{
        if(draftIds.length>=MAX_ENTRIES){feedback('A setlist can contain up to 300 songs.');return;}
        draftIds.push(s.id);renderSelected();
      },'Add '+s.title+' to this setlist');
      b.setAttribute('aria-label','Add '+s.title+' to setlist');
      row.append(b);list.append(row);
    }
  }
  function renderSelected(){
    const list=$('setlistSelectedSongs');list.replaceChildren();
    $('setlistSelectedCount').textContent=draftIds.length+' selected';
    if(!draftIds.length){list.append(text('p','setlist-empty-note','Your setlist is empty. Find and add songs below.'));return;}
    draftIds.forEach((id,i)=>{
      const song=songById(id);const row=document.createElement('div');row.className='setlist-picker-row';
      const info=document.createElement('div');info.className='setlist-song-info';
      info.append(text('strong','',String(i+1)+'. '+(song?.title||'Unavailable song')));
      info.append(text('small','',song?(song.artist||'Unknown artist')+' · '+(song.kind==='lyrics'?'Lyrics':'Chords'):'Missing from this device'));
      row.append(info);
      const actions=document.createElement('div');actions.className='setlist-reorder';
      const up=button('↑','setlist-small-btn',()=>moveSong(i,-1),'Move song up');up.disabled=i===0;
      const down=button('↓','setlist-small-btn',()=>moveSong(i,1),'Move song down');down.disabled=i===draftIds.length-1;
      const remove=button('×','setlist-small-btn setlist-remove',()=>{draftIds.splice(i,1);renderSelected();},'Remove from setlist');
      actions.append(up,down,remove);row.append(actions);list.append(row);
    });
  }
  function moveSong(i,delta){
    const next=i+delta;
    if(next<0||next>=draftIds.length)return;
    [draftIds[i],draftIds[next]]=[draftIds[next],draftIds[i]];
    renderSelected();
  }
  function openEditor(id=null){
    const s=id?setlists.find(x=>x.id===id):null;
    editingId=s?.id||null;draftIds=s?[...s.songIds]:[];search='';filter='all';pickerLanguage='';pickerPace='';busy=false;
    $('setlistEditorTitle').textContent=s?'Edit setlist':'Create setlist';
    $('setlistName').value=s?.name||'';
    $('setlistDescription').value=s?.details||'';
    $('setlistPickerSearch').value='';
    $('setlistPickerFilter').value='all';
    fillTagSelect($('setlistPickerLanguage'),LANGUAGES,'All languages','');
    fillTagSelect($('setlistPickerPace'),PACES,'All paces','');
    $('setlistSaveBtn').disabled=false;$('setlistSaveBtn').textContent='Save setlist';
    $('setlistDeleteBtn').classList.toggle('hidden',!s);
    clearFeedback();renderSelected();renderPicker();$('setlistDialog').showModal();
  }
  async function save(event){
    event.preventDefault();if(busy)return;
    const name=safe($('setlistName').value,120);
    if(!name){feedback('Enter a setlist name before saving.');$('setlistName').focus();return;}
    if(!editingId&&setlists.length>=MAX_SETLISTS){feedback('Setlist limit reached.');return;}
    const existing=editingId?setlists.find(x=>x.id===editingId):null;
    const obj=normalizeSetlist({id:existing?.id||api.uid(),name,details:$('setlistDescription').value,songIds:draftIds,updatedAt:Date.now()});
    if(!obj)return;
    busy=true;$('setlistSaveBtn').disabled=true;$('setlistSaveBtn').textContent='Saving…';
    try{
      await api.write('setlists',obj);
      const index=setlists.findIndex(s=>s.id===obj.id);
      if(index<0)setlists.push(obj);else setlists[index]=obj;
      selectedId=obj.id;$('setlistDialog').close();
      api.refresh();
      api.toast(existing?'Setlist updated':'Setlist created');
    }catch(err){feedback('Could not save setlist: '+(err?.message||'Storage error'));}
    finally{busy=false;$('setlistSaveBtn').disabled=false;$('setlistSaveBtn').textContent='Save setlist';}
  }
  async function removeSetlist(){
    if(!editingId)return;
    const item=setlists.find(s=>s.id===editingId);
    if(!item||!confirm('Delete setlist “'+item.name+'”? Your songs will remain in their libraries.'))return;
    try{
      await api.write('setlists',editingId,true);
      setlists=setlists.filter(s=>s.id!==editingId);
      selectedId=setlists[0]?.id||null;
      $('setlistDialog').close();api.refresh();api.toast('Setlist deleted. Songs were kept.');
    }catch(e){feedback('Could not delete setlist: '+(e?.message||'Storage error'));}
  }
  async function load(){
    const stored=await api.read('setlists');
    setlists=Array.isArray(stored)?stored.map(normalizeSetlist).filter(Boolean):[];
    selectedId=setlists[0]?.id||null;
  }
  function open(id){
    if(!setlists.some(s=>s.id===id))return;
    selectedId=id;rearranging=false;api.refresh();$('sidebar').classList.remove('open');
  }
  function importData(items){
    if(!Array.isArray(items))return [];
    return items.slice(0,MAX_SETLISTS).map(normalizeSetlist).filter(Boolean);
  }
  async function restore(items){
    const valid=importData(items);
    for(const s of valid){
      await api.write('setlists',s);
      const i=setlists.findIndex(x=>x.id===s.id);
      if(i>=0)setlists[i]=s;else setlists.push(s);
    }
    if(valid.length)selectedId=valid[0].id;
    api.refresh();
    return valid.length;
  }
  function init(config){
    api=config;
    $('setlistAddNewBtn').addEventListener('click',()=>openEditor());
    $('setlistWelcomeCreate').addEventListener('click',()=>openEditor());
    $('setlistEditBtn').addEventListener('click',()=>openEditor(selectedId));
    $('setlistRearrangeBtn').addEventListener('click',toggleRearrange);
    $('setlistAddSongsBtn').addEventListener('click',()=>openEditor(selectedId));
    $('setlistDialogClose').addEventListener('click',()=>$('setlistDialog').close());
    $('setlistCancelBtn').addEventListener('click',()=>$('setlistDialog').close());
    $('setlistSaveBtn').textContent='Save setlist';
    $('setlistForm').addEventListener('submit',save);
    $('setlistDeleteBtn').addEventListener('click',removeSetlist);
    $('setlistPickerSearch').addEventListener('input',e=>{search=e.target.value;renderPicker();});
    $('setlistPickerFilter').addEventListener('change',e=>{filter=e.target.value;renderPicker();});
    $('setlistFilterLanguage').addEventListener('change',e=>{listLanguage=e.target.value;renderWorkspace();});
    $('setlistFilterPace').addEventListener('change',e=>{listPace=e.target.value;renderWorkspace();});
    $('setlistPickerLanguage').addEventListener('change',e=>{pickerLanguage=e.target.value;renderPicker();});
    $('setlistPickerPace').addEventListener('change',e=>{pickerPace=e.target.value;renderPicker();});
  }
  window.ChordStageSetlists={init,load,renderSidebar,renderWorkspace,open,openEditor,all,restore,importData,normalizeSetlist};
})();