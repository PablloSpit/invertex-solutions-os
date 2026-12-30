"use client";
import { useState } from "react";
import {
  WHATSAPP_COMMANDERS, WHATSAPP_MEDIA_KIND_LABELS,
  normalizeWhatsappAiCommand,
  type WhatsappAiCommandConfig, type WhatsappCommanderId,
  type WhatsappMediaKind, type WhatsappMediaRule,
} from "@/lib/domain/whatsapp-ai-command";
import { WHATSAPP_STAGE_LABELS } from "@/lib/domain/whatsapp-auto";
import { Button, Field, TextInput, Textarea } from "@/components/ui";

/**
 * Qual IA comanda o WhatsApp Auto e quando mandar imagem, áudio ou
 * vídeo — configuração do dono, salva no banco (por sócio, recarregar
 * mantém; nada só no aparelho). Nasce manual, regras desligadas e
 * vazias. Escolher IA não conecta nada: agentes e AI Hub/provedores
 * são os já existentes. Mídia da IA nunca sai em rajada nem sem
 * aprovação; preço/desconto/promessa sempre exige aprovação.
 */

const KINDS: WhatsappMediaKind[] = ["imagem", "audio", "video"];

export function WhatsappAiCommandSection({ value, ready, onSave }: {
  value: WhatsappAiCommandConfig; ready: boolean;
  onSave: (config: WhatsappAiCommandConfig)
    => Promise<{ error?: string }>;
}) {
  const [form, setForm] = useState<WhatsappAiCommandConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const config = form ?? value;
  const commander = WHATSAPP_COMMANDERS
    .find((c) => c.id === config.commander);

  function patchRule(kind: WhatsappMediaKind,
    patch: Partial<WhatsappMediaRule>) {
    setSaved(false);
    setForm({
      ...config,
      mediaRules: {
        ...config.mediaRules,
        [kind]: { ...config.mediaRules[kind], ...patch },
      },
    });
  }

  async function save() {
    setBusy(true); setError(null); setSaved(false);
    const result = await onSave(normalizeWhatsappAiCommand(config));
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setForm(null); setSaved(true);
  }

  return (
    <div className="wa-ai-command">
      <h3>IA comandante e regras de mídia</h3>
      <p className="note">
        Configuração só sua, salva no banco: recarregar a página
        mantém, e o outro sócio tem a dele (arsenal de imagens,
        vídeos e áudios também é separado por sócio). Nasce manual,
        com regras desligadas e vazias — nada vem pronto e nenhuma
        automação é religada por esta tela.
      </p>
      {!ready && (
        <p className="alert alert-error" role="alert">
          Configuração da IA aguarda a atualização 085 do banco.
          Aplique a migration e recarregue a página.
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {saved && <p className="note">Configuração salva no banco.</p>}
      <div className="form-grid">
        <Field label="Qual IA comanda o seu WhatsApp Auto"
          hint={commander?.note}>
          <select value={config.commander} disabled={!ready}
            onChange={(e) => {
              setSaved(false);
              setForm({ ...config,
                commander: e.target.value as WhatsappCommanderId });
            }}>
            {WHATSAPP_COMMANDERS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p className="note">
        Mesmo com IA comandante e regra ligada, mídia sugerida pela
        IA cai em aprovação sua antes de enviar. Preço, desconto ou
        promessa nunca sai sem a sua aprovação.
      </p>
      {KINDS.map((kind) => {
        const rule = config.mediaRules[kind];
        const label = WHATSAPP_MEDIA_KIND_LABELS[kind];
        return (
          <fieldset key={kind} className="wa-media-rule"
            disabled={!ready}>
            <legend>{label}: quando mandar</legend>
            <div className="form-grid">
              <Field label={`Regra de ${label.toLowerCase()}`}>
                <select value={rule.enabled ? "sim" : "nao"}
                  onChange={(e) => patchRule(kind,
                    { enabled: e.target.value === "sim" })}>
                  <option value="nao">Desligada (padrão seguro)</option>
                  <option value="sim">Ligada</option>
                </select>
              </Field>
              <Field label="Etapa da conversa">
                <select value={rule.stage}
                  onChange={(e) => patchRule(kind, {
                    stage: e.target.value as WhatsappMediaRule["stage"],
                  })}>
                  <option value="qualquer">Qualquer etapa</option>
                  {Object.entries(WHATSAPP_STAGE_LABELS)
                    .map(([stage, stageLabel]) => (
                      <option key={stage} value={stage}>
                        {stageLabel}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Gatilho (contexto que libera)"
                hint="Ex.: cliente pediu exemplo, pediu preço, demonstrou interesse.">
                <TextInput value={rule.trigger} maxLength={500}
                  placeholder="Preencha manualmente…"
                  onChange={(e) => patchRule(kind,
                    { trigger: e.target.value })} />
              </Field>
              <Field label="Categoria do banco"
                hint="De onde escolher a mídia. Vazio = qualquer.">
                <TextInput value={rule.category} maxLength={80}
                  placeholder="Ex.: Sites"
                  onChange={(e) => patchRule(kind,
                    { category: e.target.value })} />
              </Field>
              <Field label="Aprovação antes de enviar">
                <select value={rule.approvalRequired ? "sim" : "nao"}
                  onChange={(e) => patchRule(kind,
                    { approvalRequired: e.target.value === "sim" })}>
                  <option value="sim">Obrigatória (padrão)</option>
                  <option value="nao">
                    Dispensada (preço/promessa continua exigindo)
                  </option>
                </select>
              </Field>
              <Field label="Mídias por momento (máx.)"
                hint="Uma mídia certa por momento; nunca rajada.">
                <TextInput type="number" min={1} max={3}
                  value={rule.maxPerMoment}
                  onChange={(e) => patchRule(kind,
                    { maxPerMoment: Number(e.target.value) })} />
              </Field>
              <Field label="Cooldown entre mídias (minutos)">
                <TextInput type="number" min={0} max={10080}
                  value={rule.cooldownMinutes}
                  onChange={(e) => patchRule(kind,
                    { cooldownMinutes: Number(e.target.value) })} />
              </Field>
              <Field label="Esperar resposta do cliente">
                <select value={rule.waitForReply ? "sim" : "nao"}
                  onChange={(e) => patchRule(kind,
                    { waitForReply: e.target.value === "sim" })}>
                  <option value="sim">Sim, esperar responder</option>
                  <option value="nao">Não esperar</option>
                </select>
              </Field>
              <Field label="Repetir a mesma mídia na conversa">
                <select value={rule.noRepeat ? "nao" : "sim"}
                  onChange={(e) => patchRule(kind,
                    { noRepeat: e.target.value === "nao" })}>
                  <option value="nao">Nunca repetir</option>
                  <option value="sim">Pode repetir</option>
                </select>
              </Field>
            </div>
            <Field label={`Instrução: quando mandar ${label.toLowerCase()}`}
              hint="Texto seu, do seu jeito. Nasce vazio; nenhum roteiro pronto é importado.">
              <Textarea rows={3} value={rule.instruction}
                maxLength={2000}
                placeholder="Preencha manualmente…"
                onChange={(e) => patchRule(kind,
                  { instruction: e.target.value })} />
            </Field>
          </fieldset>
        );
      })}
      <Button loading={busy} disabled={!ready}
        onClick={() => void save()}>
        Salvar IA comandante e regras de mídia
      </Button>
    </div>
  );
}
