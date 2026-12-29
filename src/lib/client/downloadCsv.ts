import { saveBlob } from "./fileDownload";

/** Baixa texto CSV no aparelho (Downloads no APK, download no navegador). */
export function downloadCsv(filename: string, csv: string): void {
  void saveBlob(filename, new Blob([csv], { type: "text/csv;charset=utf-8" }));
}
