"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { issueMathCaptchaAction } from "@/app/actions/captcha";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TurnstileField } from "@/components/turnstile-field";

/**
 * Proteksi bot: Turnstile jika dikonfigurasi, else CAPTCHA matematika sederhana.
 */
export function BotGateField({
  action,
  onTurnstileToken,
}: {
  action: string;
  onTurnstileToken?: (token: string) => void;
}) {
  const turnstileOn = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const [token, setToken] = useState("");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(!turnstileOn);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (turnstileOn) return;
    setLoading(true);
    setError(null);
    try {
      const challenge = await issueMathCaptchaAction(action);
      if (!challenge) {
        setToken("");
        setQuestion("");
        return;
      }
      setToken(challenge.token);
      setQuestion(challenge.question);
    } catch {
      setError("Gagal memuat verifikasi. Coba muat ulang.");
    } finally {
      setLoading(false);
    }
  }, [action, turnstileOn]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (turnstileOn) {
    return <TurnstileField action={action} onTokenChange={onTurnstileToken} />;
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-3">
      <Label htmlFor={`captcha-${action}`}>Verifikasi</Label>
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-[7rem] text-sm font-semibold text-stone-800">
          {loading ? "Memuat…" : question ? `Berapa ${question}?` : "—"}
        </p>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-600 hover:bg-stone-100"
          aria-label="Muat ulang soal"
          title="Muat ulang soal"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
        <Input
          id={`captcha-${action}`}
          name="captcha_answer"
          inputMode="numeric"
          autoComplete="off"
          required
          placeholder="Jawaban"
          className="max-w-[8rem] bg-white"
          disabled={loading || !token}
        />
      </div>
      <input type="hidden" name="captcha_token" value={token} />
      {error ? <p className="text-xs text-rose-700">{error}</p> : null}
      <p className="text-[11px] text-stone-500">Untuk menahan kiriman otomatis / bot.</p>
    </div>
  );
}
