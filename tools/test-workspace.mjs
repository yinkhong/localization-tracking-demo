import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedView,filterRequests,readRoute,routeHref,defaultView} from '../src/workspace-route.js';

test('queue links support clean deep links and reject malformed route names/IDs',()=>{
 assert.deepEqual(readRoute(routeHref('Requests','','at-risk')),{view:'Requests',record:'',queue:'at-risk'});
 assert.deepEqual(readRoute(routeHref('Request','RQ-1042')),{view:'Request',record:'RQ-1042',queue:'all'});
 for(const bad of ['#/constructor','#/requests/deep','#/request/','#/request/%2Fetc','#/request/%E0%A4','#/request/a/b','#workspace-main'])
  assert.equal(readRoute(bad),null);
 assert.equal(readRoute('#/planning?queue=open').queue,'all');
});
test('URLs do not bypass demo role display rules',()=>{
 assert.equal(defaultView('Operator'),'My work');
 assert.equal(allowedView('Admin','PM'),false);
 assert.equal(allowedView('Productivity','Team lead'),false);
 assert.equal(allowedView('Admin','Manager'),true);
 assert.equal(allowedView('Requests','Operator'),true);
 assert.equal(allowedView('Planning','Operator',false),false);
 assert.equal(allowedView('Planning','Operator',true),true);
});
test('request queues count exact open, delayed, at-risk and unscheduled records independently',()=>{
 const rows=[{id:'A',status:'ready'},{id:'B',status:'ready'},{id:'C',status:'done'},{id:'D',status:'ready'}];
 const status=s=>s==='done'?'Complete':'To-do';
 const risk=id=>({A:'At risk',B:'Delayed',C:'At risk'})[id];
 for(const [key,names] of [['all','ABCD'],['open','ABD'],['at-risk','A'],['delayed','B'],['unscheduled','D']])
  assert.equal(filterRequests(rows,key,status,risk).map(r=>r.id).join(''),names);
});
