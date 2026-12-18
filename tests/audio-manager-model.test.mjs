import test from 'node:test';
import assert from 'node:assert/strict';
import {audioManagerReport} from '../src/audio-manager-model.js';

const at=s=>new Date(s).getTime();
const requests=[
 {id:'r1',account:'A',due:'2026-11-02T02:00:00Z'},
 {id:'r2',account:'B'},
];
const statuses=[
 {id:'Open',group:'To-do'},{id:'In progress',group:'In progress'},
 {id:'Complete',group:'Complete'},{id:'Cancelled',group:'Complete'},
];
const tasks=[
 {id:'p',type:'Audio',fileId:'f1',file:'Alpha',request:'r1',status:'Complete',completedAt:'2026-11-01T10:00:00Z',sessions:[
  {id:'roll',operator:'Casey',startedAt:at('2026-11-01T05:00:00Z'),endedAt:at('2026-11-01T10:00:00Z')}]},
 {id:'a1',type:'Prep',stage:'Preprocessing',parentTask:'p',fileId:'f1',file:'Alpha',request:'r1',status:'Complete',completedAt:'2026-11-01T06:50:00Z',completedBy:'Casey',person:'Current assignee',sessions:[
  {id:'cross',operator:'Casey',startedAt:at('2026-11-01T06:00:00Z'),endedAt:at('2026-11-01T08:00:00Z')},
  {id:'cross',operator:'Casey',startedAt:at('2026-11-01T06:00:00Z'),endedAt:at('2026-11-01T08:00:00Z')}]},
 {id:'a2',type:'QC',stage:'Listening QC',parentTask:'p',fileId:'f1',file:'Alpha',request:'r1',status:'Complete',completedBy:'Riley',sessions:[
  {id:'qc',operator:'Riley',startedAt:at('2026-11-01T09:00:00Z'),endedAt:at('2026-11-01T10:00:00Z'),closedWith:'Completed'}]},
 {id:'a3',type:'Audio',stage:'Generation',fileId:'f2',file:'Beta',request:'r1',status:'Complete',completedAt:'2026-11-03T04:00:00Z',completedBy:'Riley'},
 {id:'a4',type:'Audio',stage:'Packaging',fileId:'f2',file:'Beta',request:'r1',status:'Cancelled'},
 {id:'a5',type:'Audio',stage:'Generation',fileId:'f3',file:'Gamma',request:'r2',status:'Complete',completedAt:'2026-11-01T15:00:00Z',completedBy:'Casey'},
 {id:'a6',type:'Audio',stage:'Packaging',fileId:'f3',file:'Gamma',request:'r2',status:'Waiting',person:'Riley'},
 {id:'a7',type:'Audio',stage:'Packaging',fileId:'f4',file:'Delta',request:'r2',status:'Complete',completedBy:'Casey'},
 {id:'a8',type:'Audio',stage:'Generation',fileId:'f5',file:'Epsilon',request:'r2',status:'Complete',completedAt:'2026-11-02T18:00:00Z',completedBy:'Casey'},
 {id:'a9',type:'Audio',stage:'Preprocessing',fileId:'f6',file:'Zeta',request:'r2',status:'In progress',person:'Riley'},
 {id:'other',type:'QC',stage:'Quality checks',fileId:'f7',file:'Other',request:'r1',status:'Complete',completedAt:'2026-11-01T15:00:00Z',completedBy:'Riley',person:'Riley'},
];
const defects=[
 {id:'d1',title:'Audio timing drift',request:'r1',task:'a1',relatedTasks:['a1','a2'],status:'Under review',createdAt:'2026-11-01T18:00:00Z',taskAttributions:[{task:'a1',operator:'Casey'},{task:'a2',operator:'Riley'}]},
 {id:'d1',title:'Duplicate',request:'r1',task:'a2',status:'Closed',createdAt:'2026-11-01T18:00:00Z'},
 {id:'d2',title:'Unrelated QC issue',request:'r1',task:'other',status:'Open',createdAt:'2026-11-01T19:00:00Z'},
 {id:'d3',title:'Audio closure',request:'r2',team:'Audio',status:'Closed',createdAt:'2026-11-02T19:00:00Z'},
];
const report=options=>audioManagerReport({tasks,requests,defects,statuses,teamGroups:[{team:'Audio',members:['Riley','Casey']}],role:'Manager',today:at('2026-12-10T00:00:00Z'),...options});

test('counts an Audio file exactly once after all leaf stages resolve, with known due dates only',()=>{
 const r=report();
 assert.deepEqual(r.output.map(f=>f.fileId).sort(),['f1','f2','f5']);
 assert.equal(r.kpis.completedTasks,5);
 assert.equal(r.kpis.completedFiles,3);
 assert.equal(r.kpis.onTime,1);
 assert.equal(r.kpis.onTimeEligible,2);
 assert.equal(r.kpis.onTimeRate,.5);
 assert.equal(r.warnings.missingDueDate,1);
 assert.equal(r.warnings.missingFileCompletion,1);
 assert.equal(r.output.find(x=>x.fileId==='f1').operator,'Riley');
});
test('rollup parent sessions are excluded, replay duplicates are ignored, and Pacific DST day clips actual elapsed time',()=>{
 const r=report({from:'2026-11-01',through:'2026-11-01'});
 assert.equal(r.kpis.loggedMinutes,120);
 assert.equal(r.trend.find(x=>x.day==='2026-11-01').minutes,120);
 assert.equal(r.kpis.openTasks,2); // independent of the retrospective period
 assert.equal(r.kpis.blockedTasks,1);
 assert.deepEqual(r.sessions.map(s=>[s.operator,s.minutes]),[['Casey',60],['Riley',60]]);
});
test('operator slice uses completion and work attribution, not a current reassignment, and does not ignore open parallel leaves',()=>{
 const r=report({operator:'Casey'});
 assert.equal(r.kpis.completedFiles,1);
 assert.deepEqual(r.output.map(f=>f.fileId),['f5']);
 assert.equal(r.kpis.loggedMinutes,120);
 assert.equal(r.kpis.reports,1);
 assert.equal(report({operator:'Current assignee'}).kpis.loggedMinutes,0);
 assert.equal(report({role:'Operator',profile:'Casey'}).kpis.completedFiles,1);
});
test('report counts use Audio evidence, dedupe, and distinguish simply open vs all reports',()=>{
 const r=report();
 assert.equal(r.kpis.reports,2);
 assert.equal(r.kpis.openReports,1);
 assert.equal(report({from:'2026-11-01',through:'2026-11-01'}).kpis.reports,1);
 assert.equal(report({account:'B'}).kpis.reports,1);
 assert.equal(report({operator:'Nobody'}).kpis.onTimeRate,null);
});
test('same file id in two requests is not collapsed and missing file IDs are not inferred from names',()=>{
 const final='2026-11-01T16:00:00Z';
 const r=report({tasks:[
  {id:'aa',type:'Audio',fileId:'same',file:'Same',request:'r1',status:'Complete',completedAt:final},
  {id:'bb',type:'Audio',fileId:'same',file:'Same',request:'r2',status:'Complete',completedAt:final},
  {id:'cc',type:'Audio',file:'Same',request:'r2',status:'Complete',completedAt:final},
 ]});
 assert.equal(r.kpis.completedFiles,2);
 assert.equal(r.kpis.completedTasks,3);
 assert.equal(r.warnings.missingFileIdentity,1);
});

test('on-time uses explicit file commitments, not internal stage dates',()=>{
 const final='2026-11-01T16:00:00Z';
 const r=report({tasks:[
  {id:'aa',type:'Audio',fileId:'example',file:'Example',request:'r2',status:'Complete',completedAt:final,due:'2026-10-31T16:00:00Z',fileDue:'2026-11-02T16:00:00Z'},
  {id:'bb',type:'Audio',fileId:'example-2',file:'Example',request:'r2',status:'Complete',completedAt:final,due:'2026-11-02T16:00:00Z'},
 ]});
 assert.equal(r.kpis.onTime,1);
 assert.equal(r.kpis.onTimeEligible,1);
 assert.equal(r.warnings.missingDueDate,1);
});
