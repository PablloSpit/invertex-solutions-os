import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { activeNavHref, NAV_ITEMS } from "../src/lib/navigation.ts";
import { TOUR_TEXT_BY_HREF } from "../src/lib/domain/guided-tour.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Hoje e Leads e CRM são itens distintos do menu", () => {
  const hoje = NAV_ITEMS.find((item) => item.label === "Hoje");
  const leads = NAV_ITEMS.find((item) => item.label === "Leads e CRM");
  assert.equal(hoje?.href, "/hoje");
  assert.equal(leads?.href, "/leads");
  assert.notEqual(hoje?.icon, leads?.icon);
  assert.equal(activeNavHref("/hoje", NAV_ITEMS), "/hoje");
  assert.equal(activeNavHref("/leads", NAV_ITEMS), "/leads");
  assert.ok(TOUR_TEXT_BY_HREF["/hoje"]);
  assert.equal(TOUR_TEXT_BY_HREF["/leads?aba=hoje"], undefined);
});

test("Hoje tem tela própria de resumo do dia, sem ficha do CRM", () => {
  assert.ok(existsSync(new URL("../src/app/(app)/hoje/page.tsx", import.meta.url)));
  const today = read("src/components/modules/TodayModule.tsx");
  assert.match(today, /<h1>Hoje<\/h1>/);
  assert.match(today, /Meta de hoje/);
  assert.match(today, /Follow-ups/);
  assert.match(today, /agendaToday\(leads\)/);
  // Agir no lead é no CRM: daqui só abre lá, sem duplicar a ficha.
  assert.match(today, /Abrir no CRM/);
  assert.doesNotMatch(today, /LeadProfileCard/);
});

test("Leads e CRM não tem mais aba Hoje nem meta duplicada", () => {
  const leads = read("src/components/modules/LeadsModule.tsx");
  assert.doesNotMatch(leads, /\["agenda", "Hoje"/);
  assert.doesNotMatch(leads, /tab === "agenda"/);
  assert.doesNotMatch(leads, /aria-label="Meta diária de contatos por fonte"/);
  assert.match(leads, /<h1>Leads e CRM<\/h1>/);
  // Link antigo /leads?aba=hoje cai na tela nova.
  const page = read("src/app/(app)/leads/page.tsx");
  assert.match(page, /params\.aba === "hoje"\) redirect\("\/hoje"\)/);
});
