"use client";

import { useState, useTransition } from "react";
import { Copy, Check, MessageCircle, Mail, Download } from "lucide-react";
import { terbitkanAction } from "@/app/actions/surat";
import { SubmitButton } from "@/components/submit-button";
import { toWaNumber, waChatUrl } from "@/lib/whatsapp";

export function DistribusiSuratPanel({
  suratId,
  nomor,
  perihal,
  tujuan,
  verifyUrl,
  /** Nomor WA pengirim surat masuk (otomatis untuk balasan). */
  kontakPengirim = null,
  namaPengirim = null,
  isBalasan = false,
}: {
  suratId: string;
  nomor: string;
  perihal: string;
  tujuan: string;
  verifyUrl: string | null;
  kontakPengirim?: string | null;
  namaPengirim?: string | null;
  isBalasan?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const unduhUrl = `/api/surat/${suratId}/signed`;
  const waNumber = toWaNumber(kontakPengirim);
  const displayKontak = kontakPengirim?.trim() || null;

  const pesan =
    (isBalasan
      ? `Assalamu'alaikum${namaPengirim ? ` ${namaPengirim.split(" ")[0]}` : ""}.\n` +
        `Berikut jawaban surat Anda dari Fakultas Teknik Unwahas.\n`
      : `Assalamu'alaikum. Berikut surat resmi Fakultas Teknik Unwahas.\n`) +
    `Nomor: ${nomor}\n` +
    `Perihal: ${perihal}\n` +
    (tujuan ? `Kepada: ${tujuan}\n` : "") +
    (verifyUrl
      ? `\nBuka & unduh dokumen jawaban (PDF bertanda):\n${verifyUrl}\n`
      : `\nDokumen PDF bertanda tersedia di sistem persuratan fakultas.\n`) +
    `\nHormat kami,\nTata Usaha Fakultas Teknik`;

  function salin() {
    start(() => {
      void (async () => {
        try {
          await navigator.clipboard.writeText(pesan);
        } catch {
          const area = document.createElement("textarea");
          area.value = pesan;
          area.setAttribute("readonly", "");
          area.style.position = "fixed";
          area.style.left = "-9999px";
          document.body.appendChild(area);
          area.select();
          document.execCommand("copy");
          area.remove();
        }
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      })();
    });
  }

  const waHref = waChatUrl(kontakPengirim, pesan);
  const mailHref = (() => {
    const isEmail = Boolean(displayKontak && displayKontak.includes("@"));
    const to = isEmail ? displayKontak : "";
    return `mailto:${to}?subject=${encodeURIComponent(`Surat ${nomor} — ${perihal}`)}&body=${encodeURIComponent(pesan)}`;
  })();

  return (
    <section className="rounded-xl border border-emerald-800/20 bg-emerald-50/70 p-4 sm:p-5">
      <h2 className="text-lg font-bold text-emerald-950">
        {isBalasan ? "Kirim jawaban ke pengirim" : "Kirim surat (praktis)"}
      </h2>
      <p className="mt-1 text-sm text-emerald-950/80">
        {isBalasan
          ? "Setelah TTD Dekan: kirim tautan dokumen jawaban lewat WhatsApp (nomor dari surat masuk)."
          : "Unduh PDF bertanda, lalu bagikan. Setelah terkirim, arsipkan."}
      </p>

      {isBalasan ? (
        <p className="mt-2 rounded-lg bg-white/80 px-3 py-2 text-xs text-emerald-950/90">
          {waNumber ? (
            <>
              Nomor pengirim: <strong className="font-mono">+{waNumber}</strong>
              {namaPengirim ? ` · ${namaPengirim}` : ""}
            </>
          ) : displayKontak?.includes("@") ? (
            <>
              Kontak pengirim berupa email: <strong>{displayKontak}</strong> — pakai tombol email
              atau isi nomor WA manual.
            </>
          ) : (
            <>Nomor WA pengirim tidak tersedia di surat masuk — pilih penerima di WhatsApp manual.</>
          )}
        </p>
      ) : null}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {isBalasan ? (
          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#128C7E] px-4 text-sm font-semibold text-white sm:col-span-2"
          >
            <MessageCircle size={16} />
            {waNumber ? "Kirim WA ke pengirim + tautan dokumen" : "Buka WhatsApp (pilih penerima)"}
          </a>
        ) : (
          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#128C7E] px-4 text-sm font-semibold text-white"
          >
            <MessageCircle size={16} />
            Bagikan WhatsApp
          </a>
        )}
        <a
          href={unduhUrl}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
        >
          <Download size={16} />
          Unduh PDF bertanda
        </a>
        <a
          href={mailHref}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-800/20 bg-white px-4 text-sm font-semibold text-emerald-950"
        >
          <Mail size={16} />
          Kirim email
        </a>
        <button
          type="button"
          onClick={salin}
          disabled={pending}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-800/20 bg-white px-4 text-sm font-semibold text-emerald-950"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Tersalin" : "Salin teks + tautan"}
        </button>
      </div>

      {verifyUrl ? (
        <p className="mt-3 break-all rounded-lg bg-white/70 px-3 py-2 text-xs text-emerald-950/80">
          Tautan dokumen: {verifyUrl}
        </p>
      ) : null}

      <form action={terbitkanAction} className="mt-4 border-t border-emerald-800/15 pt-4">
        <input type="hidden" name="suratId" value={suratId} />
        <p className="mb-2 text-xs text-emerald-950/70">
          Setelah dikirim ke pengirim/tujuan, tandai selesai di sistem:
        </p>
        <SubmitButton pendingLabel="Mengarsipkan…">Sudah dikirim — arsipkan</SubmitButton>
      </form>
    </section>
  );
}
