import test from 'node:test';import assert from 'node:assert';import fs from 'node:fs';
const css=fs.readFileSync('src/app/visual.css','utf8');
const padrao=css.slice(css.indexOf('PADRÃO DE CARDS/JANELAS'));
test('todos modais centrados, rolagem dentro, botoes visiveis',()=>{
 assert.ok(padrao.length>0);
 assert.match(padrao,/\.modal-overlay\{place-items:center/);
 assert.match(padrao,/\.modal,\.modal-audio\{[^}]*max-height:calc\(100svh - 24px\)/);
 assert.match(padrao,/\.modal-body\{[^}]*overflow-y:auto[^}]*touch-action:pan-y/);
 assert.match(padrao,/\.modal-head,\.modal-foot,\.modal-error\{flex:none\}/);
 assert.match(padrao,/@media \(max-width:640px\)[\s\S]*\.modal-foot \.btn\{flex:1 1 120px;min-height:52px\}/);
 assert.doesNotMatch(padrao,/place-items:end/);
});
