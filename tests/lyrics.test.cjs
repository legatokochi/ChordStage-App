'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../lyrics.js'),'utf8'),sandbox);
const api=sandbox.window.ChordStageLyrics;
const arrangement=[
  {title:'Verse 1',text:'First line\nSecond line'},
  {title:'Chorus',text:'Sing the refrain'},
  {title:'Verse 2',text:'A new verse'},
  {title:'Chorus',text:'Sing the refrain'}
];
const normalized=api.normalize(arrangement);
assert.deepEqual(Array.from(normalized,x=>x.title),['Verse 1','Chorus','Verse 2','Chorus']);
assert.equal(normalized[0].text,'First line\nSecond line');
assert.equal(api.toText(arrangement),'Verse 1:\nFirst line\nSecond line\n\nChorus:\nSing the refrain\n\nVerse 2:\nA new verse\n\nChorus:\nSing the refrain');
const bad=api.normalize([{title:'<script>\nChorus',text:'Copy & paste'},null,{},42]);
assert.equal(bad[0].title,'script Chorus');
assert.equal(bad[0].text,'Copy & paste');
assert.ok(api.normalize(Array.from({length:100},(_,i)=>({title:String(i),text:'x'}))).length<=80);
const fakeDom={
 createElement(tag){return {tagName:tag,children:[],textContent:'',className:'',append(...x){this.children.push(...x)},replaceChildren(){this.children=[]}}}
};
const host=fakeDom.createElement('div');
const sandbox2={window:{},document:fakeDom};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../lyrics.js'),'utf8'),sandbox2);
assert.equal(sandbox2.window.ChordStageLyrics.render(host,arrangement),true);
assert.equal(host.children.length,4);
assert.equal(host.children[0].children[1].textContent,'First line\nSecond line');
console.log('PASS: vocalist lyrics sections, original line breaks, ordering, safety and stage rendering.');
