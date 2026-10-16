/** Painel "Segurança e Dados": backup, restauro validado e integridade. */
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  backupFilename,
  buildBackup,
  checkIntegrity,
  storageInfo,
  validateBackup,
  type BackupValidation,
  type IntegrityReport,
} from "@/finance/backup";
import { formatDate } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { Panel } from "@/components/finance/ui";

const btnPrimary =
  "inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90";
const btnSecondary =
  "inline-flex h-10 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-accent";

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SecurityPanel() {
  const { data, importData } = useFinance();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupValidation | null>(null);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<IntegrityReport | null>(null);

  const exportBackup = () => {
    downloadJson(backupFilename(), buildBackup(data));
    toast.success("Backup exportado.");
  };

  const onFile = async (file: File) => {
    setFileName(file.name);
    const text = await file.text();
    const result = validateBackup(text);
    setPending(result);
    if (!result.ok) toast.error("O ficheiro não passou na validação.");
  };

  const confirmImport = () => {
    if (!pending?.ok || !pending.data) return;
    // 1.º descarregar backup do estado atual; 2.º substituir.
    downloadJson(`finance-backup-antes-da-importacao-${new Date().toISOString().slice(0, 10)}.json`, buildBackup(data));
    importData(pending.data);
    setPending(null);
    setFileName("");
    if (fileRef.current) fileRef.current.value = "";
    toast.success("Backup restaurado com sucesso.");
  };

  const cancelImport = () => {
    setPending(null);
    setFileName("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const runIntegrity = () => {
    const r = checkIntegrity(data, new Date().toISOString().slice(0, 10));
    setReport(r);
    if (r.issues.some((i) => i.severity === "erro")) toast.error("Foram encontrados problemas.");
    else if (r.issues.length) toast.message("Verificação concluída com avisos.");
    else toast.success("Nenhum problema encontrado.");
  };

  const info = storageInfo(data);
  const kb = (info.bytes / 1024).toFixed(1);

  return (
    <Panel
      title="Segurança e Dados"
      description="Cópias de segurança, restauro e verificação dos seus registos. Nada aqui altera dados sem a sua confirmação."
    >
      <div className="space-y-6">
        {/* Exportar */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Exportar backup</h3>
          <p className="text-xs text-muted-foreground">
            Descarrega um ficheiro JSON com TODOS os seus dados: contas, movimentos,
            transferências, empréstimos, devoluções, pessoas, planeamento e categorias —
            incluindo todos os meses passados e futuros.
          </p>
          <button type="button" onClick={exportBackup} className={btnPrimary}>
            Exportar backup
          </button>
        </section>

        {/* Importar */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Importar backup</h3>
          <p className="text-xs text-muted-foreground">
            Restaura um ficheiro de backup. O ficheiro é validado primeiro; antes de
            substituir qualquer registo, é descarregado automaticamente um backup dos
            dados atuais. Pode cancelar em qualquer momento.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()} className={btnSecondary}>
            Escolher ficheiro…
          </button>

          {pending ? (
            <div className="mt-3 rounded-lg border border-border bg-muted/40 p-4 text-sm">
              <p className="font-medium">Ficheiro: {fileName}</p>
              {pending.ok && pending.summary ? (
                <>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    <li>Exportado em: {formatDate(pending.summary.exportedAt.slice(0, 10))}</li>
                    <li>Contas: {pending.summary.accounts}</li>
                    <li>Movimentos: {pending.summary.movements}</li>
                    <li>Empréstimos: {pending.summary.receivables}</li>
                    <li>Pessoas: {pending.summary.people}</li>
                    <li>Categorias: {pending.summary.categories}</li>
                    <li>Meses de planeamento: {pending.summary.plans}</li>
                  </ul>
                  {pending.warnings.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-xs text-amber-700 dark:text-amber-400">
                      {pending.warnings.map((w, i) => (
                        <li key={i}>Aviso: {w}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="mt-3 text-xs font-medium">
                    Ao confirmar, os dados atuais são substituídos pelos do ficheiro. Antes disso,
                    será descarregado automaticamente um backup do estado atual.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={confirmImport} className={btnPrimary}>
                      Confirmar restauro
                    </button>
                    <button type="button" onClick={cancelImport} className={btnSecondary}>
                      Cancelar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <ul className="mt-2 space-y-1 text-xs text-destructive">
                    {pending.errors.map((e2, i) => (
                      <li key={i}>{e2}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Nenhum dado foi alterado. Os seus registos atuais continuam intactos.
                  </p>
                  <button type="button" onClick={cancelImport} className={`${btnSecondary} mt-3`}>
                    Fechar
                  </button>
                </>
              )}
            </div>
          ) : null}
        </section>

        {/* Integridade */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Verificar integridade</h3>
          <p className="text-xs text-muted-foreground">
            Analisa saldos, transferências, empréstimos, devoluções, pessoas e planeamento
            à procura de inconsistências. Esta verificação é apenas de leitura — nunca
            modifica os seus registos.
          </p>
          <button type="button" onClick={runIntegrity} className={btnSecondary}>
            Verificar integridade
          </button>

          {report ? (
            <div className="mt-3 rounded-lg border border-border bg-muted/40 p-4 text-sm">
              <p className="text-xs text-muted-foreground">
                Verificados {report.counts.accounts} contas, {report.counts.movements} movimentos,{" "}
                {report.counts.receivables} empréstimos, {report.counts.people} pessoas, {report.counts.cardPurchases ?? 0} compras no cartão e{" "}
                {report.counts.plans} meses de planeamento.
              </p>
              {report.issues.length === 0 ? (
                <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  Nenhuma inconsistência encontrada. Os seus dados estão íntegros.
                </p>
              ) : (
                <ul className="mt-2 space-y-1 text-xs">
                  {report.issues.map((issue, i) => (
                    <li
                      key={i}
                      className={
                        issue.severity === "erro"
                          ? "text-destructive"
                          : "text-amber-700 dark:text-amber-400"
                      }
                    >
                      {issue.severity === "erro" ? "Erro" : "Aviso"}: {issue.message}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                Nenhum registo foi modificado por esta verificação.
              </p>
            </div>
          ) : null}
        </section>

        {/* Armazenamento */}
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">Informações de armazenamento</h3>
          <p className="text-xs text-muted-foreground">
            Os seus dados estão guardados neste navegador (armazenamento local). Tamanho
            atual: ~{kb} KB · {info.records} registos. Exporte backups com regularidade
            para manter uma cópia segura fora do navegador.
          </p>
        </section>
      </div>
    </Panel>
  );
}
