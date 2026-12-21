type KlIconName = "plus" | "refresh" | "inbox" | "grid";

export function KlIcon({
  name,
  size = 22,
  busy = false,
}: {
  name: KlIconName;
  size?: number;
  busy?: boolean;
}) {
  return (
    <svg
      className={busy ? "kl-ico is-busy" : "kl-ico"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "plus" ? <path d="M12 5v14M5 12h14" /> : null}
      {name === "refresh" ? (
        <>
          <path d="M20 12a8 8 0 1 1-2.34-5.66" />
          <path d="M20 5v5h-5" />
        </>
      ) : null}
      {name === "inbox" ? (
        <>
          <path d="M5 7h14v11H5V7z" />
          <path d="M5 13h3.2L10 16h4l1.8-3H19" />
        </>
      ) : null}
      {name === "grid" ? (
        <>
          <rect x="4.5" y="4.5" width="6" height="6" rx="1.2" />
          <rect x="13.5" y="4.5" width="6" height="6" rx="1.2" />
          <rect x="4.5" y="13.5" width="6" height="6" rx="1.2" />
          <rect x="13.5" y="13.5" width="6" height="6" rx="1.2" />
        </>
      ) : null}
    </svg>
  );
}
