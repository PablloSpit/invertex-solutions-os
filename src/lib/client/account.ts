"use client";
import { useEffect, useState } from "react";
import { accountNames } from "@/lib/data/personNames";
import { partnerFromAccount, personDisplayName, type Partner } from "@/lib/domain/partner";
import { createClient } from "@/lib/supabase/client";

/** Quem está logado, para já vir escolhido nos formulários. */
export function useAccount(): {
  profileId: string | null; name: string | null; partner: Partner | null;
} {
  const [account, setAccount] = useState<{
    profileId: string | null; name: string | null; partner: Partner | null;
  }>({ profileId: null, name: null, partner: null });
  useEffect(() => {
    let cancelled = false;
    void createClient()?.auth.getUser().then(({ data }) => {
      if (cancelled || !data.user) return;
      const names = accountNames(data.user);
      setAccount({
        profileId: data.user.id, name: personDisplayName(null, ...names),
        partner: partnerFromAccount(...names),
      });
    });
    return () => { cancelled = true; };
  }, []);
  return account;
}
