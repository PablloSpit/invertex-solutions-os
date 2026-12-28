import test from "node:test"; import assert from "node:assert/strict";
import { buildReferenceSearches, approvalSummary } from "../src/lib/domain/client-references.ts";
test("buscas incluem Pinterest e 3D",()=>{const r=buildReferenceSearches("celular","escuro");assert.ok(r.some(x=>x.source==="pinterest"));assert.ok(r.some(x=>x.source==="animacao-3d"));});
test("aprovacao pronta",()=>{assert.equal(approvalSummary([{status:"aprovada"},{status:"reprovada"}]).ready,true);});
