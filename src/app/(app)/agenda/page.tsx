import { exportAgendaExcelAction, exportAgendaPdfAction } from "@/app/actions/export";
import { ExportForm } from "@/components/export-form";

export const instant = false;

export default function AgendaPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-3xl">Buku agenda & rekap surat</h1>
        <p className="text-sm text-stone-600">
          Rekap surat masuk & keluar per minggu, bulan, atau tahun dalam Excel atau PDF
        </p>
      </div>
      <ExportForm
        label="Buku agenda surat"
        exporter={exportAgendaExcelAction}
        pdfExporter={exportAgendaPdfAction}
      />
    </div>
  );
}
