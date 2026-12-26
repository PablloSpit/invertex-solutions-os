/**
 * Scripts de venda por idioma (expansão internacional, 26/12/2026):
 * abertura curta com link do preview, dúvidas, objeções, follow-up e
 * fechamento. Cada script tem a versão em português para o botão Traduzir.
 * Escassez honesta: agenda/vaga de produção, nunca dado inventado.
 * Assinatura só nome de quem chama; envio manual.
 */
import type { MessageLanguage } from "./countries.ts";
import { DEFAULT_PRICING, pricingScriptLines } from "./pricing.ts";

const PRECO = pricingScriptLines(DEFAULT_PRICING);

export type ScriptStage = "abertura" | "duvidas" | "objecoes" | "followup" | "fechamento";
export const SCRIPT_STAGE_LABELS: Record<ScriptStage, string> = {
  abertura: "Abertura (com link do preview)",
  duvidas: "Dúvidas",
  objecoes: "Quebra de objeções",
  followup: "Follow-up",
  fechamento: "Fechamento",
};

export interface SalesScript {
  id: string; stage: ScriptStage; title: string;
  /** Texto no idioma, com {empresa} {cidade} {link} {assinatura}. */
  text: string;
  /** Mesma mensagem em português (botão Traduzir). */
  portuguese: string;
}

const S = (stage: ScriptStage, title: string, text: string, portuguese: string): SalesScript =>
  ({ id: `${stage}-${title}`, stage, title, text, portuguese });

export const SALES_SCRIPTS: Record<MessageLanguage, SalesScript[]> = {
  pt: [
    S("abertura", "Preview pronto",
      "Olá, {empresa}! Montei uma prévia do site de vocês{cidade}: {link}\n\nDeixo no ar para poucos comércios por semana para cuidar de cada um. Dá uma olhada e me fala o que achou?\n\n{assinatura}",
      "Olá, {empresa}! Montei uma prévia do site de vocês{cidade}: {link}\n\nDeixo no ar para poucos comércios por semana para cuidar de cada um. Dá uma olhada e me fala o que achou?\n\n{assinatura}"),
    S("duvidas", "Como funciona",
      "Funciona assim: eu deixo o site no ar com o domínio de vocês, botão de WhatsApp e link inteligente que qualifica quem clica. Vocês só aprovam o visual antes de publicar.",
      "Funciona assim: eu deixo o site no ar com o domínio de vocês, botão de WhatsApp e link inteligente que qualifica quem clica. Vocês só aprovam o visual antes de publicar."),
    S("objecoes", "Já tenho Instagram",
      "O Instagram ajuda, mas quem procura no Google não acha vocês. O site pega esse cliente que já está querendo comprar e manda direto para o WhatsApp de vocês.",
      "O Instagram ajuda, mas quem procura no Google não acha vocês. O site pega esse cliente que já está querendo comprar e manda direto para o WhatsApp de vocês."),
    S("objecoes", "Está caro / vou pensar",
      "Entendo. Por isso a prévia já está pronta: vocês só pagam se gostarem. Minha agenda de produção desta semana está quase cheia, então consigo segurar a vaga de vocês até amanhã.",
      "Entendo. Por isso a prévia já está pronta: vocês só pagam se gostarem. Minha agenda de produção desta semana está quase cheia, então consigo segurar a vaga de vocês até amanhã."),
    S("followup", "2 dias sem retorno",
      "Oi, {empresa}! Conseguiu ver a prévia? {link} Se quiser, ajusto cor e textos do jeito de vocês antes de publicar.",
      "Oi, {empresa}! Conseguiu ver a prévia? {link} Se quiser, ajusto cor e textos do jeito de vocês antes de publicar."),
    S("duvidas", "Preço — Otimização Google",
      `${PRECO.otimizacao} Você acompanha as avaliações e o perfil sempre atualizado, sem precisar mexer.`,
      `${PRECO.otimizacao} Você acompanha as avaliações e o perfil sempre atualizado, sem precisar mexer.`),
    S("duvidas", "Preço — Fideliza e placa NFC",
      `${PRECO.fideliza} O cliente encosta o celular na plaquinha e o cartão de fidelidade cai direto na carteira do Google. ${PRECO.placaNfc}`,
      `${PRECO.fideliza} O cliente encosta o celular na plaquinha e o cartão de fidelidade cai direto na carteira do Google. ${PRECO.placaNfc}`),
    S("objecoes", "Mensalidade pesa",
      `A mensalidade se paga com um cliente a mais no mês: ${PRECO.otimizacao} Se não fizer sentido, cancela sem multa.`,
      `A mensalidade se paga com um cliente a mais no mês: ${PRECO.otimizacao} Se não fizer sentido, cancela sem multa.`),
    S("fechamento", "Fechar hoje",
      "Fechando hoje, eu publico com o domínio de vocês e já deixo o link inteligente funcionando. Posso gerar o contrato para você aprovar?",
      "Fechando hoje, eu publico com o domínio de vocês e já deixo o link inteligente funcionando. Posso gerar o contrato para você aprovar?"),
  ],
  en: [
    S("abertura", "Preview ready",
      "Hi {empresa}! I built a preview of your website{cidade}: {link}\n\nI only take a few businesses per week so each one gets proper care. Take a look and tell me what you think?\n\n{assinatura}",
      "Olá, {empresa}! Montei uma prévia do site de vocês{cidade}: {link}\n\nPego poucos comércios por semana para cuidar de cada um. Dá uma olhada e me fala o que achou?\n\n{assinatura}"),
    S("duvidas", "How it works",
      "Here's how it works: I put the website live on your own domain, with a WhatsApp button and a smart link that qualifies everyone who clicks. You approve the look before anything goes live.",
      "Funciona assim: deixo o site no ar no domínio de vocês, com botão de WhatsApp e link inteligente que qualifica quem clica. Vocês aprovam o visual antes de publicar."),
    S("objecoes", "I already have Instagram",
      "Instagram helps, but people searching on Google can't find you. The website catches customers who are already ready to buy and sends them straight to your WhatsApp.",
      "O Instagram ajuda, mas quem procura no Google não acha vocês. O site pega o cliente que já quer comprar e manda direto para o WhatsApp."),
    S("objecoes", "Too expensive / need to think",
      "I understand. That's why the preview is already done: you only pay if you love it. My production slots this week are almost full, so I can hold yours until tomorrow.",
      "Entendo. Por isso a prévia já está pronta: só pagam se gostarem. Minhas vagas de produção desta semana estão quase cheias, consigo segurar a de vocês até amanhã."),
    S("followup", "2 days, no reply",
      "Hi {empresa}! Did you get a chance to see the preview? {link} I can adjust colors and text to match your brand before publishing.",
      "Oi, {empresa}! Conseguiu ver a prévia? {link} Ajusto cor e textos do jeito de vocês antes de publicar."),
    S("fechamento", "Close today",
      "If we close today, I'll publish it on your domain with the smart link working. Can I send the agreement for your approval?",
      "Fechando hoje, publico no domínio de vocês com o link inteligente funcionando. Posso mandar o contrato para aprovar?"),
  ],
  es: [
    S("abertura", "Vista previa lista",
      "¡Hola, {empresa}! Preparé una vista previa de su sitio web{cidade}: {link}\n\nTomo pocos negocios por semana para cuidar cada uno. ¿Le echan un vistazo y me dicen qué les pareció?\n\n{assinatura}",
      "Olá, {empresa}! Montei uma prévia do site de vocês{cidade}: {link}\n\nPego poucos comércios por semana. Dá uma olhada e me fala o que achou?\n\n{assinatura}"),
    S("duvidas", "Cómo funciona",
      "Funciona así: dejo el sitio en línea con su dominio, botón de WhatsApp y enlace inteligente que califica a quien hace clic. Ustedes aprueban el diseño antes de publicar.",
      "Funciona assim: site no ar no domínio de vocês, botão de WhatsApp e link inteligente que qualifica quem clica. Vocês aprovam antes de publicar."),
    S("objecoes", "Ya tengo Instagram",
      "Instagram ayuda, pero quien busca en Google no los encuentra. El sitio capta al cliente que ya quiere comprar y lo manda directo a su WhatsApp.",
      "O Instagram ajuda, mas quem procura no Google não acha vocês. O site pega quem já quer comprar e manda para o WhatsApp."),
    S("objecoes", "Está caro / lo pienso",
      "Entiendo. Por eso la vista previa ya está lista: solo pagan si les gusta. Mis cupos de producción de esta semana están casi llenos; puedo guardar el suyo hasta mañana.",
      "Entendo. A prévia já está pronta: só pagam se gostarem. Vagas desta semana quase cheias; seguro a de vocês até amanhã."),
    S("followup", "2 días sin respuesta",
      "¡Hola, {empresa}! ¿Pudieron ver la vista previa? {link} Ajusto colores y textos a su marca antes de publicar.",
      "Oi, {empresa}! Viram a prévia? {link} Ajusto cor e textos antes de publicar."),
    S("fechamento", "Cerrar hoy",
      "Cerrando hoy, lo publico con su dominio y el enlace inteligente funcionando. ¿Puedo enviar el contrato para su aprobación?",
      "Fechando hoje, publico no domínio de vocês com link inteligente funcionando. Posso mandar o contrato?"),
  ],
  fr: [
    S("abertura", "Aperçu prêt",
      "Bonjour {empresa} ! J'ai préparé un aperçu de votre site web{cidade} : {link}\n\nJe prends peu de commerces par semaine pour bien m'occuper de chacun. Jetez-y un œil et dites-moi ce que vous en pensez ?\n\n{assinatura}",
      "Olá, {empresa}! Montei uma prévia do site de vocês{cidade}: {link}\n\nPego poucos comércios por semana. Dá uma olhada e me fala o que achou?\n\n{assinatura}"),
    S("duvidas", "Comment ça marche",
      "Voici comment ça marche : je mets le site en ligne sur votre domaine, avec bouton WhatsApp et lien intelligent qui qualifie chaque visiteur. Vous validez le design avant publication.",
      "Site no ar no domínio de vocês, botão de WhatsApp e link inteligente que qualifica o visitante. Vocês aprovam antes de publicar."),
    S("objecoes", "J'ai déjà Instagram",
      "Instagram aide, mais les gens qui cherchent sur Google ne vous trouvent pas. Le site capte le client prêt à acheter et l'envoie directement sur votre WhatsApp.",
      "Instagram ajuda, mas quem busca no Google não acha vocês. O site pega quem já quer comprar e manda para o WhatsApp."),
    S("followup", "2 jours sans réponse",
      "Bonjour {empresa} ! Avez-vous pu voir l'aperçu ? {link} Je peux ajuster couleurs et textes à votre image avant publication.",
      "Oi, {empresa}! Viram a prévia? {link} Ajusto cor e textos antes de publicar."),
    S("fechamento", "Conclure aujourd'hui",
      "Si nous concluons aujourd'hui, je publie sur votre domaine avec le lien intelligent actif. Puis-je vous envoyer l'accord pour validation ?",
      "Fechando hoje, publico no domínio de vocês com link inteligente ativo. Posso mandar o contrato?"),
  ],
  de: [
    S("abertura", "Vorschau fertig",
      "Hallo {empresa}! Ich habe eine Vorschau Ihrer Website erstellt{cidade}: {link}\n\nIch nehme nur wenige Unternehmen pro Woche, damit jedes gut betreut wird. Schauen Sie es sich an und sagen Sie mir, was Sie denken?\n\n{assinatura}",
      "Olá, {empresa}! Montei uma prévia do site de vocês{cidade}: {link}\n\nPego poucos comércios por semana. Dá uma olhada e me fala o que achou?\n\n{assinatura}"),
    S("duvidas", "So funktioniert es",
      "So funktioniert es: Ich stelle die Website auf Ihrer Domain online, mit WhatsApp-Button und intelligentem Link, der jeden Besucher qualifiziert. Sie geben das Design vor Veröffentlichung frei.",
      "Site no ar no domínio de vocês, botão de WhatsApp e link inteligente que qualifica o visitante. Vocês aprovam antes de publicar."),
    S("objecoes", "Ich habe schon Instagram",
      "Instagram hilft, aber wer bei Google sucht, findet Sie nicht. Die Website fängt Kunden ab, die schon kaufen wollen, und schickt sie direkt zu Ihrem WhatsApp.",
      "Instagram ajuda, mas quem busca no Google não acha vocês. O site pega quem já quer comprar e manda para o WhatsApp."),
    S("followup", "2 Tage keine Antwort",
      "Hallo {empresa}! Konnten Sie sich die Vorschau ansehen? {link} Farben und Texte passe ich vor der Veröffentlichung an Ihre Marke an.",
      "Oi, {empresa}! Viram a prévia? {link} Ajusto cor e textos antes de publicar."),
    S("fechamento", "Heute abschließen",
      "Wenn wir heute abschließen, veröffentliche ich auf Ihrer Domain mit aktivem intelligentem Link. Darf ich Ihnen die Vereinbarung zur Freigabe senden?",
      "Fechando hoje, publico no domínio de vocês com link inteligente ativo. Posso mandar o contrato?"),
  ],
  it: [
    S("abertura", "Anteprima pronta",
      "Ciao {empresa}! Ho preparato un'anteprima del vostro sito web{cidade}: {link}\n\nPrendo poche attività a settimana per seguirle bene. Dateci un'occhiata e ditemi cosa ne pensate?\n\n{assinatura}",
      "Olá, {empresa}! Montei uma prévia do site de vocês{cidade}: {link}\n\nPego poucos comércios por semana. Dá uma olhada e me fala o que achou?\n\n{assinatura}"),
    S("duvidas", "Come funziona",
      "Funziona così: metto il sito online sul vostro dominio, con pulsante WhatsApp e link intelligente che qualifica chi clicca. Approvate il design prima della pubblicazione.",
      "Site no ar no domínio de vocês, botão de WhatsApp e link inteligente que qualifica quem clica. Vocês aprovam antes de publicar."),
    S("objecoes", "Ho già Instagram",
      "Instagram aiuta, ma chi cerca su Google non vi trova. Il sito intercetta il cliente già pronto a comprare e lo manda dritto al vostro WhatsApp.",
      "Instagram ajuda, mas quem busca no Google não acha vocês. O site pega quem já quer comprar e manda para o WhatsApp."),
    S("followup", "2 giorni senza risposta",
      "Ciao {empresa}! Avete visto l'anteprima? {link} Regolo colori e testi sulla vostra immagine prima di pubblicare.",
      "Oi, {empresa}! Viram a prévia? {link} Ajusto cor e textos antes de publicar."),
    S("fechamento", "Chiudere oggi",
      "Chiudendo oggi, pubblico sul vostro dominio con il link intelligente attivo. Posso inviarvi l'accordo per l'approvazione?",
      "Fechando hoje, publico no domínio de vocês com link inteligente ativo. Posso mandar o contrato?"),
  ],
};

export function renderScript(
  script: SalesScript,
  data: { empresa: string; cidade?: string | null; link?: string | null },
  senderName: string,
  portuguese = false,
): string {
  const cidade = data.cidade?.trim()
    ? (portuguese ? ` aqui em ${data.cidade.trim()}` : ` in ${data.cidade.trim()}`) : "";
  return (portuguese ? script.portuguese : script.text)
    .replaceAll("{empresa}", data.empresa)
    .replaceAll("{cidade}", cidade)
    .replaceAll("{link}", data.link?.trim() || "{link do preview}")
    .replaceAll("{assinatura}", senderName);
}

/** Mensagem inicial curta com link do preview, no idioma do país. */
export function openingMessage(
  language: MessageLanguage,
  data: { empresa: string; cidade?: string | null; link: string },
  senderName: string,
): string {
  const script = SALES_SCRIPTS[language].find((s) => s.stage === "abertura")!;
  return renderScript(script, data, senderName);
}
