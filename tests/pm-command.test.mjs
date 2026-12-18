import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPMRows,makeQueueLab,planPMBulk} from '../src/pm-command-model.js';
const now=Date.parse('2026-12-18T19:00:00Z');
const statuses=[['Ready','To-do'],['Assigned','To-do'],['In progress','In progress'],['Complete','Complete'],['Cancelled','Complete']].map(([id,group])=>({id,label:id,group}));
const base={profile:'Alex',profiles:{Alex:{role:'Manager',qualifiedAccounts:[]},Jordan:{role:'Team lead',qualifiedAccounts:['Account A','Account C']},Taylor:{role:'Operator',qualifiedAccounts:['Account A']},Morgan:{role:'PM',qualifiedAccounts:['Account B']}},statuses,requestStatuses:[...statuses,{id:'Finalizing',label:'Finalizing',group:'In progress'}],teamGroups:[{id:'test',team:'DTP',members:['Jordan','Taylor']}],activeTimers:{}};
const lab=makeQueueLab(base,now,'Pacific',v=>v+':00-08:00');
const estimates=Object.fromEntries(lab.requests.map(r=>[r.id,r.labForecast]));
const make=(changes={})=>buildPMRows({...lab,files:lab.workflowFiles,zone:'Pacific',now,estimates,...changes});
test('practice queue contains 1,000 requests and exactly 20 action exceptions',()=>{
 const rows=make();
 assert.equal(rows.length,1000);
 assert.equal(rows.filter(r=>r.flags.action).length,20);
 assert.equal(rows.filter(r=>r.flags.atRisk).length,8);
 assert.equal(rows.filter(r=>r.flags.unknown).length,6);
 assert.equal(rows.filter(r=>r.flags.ready).length,5);
 assert(rows.filter(r=>r.flags.unknown).every(r=>r.forecast==null&&!r.flags.atRisk));
});
test('blocker surfaced by file, actionable Formatting first, unrelated file unaffected',()=>{
 const r=make()[0];
 assert.match(r.reason,/QC blocked on 1 of 2 files/);
 assert.equal(r.issueFiles,1);
 assert.equal(r.exceptions[0].id,'LT-0001');
 assert.deepEqual(r.files[1].exceptions,[]);
 assert(r.searchText.includes('quick reference 0001'));
 const updated=lab.tasks.map(t=>t.id==='LT-0001'?{...t,status:'Complete'}:t);
 assert.equal(make({tasks:updated})[0].exceptions.length,0);
});
test('bulk plan keeps input unique and skips work in progress, blockers, finalizing and unqualified work',()=>{
 const ids=['LT-0001','LT-0001-QC','LT-0002','LT-0003','LT-0004','LT-0004','LT-0021'];
 const p=planPMBulk({ids,assignee:'Jordan',state:lab});
 assert.deepEqual(p.eligible.map(x=>x.id),['LT-0004']);
 assert.equal(p.ids.length,6);
 assert(p.skipped.some(x=>/started/.test(x.reason)));
 assert(p.skipped.some(x=>/prerequisite/.test(x.reason)));
 assert(p.skipped.some(x=>/qualified/.test(x.reason)));
 assert(p.skipped.some(x=>/finalizing/.test(x.reason)));
 const state={...lab,tasks:lab.tasks.map(t=>t.id==='LT-0004'?{...t,status:'Complete'}:t)};
 const changed=planPMBulk({ids,assignee:'Jordan',state});
 assert.notEqual(changed.fingerprint,p.fingerprint);
 assert.equal(changed.eligible.length,0);
});
test('active timer, archive, missing task, unauthorized role, and already assigned skips',()=>{
 const ids=['LT-0004','LT-0007','LT-0010','bogus','LT-0028'];
 const state={...lab,workflowFiles:lab.workflowFiles.map(f=>f.id==='lab-file-0007'?{...f,archivedAt:now}:f),activeTimers:{Taylor:{id:'LT-0010'}}};
 const p=planPMBulk({ids,assignee:'Jordan',state});
 assert.equal(p.eligible.length,1);
 assert.match(p.skipped.find(x=>x.id==='bogus').reason,/no longer/);
 assert.match(p.skipped.find(x=>x.id==='LT-0007').reason,/no longer/);
 assert.match(p.skipped.find(x=>x.id==='LT-0010').reason,/started/);
 assert.match(p.skipped.find(x=>x.id==='LT-0028').reason,/Already assigned/);
 assert.deepEqual(planPMBulk({ids,assignee:'Alex',state:{...state,profile:'Taylor'}}).eligible,[]);
});

test('Finalizing label alone does not make an unfinished request ready to deliver',()=>{
 const requests=lab.requests.map(r=>r.id==='LAB-0001'?{...r,status:'Finalizing'}:r);
 assert.equal(make({requests})[0].flags.ready,false);
});
