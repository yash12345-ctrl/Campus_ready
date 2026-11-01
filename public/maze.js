'use strict';
const plans=[
 {title:'1 · First steps',concept:'Sequence',seq:'RRR',hint:'Print RIGHT on separate lines.'},
 {title:'2 · Straight corridor',concept:'for loop',seq:'RRRRRR',hint:'Use for(int i=0;i<6;i++) printf("RIGHT\\n");'},
 {title:'3 · Turn the corner',concept:'for + sequence',seq:'RRRDD',hint:'First move right 3 times, then down twice.'},
 {title:'4 · Staircase',concept:'nested repetition',seq:'RRDDRRDD',hint:'Repeat a pair of right moves and down moves twice.'},
 {title:'5 · Condition gate',concept:'if / else',seq:'DDDRRR',hint:'A condition can select the movement direction.'},
 {title:'6 · While corridor',concept:'while loop',seq:'DDDDDD',hint:'Use while with a counter that increases.'},
 {title:'7 · Detour',concept:'branching',seq:'RRDDDRRRUU',hint:'Avoid the blocked cells by following the corridor.'},
 {title:'8 · Reusable function',concept:'functions',seq:'RRRRDDDD',hint:'Write a helper void moveRight(int n) that prints commands.'},
 {title:'9 · Zigzag',concept:'nested loops',seq:'RRDDRRUURRDD',hint:'Break the path into repeated sections.'},
 {title:'10 · Final escape',concept:'combined logic',seq:'DDRRUURRRRDDDD',hint:'Use functions, loops and conditions together.'}
];
const dirs={R:[0,1,'RIGHT'],L:[0,-1,'LEFT'],U:[-1,0,'UP'],D:[1,0,'DOWN']};
let level=0, robot=[1,1], visited=[], running=false, student='',progress={xp:0,completed:[],attempts:0}, path=[],allowed=new Set();
const el=id=>document.getElementById(id);
function build(i){level=i; const plan=plans[i];let r=1,c=1;path=[[r,c]];for(const ch of plan.seq){let [dr,dc]=dirs[ch];r+=dr;c+=dc;path.push([r,c]);}let maxR=Math.max(8,...path.map(p=>p[0]+1)),maxC=Math.max(8,...path.map(p=>p[1]+1));
 // Use a full rectangle of walls; the only traversable cells are the intended corridor.
 allowed=new Set(path.map(p=>p.join(',')));robot=[1,1];visited=[];el('maze').style.gridTemplateColumns=`repeat(${maxC+1},1fr)`;el('maze').style.gridTemplateRows=`repeat(${maxR+1},1fr)`;el('maze').dataset.rows=maxR+1;el('maze').dataset.cols=maxC+1;
 el('levelTitle').textContent=plan.title;el('task').textContent=`Concept: ${plan.concept}. Reach the flag without hitting a wall. Output movement commands from C.`;el('hint').textContent='';el('status').textContent='Ready. Write code and compile to move.';el('console').textContent='Compiler output appears here.';
 el('source').value=i===0?'#include <stdio.h>\nint main(void) {\n    printf("RIGHT\\n");\n    // Add more moves\n    return 0;\n}':i===1?'#include <stdio.h>\nint main(void) {\n    for (int i = 0; i < 6; i++) {\n        printf("RIGHT\\n");\n    }\n    return 0;\n}':'#include <stdio.h>\n\nint main(void) {\n    // Print UP, DOWN, LEFT or RIGHT on separate lines.\n    // Use C loops, conditions and functions.\n    return 0;\n}';
 el('levelButtons').querySelectorAll('button').forEach((b,j)=>b.classList.toggle('chosen',i===j));el('source').dispatchEvent(new Event('input'));window.currentActivity='maze-'+(i+1);draw();}
function draw(){let rows=+el('maze').dataset.rows,cols=+el('maze').dataset.cols;let goal=path[path.length-1].join(',');let html='';for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){let k=r+','+c,cls=allowed.has(k)?'cell':'cell wall';if(k===goal)cls+=' goal';if(robot[0]===r&&robot[1]===c)cls+=' robot';let icon=robot[0]===r&&robot[1]===c?'🤖':k===goal?'🏁':'';html+=`<div class="${cls}">${icon}</div>`;}el('maze').innerHTML=html;}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function animate(output){const commands=output.trim().split(/\s+/).filter(Boolean);if(commands.length>150){el('status').textContent='Too many commands (maximum 150).';return;}if(!commands.length){el('status').textContent='No movement commands printed.';return;}
 robot=[1,1];draw();let target=path[path.length-1];for(let i=0;i<commands.length;i++){let cmd=commands[i].toUpperCase();let entry=Object.values(dirs).find(v=>v[2]===cmd);if(!entry){el('status').textContent=`Invalid command ${i+1}: ${cmd}`;return;}let next=[robot[0]+entry[0],robot[1]+entry[1]];if(!allowed.has(next.join(','))){el('status').textContent=`Wall collision at movement ${i+1} (${cmd}).`;return;}robot=next;draw();el('status').textContent=`Step ${i+1}/${commands.length}: ${cmd}`;await wait(230);}
 if(robot.join(',')===target.join(',')){el('status').textContent='🎉 Goal reached! Level completed.';}else el('status').textContent='Robot stopped before the goal. Revise your loop.';}
async function persist(){progress=await api('/api/progress');el('score').textContent=`⭐ ${progress.xp||0} XP`;el('levelButtons').querySelectorAll('button').forEach((b,j)=>b.classList.toggle('won',(progress.completed||[]).includes('maze-'+(j+1))));}
async function run(){if(running)return;running=true;el('run').disabled=true;el('status').textContent='Compiling C...';try{const data=await api('/api/run',{method:'POST',body:JSON.stringify({source_code:el('source').value,stdin:'',activity_id:'maze-'+(level+1),paste_count:window.pasteCount||0})});el('console').textContent=data.status==='compile_error'?'❌ Compilation error\n\n'+data.compile_output:(data.stdout||'(no output)')+(data.stderr?'\n— stderr —\n'+data.stderr:'');if(data.status!=='ok'||!data.stdout){el('status').textContent=data.status==='compile_error'?'Fix the compilation error first.':data.status==='ok'?'Your program printed nothing.':'Your program crashed or ran too long.';return}await animate(data.stdout);if(data.success)el('status').textContent=`🎉 Goal reached! +${data.awarded} XP`;await persist()}catch(e){el('status').textContent=e.message}finally{running=false;el('run').disabled=false}}
el('run').onclick=run;el('reset').onclick=()=>{robot=[1,1];draw();el('status').textContent='Robot reset.'};el('hintButton').onclick=()=>el('hint').textContent=plans[level].hint;
el('levelButtons').innerHTML=plans.map((p,i)=>`<button data-i="${i}">${i+1}</button>`).join('');el('levelButtons').onclick=e=>{if(e.target.matches('button')&&!running)build(+e.target.dataset.i)};
el('logoutBtn').addEventListener('click',logout);
(async()=>{if(await requireLogin('student')){practiceGuard(()=>true,'/').check();build(0);codeEditor(el('source'),{onRun:run});trackPaste(el('source'));window.currentActivity='maze';startPulse();await persist()}})();
