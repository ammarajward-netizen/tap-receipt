// v1.39.2: a small PowerShell "mistake finder" (no PowerShell needed). The Windows scripts once failed to start because of
// "( command; command )", which Windows PowerShell 5.1 does not allow. This checks the two scripts for that and for PowerShell-7-only syntax.
import { readFileSync, existsSync } from 'node:fs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const R=existsSync('./tools')?'.':'..';
export function scanPs(src){
  const problems=[]; const stack=[]; let line=1, i=0; const n=src.length;
  const top=()=>stack[stack.length-1];
  while(i<n){
    const c=src[i], p=src[i-1]||'\n';
    if(c==='\n'){line++;i++;continue}
    if(c==='#'&&/[\s;({]/.test(p)){while(i<n&&src[i]!=='\n')i++;continue}                       // comment
    if(c==='@'&&(src[i+1]==="'"||src[i+1]==='"')&&/^[ \t]*\r?\n/.test(src.slice(i+2))){          // here-string
      const q=src[i+1]; const end=src.indexOf('\n'+q+'@',i+2); const stop=end<0?n:end+3;
      for(let k=i;k<stop;k++) if(src[k]==='\n')line++; i=stop; continue }
    if(c==="'"){i++;while(i<n){if(src[i]==="'"){if(src[i+1]==="'"){i+=2;continue}break}if(src[i]==='\n')line++;i++}i++;continue}
    if(c==='"'){i++;while(i<n){if(src[i]==='`'){i+=2;continue}if(src[i]==='"'){if(src[i+1]==='"'){i+=2;continue}break}if(src[i]==='\n')line++;i++}i++;continue}
    if(c==='`'){i+=2;continue}
    if(c==='('){ const before=src.slice(Math.max(0,i-8),i); const sub=p==='$'||p==='@'; const kw=/\b(for)\s*$/.test(before); stack.push({k:sub?'sub':kw?'for':'paren',line}) }
    else if(c==='{') stack.push({k:'brace',line});
    else if(c==='[') stack.push({k:'bracket',line});
    else if(c===')'||c==='}'||c===']'){ stack.pop() }
    else if(c===';'){ const t=top(); if(t&&t.k==='paren') problems.push(`line ${line}: ";" inside plain ( ) opened on line ${t.line} (use $( ) or split it up)`) }
    else if((c==='&'&&src[i+1]==='&')||(c==='|'&&src[i+1]==='|')){ problems.push(`line ${line}: "${c}${c}" only works in PowerShell 7`); i++ }
    else if(c==='?'&&(src[i+1]==='?'||src[i+1]==='.')&&!/\w/.test(p)){ problems.push(`line ${line}: "?${src[i+1]}" only works in PowerShell 7`) }
    i++;
  }
  if(stack.length) problems.push(`brackets are not balanced (${stack.length} left open, first from line ${stack[0].line})`);
  const code=src.replace(/#[^\n]*/g,'');
  for(const bad of [/-AsPlainText/,/-AsHashtable/,/\$IsWindows/,/-AdditionalChildPath/]) if(bad.test(code)) problems.push(`${bad} only works in PowerShell 7`);
  return problems;
}
for (const f of ['tools/setup.ps1','tools/update.ps1']) { const p=scanPs(readFileSync(`${R}/${f}`,'utf8')); ok(f+' has nothing Windows PowerShell 5.1 would refuse'+(p.length?' -> '+p.join(' | '):''),p.length===0); }
// the finder really finds the old mistake and the PowerShell-7-only things
ok('finder catches "( command; $x )"',scanPs('function F($a) { return ((gh repo view "x" *> $null; $LASTEXITCODE) -eq 0) }\n').length===1);
ok('finder allows $( ) and for ( ; ; ) and strings with ;',scanPs('$a = $(gh x; 1)\nfor ($i=0; $i -lt 3; $i++) { }\n$s = "a;b"\nWrite-Host (1 + 2) # (a; b)\n').length===0);
ok('finder catches && and ??',scanPs('a && b\n$x = $y ?? 1\n').length===2);
// the fixed function exists
const s=readFileSync(`${R}/tools/setup.ps1`,'utf8'); ok('NameTaken uses a helper, not an inline ( ; )',/function GhRepoExists/.test(s)&&/function NameTaken\(\$nm\) \{\n/.test(s));
ok('TLS 1.2 is switched on for older Windows PowerShell',/Tls12/.test(s)&&/Tls12/.test(readFileSync(`${R}/tools/update.ps1`,'utf8')));
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
