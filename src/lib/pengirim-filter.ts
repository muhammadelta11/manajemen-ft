import {
  parseKeperluan,
  parsePemohonJenis,
  type KeperluanSurat,
  type PemohonJenis,
} from "@/lib/kirim-meta";

export type PengirimBersih = {
  nama: string;
  kontak: string;
  asal: string;
  perihal: string;
  jenis: PemohonJenis;
  identitas: string | null;
  prodi: string | null;
  keperluan: KeperluanSurat;
  ditujukanKe: string;
  mengharapkanBalasan: boolean;
};

const JUNK = new Set([
  "test",
  "testing",
  "tes",
  "coba",
  "cobacoba",
  "iseng",
  "asdf",
  "asdfg",
  "asdfgh",
  "qwerty",
  "qwert",
  "zxcv",
  "asd",
  "xxx",
  "aaa",
  "abc",
  "abcd",
  "admin",
  "null",
  "undefined",
  "nama",
  "pengirim",
  "user",
  "anonymous",
  "anonim",
  "asdfghjkl",
]);

/** Nama, kontak, asal pengirim, dan perihal yang tidak wajar ditolak sebelum surat disimpan. */
export function bersihkanPengirim(input: {
  nama: string;
  kontak: string;
  asal: string;
  perihal: string;
  jenis: string;
  identitas: string;
  prodi: string;
  keperluan: string;
  ditujukanKe: string;
  mengharapkanBalasan?: boolean | string;
}): PengirimBersih {
  const jenis = parsePemohonJenis(input.jenis);
  const keperluan = parseKeperluan(input.keperluan);
  if (!jenis) throw new Error("Pilih asal pengirim: mahasiswa, dosen/tendik, atau orang luar.");
  if (!keperluan) throw new Error("Pilih jenis keperluan surat.");

  const rawBalasan = input.mengharapkanBalasan;
  const mengharapkanBalasan =
    typeof rawBalasan === "boolean"
      ? rawBalasan
      : rawBalasan === "1" || rawBalasan === "on" || rawBalasan === "true";

  const nama = rapikan(input.nama, 80);
  const perihal = rapikan(input.perihal, 200);
  const ditujukanKe = rapikan(input.ditujukanKe, 160);
  const kontak = normalkanKontak(input.kontak);
  assertTeksWajar(nama, "Nama", { min: 3, instansi: false });
  assertTeksWajar(perihal, "Perihal", { min: 8, instansi: true });
  assertTeksWajar(ditujukanKe, "Ditujukan ke", { min: 3, instansi: true });
  if (hurufSaja(perihal) === hurufSaja(nama)) {
    throw new Error("Perihal harus menjelaskan isi surat, bukan mengulang nama.");
  }

  let asal = "";
  let identitas: string | null = null;
  let prodi: string | null = null;

  if (jenis === "mahasiswa") {
    identitas = normalkanIdentitas(input.identitas, "NIM");
    prodi = rapikan(input.prodi, 80);
    if (prodi.length < 2) throw new Error("Prodi mahasiswa wajib diisi.");
    assertTeksWajar(prodi, "Prodi", { min: 2, instansi: true });
    asal = `Mahasiswa · ${prodi}`;
  } else if (jenis === "dosen") {
    identitas = normalkanIdentitas(input.identitas, "NIP/NIDN");
    asal = "Dosen / tendik Fakultas Teknik";
  } else {
    asal = rapikan(input.asal, 120);
    if (asal.length < 3) throw new Error("Nama instansi wajib diisi untuk pengirim luar kampus.");
    assertTeksWajar(asal, "Instansi", { min: 3, instansi: true });
  }

  return {
    nama,
    kontak,
    asal,
    perihal,
    jenis,
    identitas,
    prodi,
    keperluan,
    ditujukanKe,
    mengharapkanBalasan,
  };
}

function rapikan(value: string, max: number) {
  return value.replace(/[\0\r\n\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function hurufSaja(value: string) {
  return value.toLowerCase().replace(/[^a-z]/g, "");
}

function normalkanIdentitas(raw: string, label: string) {
  const text = rapikan(raw, 40).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9./-]{4,38}$/.test(text)) {
    throw new Error(`${label} tidak valid.`);
  }
  if (/^(0+|12345|11111|99999)/.test(text.replace(/\D/g, ""))) {
    throw new Error(`${label} tidak terlihat sebagai identitas sungguhan.`);
  }
  return text;
}

function assertTeksWajar(value: string, label: string, opt: { min: number; instansi: boolean }) {
  if (value.length < opt.min) {
    throw new Error(`${label} terlalu pendek atau tidak diisi dengan benar.`);
  }
  if (/[<>]/.test(value) || /https?:\/\//i.test(value) || /\bwww\./i.test(value)) {
    throw new Error(`${label} tidak boleh berisi tautan atau tanda yang tidak wajar.`);
  }
  const letters = value.match(/\p{L}/gu) ?? [];
  if (letters.length < Math.min(opt.min, 2)) {
    throw new Error(`${label} harus berisi huruf, bukan angka atau simbol saja.`);
  }
  if (!opt.instansi && !/^[\p{L}][\p{L}\s.'-]{1,78}\p{L}$/u.test(value)) {
    throw new Error("Nama hanya boleh huruf, spasi, titik, atau tanda hubung.");
  }
  if (opt.instansi && !/^[\p{L}0-9][\p{L}0-9\s.'’,&()/-]{1,180}$/u.test(value)) {
    throw new Error(`${label} berisi karakter yang tidak diizinkan.`);
  }
  const compact = hurufSaja(value);
  const kata = value
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((part) => part.length > 1);
  if (
    JUNK.has(compact) ||
    kata.some((part) => JUNK.has(part)) ||
    /^(asdf|qwer|zxcv|haha|hehe|wkwk|test)+$/.test(compact)
  ) {
    throw new Error(`${label} tidak terlihat sebagai data sungguhan.`);
  }
  if (/(.)\1{4,}/.test(value.toLowerCase())) {
    throw new Error(`${label} berisi pengulangan yang tidak wajar.`);
  }
  if (compact.length >= 5 && !/[aiueo]/i.test(compact)) {
    throw new Error(`${label} tidak terlihat sebagai data sungguhan.`);
  }
}

function normalkanKontak(raw: string) {
  const text = rapikan(raw, 80);
  if (text.includes("@")) return normalkanEmail(text);
  return normalkanTelepon(text);
}

function normalkanEmail(text: string) {
  const email = text.toLowerCase();
  if (!/^[a-z0-9._%+-]{2,}@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    throw new Error("Email tidak valid. Isi alamat email atau nomor WhatsApp.");
  }
  const [local, domain] = email.split("@");
  if (JUNK.has(local.replace(/[^a-z]/g, "")) || /^(asdf|qwer|test)+$/.test(local.replace(/[^a-z]/g, ""))) {
    throw new Error("Email tidak terlihat sebagai kontak sungguhan.");
  }
  if (["mailinator.com", "guerrillamail.com", "yopmail.com", "tempmail.com", "10minutemail.com"].includes(domain)) {
    throw new Error("Gunakan email atau WhatsApp yang bisa dihubungi.");
  }
  return email;
}

function normalkanTelepon(text: string) {
  let digits = text.replace(/[^\d]/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (!digits.startsWith("62") || digits.length < 11 || digits.length > 15) {
    throw new Error("Nomor WhatsApp tidak valid. Contoh: 081234567890.");
  }
  const nasional = digits.slice(2);
  if (/^(\d)\1+$/.test(nasional) || "01234567890123456789".includes(nasional)) {
    throw new Error("Nomor WhatsApp tidak terlihat sebagai nomor sungguhan.");
  }
  return `+${digits}`;
}
