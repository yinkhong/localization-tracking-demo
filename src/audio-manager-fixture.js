// Fictional examples only. Nothing here is written into the tracker.
export function sampleAudioDashboard(now=Date.now()){
 const day=86400000,hour=3600000;
 const requests=[{id:'EX-A',account:'Example Alpha'},{id:'EX-B',account:'Example Beta'}];
 const statuses=[
  {id:'Ready',group:'To-do'},{id:'Assigned',group:'To-do'},{id:'In progress',group:'In progress'},{id:'Complete',group:'Complete'}
 ];
 const teamGroups=[{team:'Audio',members:['Operator A','Operator B','Operator C']}];
 const tasks=[];
 const defects=[];
 const names=['Setup guide','Getting started','Plan highlights','Frequently asked questions','Member services guide','Audio notice','Coverage reference','Welcome overview','Resource directory','Annual update','Benefits guide','Support overview'];
 const stages=['Audio preprocessing','Audio tracklisting','Audio generation','Audio QC'];
 for(let i=0;i<names.length;i++){
  const request=i%2?'EX-B':'EX-A',fileId='EX-F'+(i+1);
  const owner=['Operator A','Operator B','Operator C'][i%3];const finish=now-(i%6)*day-hour;
  const stageCount=i<8?4:i===8?3:i===9?2:1;
  const stageId=j=>fileId+':'+j;
  const committed=finish+(i===2?-30:90)*60000;
  for(let j=0;j<stages.length;j++){
   const complete=j<stageCount, target=finish-(3-j)*hour;
   const active=!complete&&j===stageCount&&i%2===0;
   const blocked=!complete&&j>stageCount;
   const duration=14+(j+1)*6+i%4;
   tasks.push({id:stageId(j),request,fileId,file:names[i],team:'Audio',person:j===3&&i%2?'Operator C':owner,type:stages[j],
    status:complete?'Complete':active?'In progress':blocked?'Assigned':'Ready',exampleBlocked:blocked,
    due:committed,fileDue:committed,completedAt:complete?target:null,completedBy:complete?(j===3&&i%2?'Operator C':owner):null,
    sessions:complete?[{startedAt:target-duration*60000,endedAt:target,operator:j===3&&i%2?'Operator C':owner,closedWith:'Completed'}]:[]
   });
  }
  if([1,4,9].includes(i))defects.push({id:'EX-D'+i,request,task:stageId(3),relatedTasks:[stageId(3),stageId(2)],
   title:['Timing mismatch','Missing section note','Track order review'][[1,4,9].indexOf(i)],createdAt:finish+300000,
   status:i===1?'Closed':i===4?'Under review':'Open'});
 }
 return {requests,tasks,statuses,teamGroups,defects};
}
