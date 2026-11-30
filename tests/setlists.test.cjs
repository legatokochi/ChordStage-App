'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../setlists.js'),'utf8'),sandbox);
const api=sandbox.window.ChordStageSetlists;
const setlist=api.normalizeSetlist({id:'show-1',name:' Friday Concert ',details:'Corporate gig',songIds:['chord-1','lyric-1','chord-2']});
assert.equal(setlist.id,'show-1');
assert.equal(setlist.name,'Friday Concert');
assert.equal(setlist.details,'Corporate gig');
assert.deepEqual(Array.from(setlist.songIds),['chord-1','lyric-1','chord-2']);
assert.equal(api.normalizeSetlist({id:'x',name:'   '}),null);
assert.equal(api.normalizeSetlist({id:'x',name:'',songIds:[]}),null);
const oversized=api.normalizeSetlist({id:'oversized',name:'Test',songIds:Array.from({length:400},(_,i)=>'song-'+i)});
assert.equal(oversized.songIds.length,300);
const names=api.importData([
  {id:'a',name:'Set A',songIds:['chord-1']},
  {id:'b',name:'Set B',songIds:['lyric-1']},
  {id:'c',name:'',songIds:[]}
]);
assert.deepEqual(Array.from(names,x=>x.name),['Set A','Set B']);
const invalid=api.normalizeSetlist({id:'missing',name:'Missing songs',songIds:[null,42,'',{},'existing-song']});
assert.deepEqual(Array.from(invalid.songIds),['existing-song']);
console.log('PASS Setlists normalization, ordered mixed-song references, missing-song compatibility, data limits and backup input.');
