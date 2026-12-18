import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardRows,runWidget,defaultCard} from '../src/personal-dashboard-model.js';

const request={id:'RQ-1',account:'Account A',title:'Request',due:'2026-11-02T20:00:00Z'};
const stamp=Date.parse;
const localCrossMidnight={operator:'Alex',startedAt:stamp('2026-11-01T06:30:00Z'),endedAt:stamp('2026-11-01T08:30:00Z')};
const repeatedHour={operator:'Morgan',startedAt:stamp('2026-11-01T08:30:00Z'),endedAt:stamp('2026-11-01T09:30:00Z')};
const rows=[
 {id:'parent',request:'RQ-1',type:'Formatting',person:'Alex',status:'In progress',spent:10800,sessions:[]},
 {id:'A',request:'RQ-1',type:'Formatting',person:'Alex',status:'Ready',parentTask:'parent',pages:40,spent:7200,sessions:[localCrossMidnight,localCrossMidnight]},
 {id:'B',request:'RQ-1',type:'QC',person:'Alex',status:'Pending',dependsOn:'A',pages:12,sessions:[repeatedHour]},
];
const options={requests:[request],tasks:rows,teamGroups:[{team:'DTP',members:['Alex','Morgan']},{team:'QC',members:['Alex','Morgan']}],role:'Manager',profile:'Alex',blockedTask:row=>row.id==='B'};
const data=dashboardRows(options),scope={period:'all',account:''},now=stamp('2026-11-01T14:00:00Z');
const run=(card={},period=scope,input=data)=>runWidget(input,{...defaultCard,...card},period,'Alex','Pacific',now);
const worked={metric:'worked',calc:'sum',dateBasis:'worked'};
test('leaf totals skip parent effort and sessions are deduplicated',()=>{
 assert.equal(run().total,2);
 assert.equal(run({metric:'estimated',calc:'sum'}).total,92);
 assert.equal(run({metric:'blocked'}).total,1);
 assert.equal(run({metric:'ready'}).total,1);
 assert.equal(run({metric:'readyEstimated',calc:'sum'}).total,80);
 assert.equal(run(worked).total,180);
 assert.equal(run(worked).count,2);
});
test('date worked splits by Pacific local midnight and preserves the repeated hour',()=>{
 const view=run({...worked,group:'day'});
 assert.deepEqual(view.groups.map(g=>[g.key,g.value]),[['2026-10-31',30],['2026-11-01',150]]);
 const clipped=run(worked,{period:'custom',from:'2026-11-01',to:'2026-11-01'});
 assert.equal(clipped.total,150);
 assert.equal(clipped.rows[0].segmentStart,stamp('2026-11-01T07:00:00Z'));
 assert.equal(run({...worked,group:'day',calc:'average'}).total,90);
});
test('account and date filters intersect, not replace each other',()=>{
 assert.equal(run({...worked,account:'Account A',period:'custom',from:'2026-11-01',to:'2026-11-01'},{period:'custom',from:'2026-10-31',to:'2026-10-31'}).total,0);
 assert.equal(run({...worked,account:'Account A'},{period:'all',account:'Account B'}).total,0);
 assert.equal(run(worked,{period:'custom',from:'2026-11-03',to:'2026-11-01'}).total,0);
});
test('team membership never allocates the same work to two groups',()=>{
 assert.deepEqual(run({...worked,group:'team'}).groups.map(g=>[g.key,g.value]),[['DTP',120],['QC',60]]);
});
test('operator scope uses session author, not current assignment',()=>{
 const alex=dashboardRows({...options,role:'Operator'});
 assert.equal(run(worked,scope,alex).total,120);
 assert.equal(run({...worked,operator:'Morgan'},scope,alex).total,0);
 assert.equal(run({...worked,operator:'@me'},scope,alex).total,120);
});

test('capacity places unassigned standard tasks under their workflow team',()=>{
 const waiting=dashboardRows({...options,tasks:[{id:'F',request:'RQ-1',type:'Formatting',status:'Ready'}]});
 assert.deepEqual(run({metric:'ready',group:'team'},scope,waiting).groups.map(g=>[g.key,g.value]),[['DTP',1]]);
});
