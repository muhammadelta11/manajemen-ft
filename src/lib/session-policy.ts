/** Cookie profil ikut umur sesi Supabase (refresh token), seperti companyprofile. */
export const PROFILE_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 7;

/** Sesi tanda tangan setelah passkey: 15 menit, lalu biometrik diminta lagi. */
export const SIGNING_SESSION_MS = 15 * 60 * 1000;
