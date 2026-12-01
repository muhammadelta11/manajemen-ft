import { exportAktivitasExcelAction, exportAktivitasPdfAction } from "@/app/actions/export";
import { ExportForm } from "@/components/export-form";

export const instant = false;

export default function LaporanKepegawaianPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-3xl">Laporan kepegawaian</h1>
        <p className="text-sm text-stone-600">Rekap aktivitas Tridarma dalam Excel atau PDF</p>
      </div>
      <ExportForm
        label="Rekap aktivitas (minggu / bulan / tahun)"
        exporter={exportAktivitasExcelAction}
        pdfExporter={exportAktivitasPdfAction}
      />
    </div>
  );
}
