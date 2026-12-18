import assert from 'node:assert/strict';
import test from 'node:test';
import {DATASETS,FILTER_OPS,evaluateWidget,formatField,makeWidget,widgetRows} from '../src/widget-studio-model.js';

const time=s=>Date.parse(s);
const opts={zone:'Pacific',now:time('2026-12-19T00:00:00Z')};
const requests=[
 {id:'R1',title:'First work',account:'A',phase:'In progress',overdue:true,createdAt:time('2026-12-04T18:00Z'),createdMonth:'2026-12',due:'2026-12-06',fileCount:10},
 {id:'R2',title:'Second work',account:'A',phase:'Complete',overdue:false,createdAt:time('2026-12-05T18:00Z'),createdMonth:'2026-12',due:'2026-12-08',fileCount:5},
 {id:'R3',title:'Third work',account:'B',phase:'To-do',overdue:false,createdAt:time('2026-12-01T07:30Z'),createdMonth:'2026-11',due:'2026-12-25',fileCount:2},
 {id:'R4',title:'Fourth work',account:'B',phase:'Complete',overdue:false,createdAt:time('2026-10-01T16:00Z'),createdMonth:'2026-10',due:null,fileCount:0},
 {id:'R5',title:'Fifth work',account:'B',phase:'To-do',overdue:false,createdAt:null,createdMonth:'',due:null,fileCount:null},
];
const widget=(prefs,rows=requests)=>evaluateWidget(makeWidget('requests',prefs),rows,opts);
const names=r=>r.groups.map(g=>g.name);
const ids=r=>r.rows.map(row=>row.id);

test('source schemas have typed, honest properties; defaults are independent',()=>{
 assert.deepEqual(Object.keys(DATASETS),['requests','files','tasks','sessions','defects','audioOutput']);
 assert.equal(DATASETS.requests.fields.fileCount.type,'number');
 assert.equal(DATASETS.tasks.fields.blocked.type,'boolean');
 assert.equal(DATASETS.defects.fields.createdAt.type,'date');
 assert.equal(DATASETS.sessions.fields.operator.type,'select');
 assert.equal(DATASETS.audioOutput.fields.onTime.type,'boolean');
 assert.ok(FILTER_OPS.date.some(o=>o.id==='this-month'));
 const w=makeWidget('not-supported');w.columns.push('bad');
 assert.ok(!makeWidget('requests').columns.includes('bad'));
 assert.equal(formatField(null,'number'), '—');
 assert.equal(formatField(false,{type:'boolean'}),'No');
});
test('relative dates are local, filters support AND/OR and dashboard data remains pre-scoped',()=>{
 const recent={field:'createdAt',op:'this-month'},open={field:'phase',op:'is-not',value:'Complete'};
 assert.deepEqual(ids(widget({filters:[recent,open],logic:'all'})),['R1']);
 assert.deepEqual(new Set(ids(widget({filters:[recent,open],logic:'any'}))),new Set(['R1','R2','R3','R5']));
 assert.deepEqual(ids(widget({filters:[{field:'overdue',op:'is',value:'true'}]})),['R1']);
 assert.deepEqual(ids(widget({filters:[recent]},requests.filter(r=>r.account==='B'))),[]);
 assert.ok(!ids(widget({filters:[recent]})).includes('R3')); // 12/1 UTC is still November locally.
});
test('category, series, cumulative, and independent calculated totals do not double count',()=>{
 const byAccount=widget({group:'account',series:'phase',aggregation:'sum',measure:'fileCount',sort:'label-asc'});
 assert.deepEqual(names(byAccount),['A','B']);
 assert.equal(byAccount.total,17);
 assert.equal(byAccount.groups[0].series.find(s=>s.name==='In progress').value,10);
 assert.equal(byAccount.groups[0].series.find(s=>s.name==='Complete').value,5);
 assert.deepEqual(new Set(byAccount.groups[1].rows.map(r=>r.id)),new Set(['R3','R4','R5']));
 const running=widget({group:'createdMonth',series:'account',aggregation:'sum',measure:'fileCount',display:'line',cumulative:true,sort:'label-asc'});
 assert.equal(running.groups.find(g=>g.name==='2026-12').value,17);
 assert.equal(running.total,17);
 const mean=widget({group:'account',aggregation:'average',measure:'fileCount',sort:'label-asc'});
 assert.equal(mean.total,4.25);
 assert.equal(mean.groups[0].value,7.5);
 assert.equal(mean.missing,1);
});
test('numeric zero is not missing; omit zero only removes measured zero; table sort can ignore chart axes',()=>{
 const r=widget({group:'createdMonth',aggregation:'sum',measure:'fileCount',omitZero:true,sort:'label-asc'});
 assert.ok(!names(r).includes('2026-10'));
 assert.equal(r.groups.find(g=>g.name==='Unspecified').value,null);
 assert.equal(widget({aggregation:'sum',measure:'fileCount'},[requests[4]]).total,null);
 assert.equal(widget({aggregation:'sum',measure:'fileCount'},[requests[3]]).total,0);
 const table=widget({display:'table',tableSort:'due',tableDirection:'desc',group:'phase',sort:'label-asc'});
 assert.deepEqual(ids(table).slice(0,3),['R3','R2','R1']);
 assert.ok(ids(table).slice(3).every(id=>['R4','R5'].includes(id)));
 assert.deepEqual(ids(widget({display:'table',tableSort:''})),requests.map(r=>r.id));
});
test('source rows preserve identity, restrict operator visibility, and separate current assignee from session performer',()=>{
 const fixture={
  requests:[{id:'R1',title:'Example',account:'A',files:12,status:'Complete',due:'2026-12-18T00:00Z'},
   {id:'R2',title:'Private other work',account:'B',status:'In progress'}],
  files:[{id:'F1',request:'R1',name:'Audio 1',sourceRevision:'Pilot'},{id:'F2',request:'R2',name:'Output 2'}],
  statuses:[{id:'Complete',label:'Done',group:'Complete'},{id:'Ready',label:'Ready',group:'To-do'}],
  requestStatuses:[{id:'Complete',label:'Delivered',group:'Complete'}],
  taskTypes:[{id:'mix',label:'Audio production',team:'Audio'}],
  tasks:[
   {id:'T0',request:'R1',fileId:'F1',person:'Other',type:'mix',status:'Complete',workflowGroup:true},
   {id:'T1',request:'R1',fileId:'F1',file:'Audio 1',parentTask:'T0',person:'Other',type:'mix',status:'Complete',pages:11,
    completedAt:time('2026-12-16T12:00Z'),completedBy:'Own',sessions:[
     {id:'s',operator:'Own',startedAt:'2026-12-16T11:00Z',endedAt:'2026-12-16T12:00Z'},
     {id:'s',operator:'Own',startedAt:'2026-12-16T11:00Z',endedAt:'2026-12-16T12:00Z'},
    ]},
   {id:'T2',request:'R2',fileId:'F2',person:'Other',type:'Formatting',status:'Ready'},
  ],
  defects:[{id:'D1',request:'R1',title:'Report 1',createdBy:'Own'},{id:'D2',request:'R2',title:'Report 2',createdBy:'Other'}],
 };
 const manager=widgetRows({...fixture,...opts,role:'Manager',profile:'Own'});
 assert.equal(manager.requests[0].status,'Delivered');
 assert.equal(manager.requests[0].overdue,false);
 assert.equal(manager.requests[0].fileCount,12);
 assert.equal(manager.files[0].pageCount,11);
 assert.equal(manager.tasks.length,2);
 assert.equal(manager.sessions.length,1);
 assert.equal(manager.sessions[0].operator,'Own');
 assert.equal(manager.sessions[0].minutes,60);
 assert.equal(manager.audioOutput[0].stageCount,1);
 const restricted=widgetRows({...fixture,...opts,role:'Operator',profile:'Own'});
 assert.equal(restricted.requests.length,1);
 assert.equal(restricted.requests[0].fileCount,1);
 assert.equal(restricted.files.length,1);
 assert.equal(restricted.tasks.length,0);
 assert.equal(restricted.sessions.length,1);
 assert.deepEqual(restricted.defects.map(d=>d.id),['D1']);
 assert.equal(restricted.audioOutput[0]?.stageCount,null);
});
test('date-only deadlines remain local for relative filters and overdue state',()=>{
 const result=widgetRows({...opts,requests:[{id:'D',title:'Date-only',account:'A',due:'2026-12-18',createdAt:'2026-12-01'}]});
 assert.equal(result.requests[0].overdue,false);
 assert.equal(result.requests[0].createdMonth,'2026-12');
 assert.equal(formatField(result.requests[0].due,'date',opts.zone),'2026-12-18');
});

test('show-zero setting includes known categories outside a filter without making missing values zero',()=>{
 const rule={field:'createdAt',op:'this-month'};
 const show=widget({group:'account',display:'vertical',filters:[rule],omitZero:false,sort:'label-asc',aggregation:'sum',measure:'fileCount'});
 assert.deepEqual(show.groups.map(g=>[g.name,g.value]),[['A',15],['B',0]]);
 const hide=widget({group:'account',display:'vertical',filters:[rule],omitZero:true,sort:'label-asc',aggregation:'sum',measure:'fileCount'});
 assert.deepEqual(hide.groups.map(g=>[g.name,g.value]),[['A',15]]);
});
