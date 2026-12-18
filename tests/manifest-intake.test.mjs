import test from 'node:test';
import assert from 'node:assert/strict';
import {parseManifest,planManifest,applyManifest,exportExceptions,sampleManifest,MANIFEST_TEMPLATE} from '../src/manifest-intake-model.js';
const state=()=>({profile:'Alex',profiles:{Alex:{role:'Manager'},Taylor:{role:'Operator'}},accounts:[{id:'Account A'}],requests:[{id:'R1',title:'Sample',status:'Ready',files:0}],requestStatuses:[{id:'Ready',group:'To-do'},{id:'Finalizing',label:'Finalizing',group:'In progress'},{id:'Complete',group:'Complete'}],taskTypes:[{id:'Preflight'}],workflowFiles:[],tasks:[],activity:[]});
const preview=(csv,s,batchLabel='AM',batchId='')=>planManifest({requestId:'R1',batchLabel,batchId,csv},s);
const apply=(p,s)=>applyManifest(p,s,123456789);
const csv=rows=>'file_key,filename,revision,source_status,pages\r\n'+rows.join('\r\n');
test('CSV keeps padded keys, quoted names, BOM, and accepts reordered header',()=>{
 assert.equal(parseManifest(MANIFEST_TEMPLATE)[0].key,'000001');
 let r=parseManifest('\uFEFFrevision,filename,file_key,source_status\r\nv1,"paper, ""revised"".pdf",00001,available\r\n')[0];
 assert.equal(r.key,'00001');assert.equal(r.filename,'paper, "revised".pdf');
 assert.throws(()=>parseManifest('file_key,filename,revision,source_status\n1,"unclosed'),/Unclosed/);
 assert.throws(()=>parseManifest('file_key,name,revision,source_status\n1,test,v1,available'),/headers/);
});
test('two 2,000-row batches with overlapping filenames are separate; exact replay creates no duplicates',()=>{
 let s=state();let r=apply(preview(sampleManifest('am'),s),s);assert(r.ok);s=r.state;
 r=apply(preview(sampleManifest('pm'),s,'PM'),s);assert(r.ok);s=r.state;
 assert.equal(s.workflowFiles.length,3999);assert.equal(s.tasks.length,3999);
 assert.equal(s.intakeBatches.reduce((a,b)=>a+b.counts.expected,0),4000);
 assert.equal(s.intakeBatches.reduce((a,b)=>a+b.counts.awaiting,0),1);
 assert.equal(s.workflowFiles.filter(f=>f.name==='cover.pdf').length,2);
 assert.equal(s.requests[0].files,4000);
 for(const label of ['AM','PM']){
  const all=sampleManifest(label.toLowerCase()).replace(/^\uFEFF/,'').trimEnd().split('\r\n');
  const replay=preview([all.shift(),...all.reverse()].join('\n'),s,label);
  assert.equal(replay.counts.unchanged,2000);
  assert.equal(apply(replay,s).state,s);
 }
});
test('late source releases exactly one Preflight task and leaves earlier QC and time untouched',()=>{
 let s=state();s=apply(preview(sampleManifest('pm'),s,'PM'),s).state;
 const prior={...s.tasks[0],type:'QC',person:'Jordan',status:'Complete',spent:900,sessions:[{startedAt:0,endedAt:900000}]};
 s={...s,tasks:[prior,...s.tasks.slice(1)]};const batch=s.intakeBatches[0];
 const revise=preview(sampleManifest('conflict'),s,'PM',batch.id);assert.equal(revise.counts.conflict,1);assert(!revise.confirmable);
 const late=preview(sampleManifest('late'),s,'PM',batch.id);assert.equal(late.counts.released,1);assert.equal(late.summary.awaiting,0);
 const next=apply(late,s).state;
 assert.strictEqual(next.tasks[0],prior);assert.equal(next.tasks.length,2000);assert.equal(next.requests[0].files,2000);
 assert.equal(preview(sampleManifest('late'),next,'PM',batch.id).counts.unchanged,1);
});
test('preview cannot commit stale changes and mixed rejected rows can retry separately',()=>{
 let s=state();const a=preview(csv(['1,a.pdf,v1,available,2']),s);const b=preview(csv(['1,a.pdf,v2,available,2']),s);
 s=apply(a,s).state;assert.match(apply(b,s).error,/changed after preview/);
 const mixed=preview(csv(['2,b.pdf,v1,available,4','3,c.pdf,v1,hold,1','4,d.pdf,v1,bad,','5,e.pdf,v1,available,','5,f.pdf,v1,available,']),s);
 assert.equal(mixed.counts.added,1);assert.equal(mixed.counts.held,1);assert.equal(mixed.counts.rejected,3);
 const exported=exportExceptions(mixed.rows);assert.equal(parseManifest(exported).length,4);
 s=apply(mixed,s).state;
 const corrected=preview(csv(['4,d.pdf,v1,available,']),s);
 assert.equal(corrected.counts.added,1);assert.equal(corrected.summary.expected,4);
 const next=apply(corrected,s).state;
 assert.equal(next.tasks.length,3);assert.equal(next.intakeBatches[0].counts.held,1);
 assert.equal(preview(csv(['3,c.pdf,v1,available,1']),next).counts.conflict,1);
});
test('roles, closed request, cross-batch scope, unsafe file cells and exceptional object keys are handled',()=>{
 let s=state();assert.match(preview(MANIFEST_TEMPLATE,{...s,profile:'Taylor'}).error,/PM or manager/);
 assert.match(preview(MANIFEST_TEMPLATE,{...s,requests:[{...s.requests[0],status:'Complete'}]}).error,/active request/);
 let r=preview(csv(['1,../bad.pdf,v1,available,','2,=1+1,v1,available,','constructor,good.pdf,v1,available,']),s);
 assert.equal(r.counts.rejected,2);assert.equal(r.counts.added,1);
 s=apply(r,s).state;
 assert.equal(preview(csv(['constructor,good.pdf,v1,available,']),s).counts.unchanged,1);
 assert.match(planManifest({requestId:'',requestTitle:'New',batchId:s.intakeBatches[0].id,csv:MANIFEST_TEMPLATE},s).error,/does not belong/);
});
