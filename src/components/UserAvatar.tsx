"use client";
import { useState } from "react";
import { nameInitials } from "@/lib/domain/avatar";

/** Avatar com a foto da conta Google; iniciais só como reserva. */
export function UserAvatar({
  name, avatarUrl, className = "topbar-avatar",
}: {
  name: string;
  avatarUrl?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (avatarUrl && !failed) {
    return (
      <span className={`${className} user-avatar-photo`} aria-hidden="true">
        {/* Foto externa do Google: img comum, sem otimizador do Next. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={avatarUrl} alt="" referrerPolicy="no-referrer"
          onError={() => setFailed(true)} />
      </span>
    );
  }
  return (
    <span className={className} aria-hidden="true">{nameInitials(name)}</span>
  );
}
