import Link from "next/link";

/** Tautan standar halaman publik → beranda + tautan layanan lain. */
export function PublicHomeLink({
  tone = "on-dark",
  links = [],
}: {
  tone?: "on-dark" | "on-light";
  links?: { href: string; label: string }[];
}) {
  const color = tone === "on-dark" ? "text-white/70" : "text-stone-500";
  return (
    <p className={`mt-6 text-center text-xs ${color}`}>
      <Link href="/" className="font-semibold underline underline-offset-2">
        Kembali ke beranda
      </Link>
      {links.map((item) => (
        <span key={item.href}>
          {" · "}
          <Link href={item.href} className="underline underline-offset-2">
            {item.label}
          </Link>
        </span>
      ))}
    </p>
  );
}
