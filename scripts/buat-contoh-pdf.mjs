import { mkdir } from "fs/promises";
import path from "path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const outDir = path.join(process.cwd(), "contoh-surat");

async function halaman(baris, nama) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const { width, height } = page.getSize();
  let y = height - 64;

  page.drawRectangle({ x: 48, y: height - 28, width: width - 96, height: 3, color: rgb(0.04, 0.24, 0.29) });

  for (const barisTeks of baris) {
    const aktif = barisTeks.tebal ? bold : font;
    const ukuran = barisTeks.ukuran ?? 12;
    page.drawText(barisTeks.teks, {
      x: barisTeks.tengah ? (width - aktif.widthOfTextAtSize(barisTeks.teks, ukuran)) / 2 : 56,
      y,
      size: ukuran,
      font: aktif,
      color: rgb(0.08, 0.1, 0.1),
    });
    y -= barisTeks.jarak ?? 18;
  }

  await mkdir(outDir, { recursive: true });
  const tujuan = path.join(outDir, nama);
  const { writeFile } = await import("fs/promises");
  await writeFile(tujuan, await pdf.save());
  console.log(tujuan);
}

await halaman(
  [
    { teks: "DINAS PENDIDIKAN KOTA SEMARANG", tebal: true, ukuran: 14, tengah: true, jarak: 16 },
    { teks: "Jl. Pemuda No. 148, Semarang", ukuran: 11, tengah: true, jarak: 28 },
    { teks: "Nomor : 421/001/Disdik/2026" },
    { teks: "Tanggal : 2 Desember 2026" },
    { teks: "Dari : Dinas Pendidikan Kota Semarang" },
    { teks: "Perihal : Permohonan data dosen Fakultas Teknik", jarak: 28 },
    { teks: "Yth. Dekan Fakultas Teknik" },
    { teks: "Universitas Wahid Hasyim", jarak: 24 },
    { teks: "Dengan hormat, bersama ini kami memohon data dosen" },
    { teks: "Fakultas Teknik untuk keperluan pemutakhiran pangkalan data." },
    { teks: "Demikian permohonan ini kami sampaikan. Atas perhatiannya kami ucapkan terima kasih.", jarak: 28 },
    { teks: "Kepala Dinas Pendidikan", tebal: true },
  ],
  "surat-masuk-uji.pdf",
);

await halaman(
  [
    { teks: "FAKULTAS TEKNIK", tebal: true, ukuran: 14, tengah: true, jarak: 16 },
    { teks: "Universitas Wahid Hasyim", ukuran: 12, tengah: true, jarak: 14 },
    { teks: "Jl. Menoreh Tengah X/22, Semarang", ukuran: 11, tengah: true, jarak: 28 },
    { teks: "Nomor : ST/FT/001/2026" },
    { teks: "Tanggal : 2 Desember 2026" },
    { teks: "Dari : Fakultas Teknik Universitas Wahid Hasyim" },
    { teks: "Perihal : Surat tugas", jarak: 28 },
    { teks: "Dengan hormat, bersama ini kami menugaskan dosen yang" },
    { teks: "namanya tercantum untuk melaksanakan tugas pada waktu dan tempat" },
    { teks: "yang ditetapkan fakultas.", jarak: 28 },
    { teks: "Demikian surat tugas ini dibuat untuk digunakan sebagaimana mestinya.", jarak: 36 },
    { teks: "Dekan,", tebal: true },
  ],
  "surat-keluar-uji.pdf",
);
