import { WhatsappFloating } from "@/components/WhatsappFloating";

export const metadata = { title: "WhatsApp IA" };

/** Tela standalone do app Android: só conversas do WhatsApp Auto,
 * sem menu/topbar do sistema e sem modal de notificações. Login
 * exigido pelo proxy, igual às telas internas. */
export default function Page() {
  return (
    <main className="wa-standalone">
      <WhatsappFloating standalone />
    </main>
  );
}
