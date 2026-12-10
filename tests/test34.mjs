// v1.38.1: double-click launchers (Mac + Windows) exist, are valid, and the Mac update launcher finds the shop folder however it is typed or dragged.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const R='..';
const mac=['Setup (Mac).command','Update (Mac).command'], win=['Setup (Windows).bat','Update (Windows).bat'];
for(const f of mac){ ok(f+' exists and is executable',existsSync(`${R}/${f}`)&&(statSync(`${R}/${f}`).mode&0o111)!==0); try{execFileSync('bash',['-n',`${R}/${f}`]);ok(f+' has valid syntax',true)}catch{ok(f+' has valid syntax',false)} }
for(const f of win){ const t=readFileSync(`${R}/${f}`,'utf8'); ok(f+' uses Windows line endings',/\r\n/.test(t)&&!/[^\r]\n/.test(t)); }
ok('Windows setup runs setup.ps1 with -Here',/setup\.ps1" -Here/.test(readFileSync(`${R}/Setup (Windows).bat`,'utf8')));
ok('Windows update strips the trailing backslash before -From',/%NEW:~0,-1%/.test(readFileSync(`${R}/Update (Windows).bat`,'utf8')));
// Mac update launcher: fake shops with a stub update.sh that records its arguments
const base=mkdtempSync(tmpdir()+'/launch-'); const shop=base+'/my shop'; mkdirSync(shop+'/tools',{recursive:true});
writeFileSync(shop+'/tools/update.sh','#!/bin/bash\necho "$@" > "$(dirname "$0")/args.txt"\n'); chmodSync(shop+'/tools/update.sh',0o755);
const run=(input,home)=>{ try{ return execFileSync('bash',[`${R}/Update (Mac).command`],{input,env:{...process.env,HOME:home||base+'/nohome'},encoding:'utf8'}) }catch(e){ return String(e.stdout||'') } };
const got=()=>existsSync(shop+'/tools/args.txt')?readFileSync(shop+'/tools/args.txt','utf8').trim():'';
const clear=()=>{ try{ execFileSync('rm',['-f',shop+'/tools/args.txt']) }catch{} };
run(shop.replace(/ /g,'\\ ')+'\n'); ok('dragged folder with an escaped space is found',/^--from .+/.test(got())); clear();
run("'"+shop+"'\n"); ok('quoted folder is found',/^--from /.test(got())); clear();
run(shop+'  \n'); ok('trailing spaces are ignored',/^--from /.test(got())); clear();
const home=mkdtempSync(tmpdir()+'/home-'); mkdirSync(home+'/receipt/tools',{recursive:true}); writeFileSync(home+'/receipt/tools/update.sh','#!/bin/bash\necho "$@" > "$(dirname "$0")/args.txt"\n');
run('\n',home); ok('Enter alone uses ~/receipt',existsSync(home+'/receipt/tools/args.txt'));
const out=run('/definitely/not/a/shop\n'); ok('a wrong folder is refused with a plain message',/not a shop/.test(out)&&got()==='');
ok('launchers are not copied into a shop folder',(readFileSync(`${R}/tools/setup.sh`,'utf8').match(/--exclude='\*\.command'/g)||[]).length===2&&/'\.command', '\.bat'/.test(readFileSync(`${R}/tools/setup.ps1`,'utf8')));
ok('README has the click-by-click Square app steps',/Make your Square app/.test(readFileSync(`${R}/README.md`,'utf8'))&&/Skip/.test(readFileSync(`${R}/README.md`,'utf8')));
console.log(`\n${pass} passed, ${fail} failed`); if(fail)process.exit(1);
