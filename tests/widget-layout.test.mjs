import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveWidget,insertWidget,sizeWidget,widgetSpan,widgetHeight} from '../src/widget-layout.js';
const base=[{id:'a'},{id:'b',wide:true},{id:'c',full:true}];
const ids=x=>x.map(r=>r.id);
test('move places cards before or after target and preserves unchanged identity',()=>{
 assert.deepEqual(ids(moveWidget(base,'a','c',true)),['b','c','a']);
 assert.deepEqual(ids(moveWidget(base,'c','a',false)),['c','a','b']);
 assert.equal(moveWidget(base,'a','b',false),base);
 assert.equal(moveWidget(base,'a','missing',true),base);
 assert.deepEqual(ids(base),['a','b','c']);
});
test('insert and duplicate are anchored without replacing other cards',()=>{
 assert.deepEqual(ids(insertWidget(base,{id:'d'},'b',true)),['a','b','d','c']);
 assert.deepEqual(ids(insertWidget(base,{id:'d'},null,false)),['d','a','b','c']);
 assert.equal(insertWidget(base,{id:'b'},'a'),base);
});
test('sizes clamp and old saved widths remain compatible',()=>{
 assert.deepEqual(base.map(widgetSpan),[2,3,6]);
 assert.equal(widgetHeight(base[0]),null);
 const next=sizeWidget(base,'a',50,900);
 assert.equal(widgetSpan(next[0]),6);assert.equal(widgetHeight(next[0]),820);
 assert.equal(widgetHeight(sizeWidget(next,'a',1,10)[0]),220);
 assert.equal(widgetSpan(sizeWidget(next,'a',1,null)[0]),2);
 assert.equal(widgetHeight(sizeWidget(next,'a',6,null)[0]),null);
 assert.equal(next[1],base[1]);
});
