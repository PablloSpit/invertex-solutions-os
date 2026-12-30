import test from 'node:test';import assert from 'node:assert';import fs from 'node:fs';
const css=fs.readFileSync('src/app/globals.css','utf8');
test('card audio rolavel sem sobrepor botoes',()=>{
 assert.match(css,/\.modal-audio \.modal-body\{[^}]*overflow-y:auto/);
 assert.match(css,/\.modal-audio \.modal-foot\{[^}]*grid-template-columns:1fr 1fr/);
});
