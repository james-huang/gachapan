import assert from 'node:assert/strict';
import {test} from 'node:test';
import {privacyKey,localPrivacyKey,shouldCover} from '../js/privacy.js';
import {resultMarkup} from '../js/result.js';
import {namesValid} from '../js/utils.js';
import {pakumogu,poiyone,henken} from '../games/party.js';
import jelly from '../games/jelly.js';
import split from '../games/split.js';
import bahamut from '../games/bahamut.js';
import {games} from '../js/catalog.js';

test('one human playing bots needs no privacy curtain, while mixed human tables still protect hands',()=>{
 for(const game of games){
  const names=['Ada','Bo','Cam'].slice(0,Math.max(2,game.players[0]));
  const state=game.setup(names);
  const bots=names.map((_,i)=>i).slice(1);
  for(let viewer=0;viewer<names.length;viewer++)
   assert.equal(localPrivacyKey(game,state,viewer,bots),null,game.id);
 }
 const state=bahamut.setup(['Ada','Bo','Cam']);
 assert.notEqual(localPrivacyKey(bahamut,state,0,[2]),null);
 assert.notEqual(localPrivacyKey(bahamut,state,1,[2]),null);
 assert.equal(localPrivacyKey(bahamut,state,0,[]),privacyKey(bahamut,state,0));
});

test('Bahamut reports zero life and filtered hand counts and only offers affordable reactions',()=>{
 const s=bahamut.setup(['A','B']);
 s.turn=0;
 s.players[1].life=0;
 s.players[1].books=1;
 s.players[1].hand=s.players[1].hand.slice(0,1);
 const view=bahamut.view(s,0);
 assert.equal(view.players[1].hand.length,0);
 assert.equal(bahamut.table(view,0)[1].title,'B · 0 life · 1 book · 1 card');
 s.phase='react';
 s.resolving='knife';
 s.players[1].books=0;
 assert.equal(bahamut.status(s,1),'B: let Flying Knife resolve.');
 assert.deepEqual(bahamut.actions(s,1),[]);
 s.players[1].life=4;
 assert.deepEqual(bahamut.actions(s,1),[]);
 s.phase='counter';
 s.players[0].books=1;
 assert.equal(bahamut.status(s,0),'A: accept cancellation.');
 assert.deepEqual(bahamut.actions(s,0).map(a=>a.id),['accept']);
});

test('Bahamut hand cards connect to legal moves without duplicating choices from other piles',()=>{
 const s=bahamut.setup(['A','B']);
 s.turn=0;
 s.players[0].hand=['bahamut','baby','knife','summon','glasses'];
 const clickable=()=>{
  const actions=bahamut.actions(s,0);
  const hand=bahamut.table(bahamut.view(s,0),0).find(t=>t.kind==='hand');
  return hand.cards.filter(c=>actions.some(a=>a.id===c.actionId)).map(c=>c.actionId);
 };
 assert.deepEqual(clickable(),['play:baby','play:knife','play:summon','play:glasses']);
 s.plays=0;
 assert.deepEqual(clickable(),[]);
 s.phase='trim';
 assert.equal(clickable().length,5);
 assert.ok(clickable().every(id=>id.startsWith('trim:')));
 s.phase='choice';s.choice={kind:'summon'};s.resolving='summon';
 assert.deepEqual(clickable(),['choose:bahamut','choose:baby']);
 s.choice={kind:'discard',remaining:2};
 assert.equal(clickable().length,5);
 s.choice={kind:'glasses'};
 assert.deepEqual(clickable(),[]);
 s.phase='react';s.resolving='knife';
 assert.deepEqual(clickable(),[]);
 const opponent=bahamut.table(bahamut.view(s,1),1).find(t=>t.kind==='hand');
 assert.equal(opponent.cards.length,s.players[1].hand.length);
 assert.ok(!opponent.cards.some(c=>c.actionId));
});

test('public boards remain visible while private ballots and new food prompts are protected',()=>{
 const s=pakumogu.setup(['A','B','C']);
 s.turn=0;
 assert.notEqual(privacyKey(pakumogu,s,0),null);
 const guess=pakumogu.reduce(s,{id:'ready'},0);
 assert.equal(privacyKey(pakumogu,guess,1),null);
 assert.equal(shouldCover(pakumogu,s,0,guess,1),false);
 const next=pakumogu.reduce(guess,{id:'guess:'+s.prompt},1);
 assert.equal(next.turn,1);
 assert.equal(shouldCover(pakumogu,guess,1,next,1),true);
 assert.equal(privacyKey(jelly,jelly.setup(['A','B']),0),null);
 assert.equal(privacyKey(split,split.setup(['A','B']),0),null);
 assert.notEqual(privacyKey(henken,henken.setup(['A','B','C']),0),null);
});

test('Pakumogu ends with no stale private prompt or extra mime instruction',()=>{
 let s=pakumogu.setup(['A','B','C']);
 for(let n=0;n<18;n++){
  s=pakumogu.reduce(s,{id:'ready'},s.turn);
  s=pakumogu.reduce(s,{id:'guess:'+s.prompt},(s.turn+1)%3);
 }
 assert.ok(s.winner);
 assert.equal(s.phase,'ended');
 assert.equal(s.prompt,null);
 for(let i=0;i<3;i++)assert.ok(!pakumogu.table(pakumogu.view(s,i),i).some(t=>t.title==='Your secret prompt'));
});

test('cooperative losses have neutral feedback and local or host rematch controls',()=>{
 let s=poiyone.setup(['A','B']);
 s.parent=0;
 for(const a of ['assign:0','assign:1'])s=poiyone.reduce(s,{id:a},0);
 for(const a of ['guess:1','guess:0'])s=poiyone.reduce(s,{id:a},1);
 const local=resultMarkup(poiyone,s);
 assert.match(local,/data-result="neutral"/);
 assert.match(local,/data-rematch/);
 assert.doesNotMatch(local,/victory-sparks/);
 assert.match(resultMarkup(poiyone,s,{network:true,isHost:true}),/data-rematch/);
 assert.doesNotMatch(resultMarkup(poiyone,s,{network:true,isHost:false}),/data-rematch/);
});

test('duplicate, long and case-equivalent names produce distinct stable seat labels',()=>{
 const labels=namesValid(['Alex','alex','Alex · 2','Alex','🧙'.repeat(40)],2,8);
 assert.equal(new Set(labels.map(n=>n.normalize('NFKC').toLowerCase())).size,labels.length);
 assert.deepEqual(namesValid(labels,2,8),labels);
 assert.ok(labels.every(n=>Array.from(n).length<=24));
 assert.throws(()=>namesValid(['   ','B'],2,2),/name for every player/);
});

test('unfinished words survive shared updates without crossing player or match boundaries',async()=>{
 const {preservedDraft}=await import('../js/interaction.js');
 const before={game:'mitsukaruta',viewer:'1',match:'round-a',action:'word',value:'CHARACTERISTICALLY',start:6,end:6};
 const same={game:'mitsukaruta',viewer:'1',match:'round-a',action:'word'};
 assert.deepEqual(preservedDraft(before,same),{value:'CHARACTERISTICALLY',start:6,end:6});
 for(const changed of [{viewer:'0'},{match:'round-b'},{game:'bahamut'},{action:'other'}])
  assert.equal(preservedDraft(before,{...same,...changed}),null);
});

test('card previews only confirm a move still legal for the same table, seat and revision',async()=>{
 const {previewAction}=await import('../js/interaction.js');
 const current={game:'bahamut',viewer:0,match:'duel-a',revision:7};
 const preview={...current,action:'play:knife'};
 const action={id:'play:knife',label:'Flying Knife'};
 assert.equal(previewAction(preview,current,[action]),action);
 assert.equal(previewAction(preview,current,[]),null);
 for(const changed of [{game:'jelly'},{viewer:1},{match:'duel-b'},{revision:8}])
  assert.equal(previewAction(preview,{...current,...changed},[action]),null);
 assert.equal(previewAction(null,current,[action]),null);
});
