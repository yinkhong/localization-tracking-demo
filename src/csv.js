function csvCell(value){
 const raw=Array.isArray(value)?value.join(', '):String(value??'');
 const text=typeof value!=='number'&&(/^[\s\uFEFF]*[=+\-@]/.test(raw)||/^[\t\r\n]/.test(raw))?"'"+raw:raw;
 return '"'+text.replaceAll('"','""')+'"';
}

export function csvText(headers,rows){
 return [headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}

export function downloadCsv(name,headers,rows){
 const url=URL.createObjectURL(new Blob(['\uFEFF',csvText(headers,rows)],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');
 link.href=url;
 link.download=name+'.csv';
 document.body.append(link);
 link.click();
 link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
