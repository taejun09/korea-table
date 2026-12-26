import {spawn} from 'node:child_process';
const p=spawn(process.execPath,['scripts/cf.mjs','tail','meal-push','--format','json','--config','push/wrangler.jsonc'],{stdio:['ignore','pipe','pipe']});
let buffer='';
p.stdout.on('data',chunk=>{
  buffer+=chunk;
  let start=buffer.indexOf('{');
  while(start>=0){let depth=0,quote=false,escape=false,end=-1;
    for(let i=start;i<buffer.length;i++){const c=buffer[i];if(quote){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quote=false;}else if(c==='"')quote=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){end=i+1;break;}}
    if(end<0)break;
    try { const event=JSON.parse(buffer.slice(start,end));console.log(JSON.stringify({outcome:event.outcome,cpuTime:event.cpuTime,logs:event.logs?.map(l=>l.message),exceptions:event.exceptions?.map(e=>({name:e.name,message:e.message}))})); } catch {}
    buffer=buffer.slice(end);start=buffer.indexOf('{');
  }
});
p.stderr.on('data',chunk=>process.stderr.write(chunk));
setTimeout(()=>p.kill('SIGINT'),55000);
p.on('exit',code=>process.exit(code||0));
