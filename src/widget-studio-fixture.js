// Synthetic records for trying chart layouts without changing the workspace.
export function studioExample(now=Date.now()){
 const requests=[],tasks=[],files=[],defects=[];
 const groups=['Account A','Account B','Account C','Example A','Example B','Example C'];
 const people=['Operator A','Operator B','Operator C'];
 const status=(id,group)=>({id,label:id,group});
 const statuses=[status('Ready','To-do'),status('Assigned','To-do'),status('In progress','In progress'),status('Complete','Complete')];
 const teamGroups=[{team:'Audio',members:people}];
 const names=['Audio preprocessing','Audio tracklisting','Audio generation','Audio QC'];
 const anchor=new Date(now);
 for(let i=0;i<42;i++){
  const month=i<24?0:i<35?1:2;
  const days=month?i%25+1:Math.max(1,Math.min(anchor.getUTCDate(),i%10+1));
  const created=Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()-month,days,16);
  const capped=Math.min(now-3600000,created);
  const account=groups[i%groups.length],id='SAMPLE-'+(i+1);
  const n=1+i%5,completed=i%7>1;
  const due=i%7===0?now-86400000:now+86400000*(i%8+1);
  requests.push({id,title:'Audio request '+String(i+1).padStart(2,'0'),account,status:completed?'Complete':i%2?'Assigned':'In progress',
   owner:i%2?'PM A':'PM B',files:n,types:['Audio'],createdAt:capped,due,completedAt:completed?capped+1800000:null});
  for(let j=0;j<n;j++){
   const fileId=id+':F'+j;
   files.push({id:fileId,request:id,name:'Sample file '+(i+1)+' / '+(j+1),createdAt:capped,sourceRevision:'v1'});
   for(let stage=0;stage<2;stage++){
    const t=names[(i+j+stage)%names.length];
    const done=completed||stage===0;
    const end=capped+300000+stage*500000;
    const person=people[(i+stage)%people.length];
    tasks.push({id:fileId+':T'+stage,request:id,fileId,file:'Sample file '+(i+1)+' / '+(j+1),type:t,stage:t,team:'Audio',
     person,completedBy:done?person:null,status:done?'Complete':i%7?'Ready':'Assigned',blocked:!done&&i%7===0,
     due,createdAt:capped,pages:4+i%8,completedAt:done?end:null,spent:done?120+5*j:0,
     sessions:done?[{startedAt:end-(120+5*j)*1000,endedAt:end,operator:person,closedWith:'Completed'}]:[]});
   }
  }
  if(i%8===0)defects.push({id:'REPORT-'+(i+1),request:id,task:id+':F0:T0',title:'Sample review '+(i+1),account,severity:i%2?'Minor':'Major',status:i%16?'Closed':'Open',createdAt:capped});
 }
 return {requests,tasks,files,defects,teamGroups,taskTypes:names.map(id=>({id,label:id})),statuses,requestStatuses:statuses,blockedTask:t=>Boolean(t.blocked)};
}
