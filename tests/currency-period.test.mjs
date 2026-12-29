import assert from "node:assert/strict";
// Regra Pabllo: sem conversão — filtro por moeda original.
const inCurrency=(r,c)=>(r.currency??"BRL").toUpperCase()===c;
const contracts=[{total:997,currency:"BRL"},{total:197,currency:"USD"}];
assert.equal(contracts.filter(c=>inCurrency(c,"USD")).reduce((s,c)=>s+c.total,0),197);
assert.equal([{total:997,currency:"BRL"}].filter(r=>inCurrency(r,"USD")).length,0);
console.log("currency-period ok");
