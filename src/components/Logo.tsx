import Image from "next/image";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo" aria-label="InVertex Solutions">
      <Image src="/brand/icon.png?v=4" alt="" width={44} height={44} className="logo-mark logo-light" priority />
      <Image src="/brand/icon-dark.png?v=1" alt="" width={44} height={44} className="logo-mark logo-dark" priority />
      {!compact && (
        <>
          <Image src="/brand/wordmark.png?v=4" alt="INVERTEX SOLUTIONS" width={150} height={31} className="logo-wordmark logo-light" priority />
          <Image src="/brand/wordmark-dark.png?v=1" alt="" width={150} height={31} className="logo-wordmark logo-dark" priority />
        </>
      )}
    </span>
  );
}
