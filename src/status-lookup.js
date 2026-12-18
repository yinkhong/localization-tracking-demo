export function statusGroup(statuses,id) {
 return statuses.find(item=>item.id===id)?.group;
}
export const finalizingStatusId=statuses=>(statuses.find(status=>status.id==='Finalizing'||status.workflowFinalizing)??statuses.find(
 status=>status.label.toLowerCase()==='finalizing'&&status.group==='In progress',
))?.id;
