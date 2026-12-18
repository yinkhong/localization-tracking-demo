const routeNames={
 overview:'Overview','my-work':'My work',requests:'Requests','news-feed':'News feed',
 planning:'Planning',productivity:'Productivity',teams:'Teams',defects:'Defects',reporting:'Reporting',
 admin:'Admin',profile:'Profile',request:'Request',task:'Task',defect:'Defect',
};
const slugs=Object.fromEntries(Object.entries(routeNames).map(([slug,name])=>[name,slug]));
export const requestQueues=[
 ['all','All requests'],['open','Open'],['at-risk','At risk'],['delayed','Delayed'],['unscheduled','Unscheduled'],
];
export const queuesByView={
 Requests:requestQueues,
 Planning:[['all','All dispatch work'],['unassigned','Ready to assign']],
 Defects:[['all','All reports'],['open','Open reports']],
};
const recordViews=new Set(['Request','Task','Defect']);
const safeRecord=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(id);
const cleanQueue=(view,q)=>queuesByView[view]?.some(([key])=>key===q)?q:'all';
export const defaultView=role=>role==='Operator'?'My work':'Overview';
export function allowedView(view,role,canSeeResources){
 if(view==='Admin'||view==='Productivity')return role==='Manager';
 if(view==='Planning')return role!=='Operator'||Boolean(canSeeResources);
 if(['Overview','Teams','Reporting'].includes(view))return role!=='Operator';
 return Object.hasOwn(slugs,view);
}
export function readRoute(hash){
 if(typeof hash!=='string'||!hash.startsWith('#/'))return null;
 const tail=hash.slice(2);
 const i=tail.indexOf('?'),path=i<0?tail:tail.slice(0,i);
 const [slug,rawId,...rest]=path.split('/');
 if(rest.length || !Object.hasOwn(routeNames,slug))return null;
 const view=routeNames[slug];
 let id='';
 try {id=rawId?decodeURIComponent(rawId):'';}catch{return null;}
 if(recordViews.has(view)?!safeRecord(id):!!id)return null;
 const query=new URLSearchParams(i<0?'':tail.slice(i+1));
 return {view,record:id,queue:cleanQueue(view,query.get('queue'))};
}
export function routeHref(view,record='',queue='all'){
 const slug=Object.hasOwn(slugs,view)?slugs[view]:'overview';
 const scope=cleanQueue(view,queue);
 return '#/'+slug+(recordViews.has(view)&&safeRecord(record)?'/'+encodeURIComponent(record):'')+(scope==='all'?'':'?queue='+scope);
}
export function filterRequests(rows,queue,resolveStatus,riskOf){
 if(queue==='all')return rows;
 return rows.filter(r=>{
  if(resolveStatus(r.status)==='Complete')return false;
  if(queue==='open')return true;
  const expected={'at-risk':'At risk',delayed:'Delayed',unscheduled:'Unscheduled'}[queue];
  return expected===(riskOf(r.id)??'Unscheduled');
 });
}
