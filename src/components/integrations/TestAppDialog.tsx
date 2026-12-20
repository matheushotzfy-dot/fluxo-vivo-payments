import { useEffect, useState } from "react";
import { Button, Dialog, Notice, Spinner } from "@/components/kit";
import type { AppDef, TestResult } from "./appCatalog";
import { AppLogo } from "./AppCard";
import "./integrations.css";

export interface TestTarget { app: AppDef; connectionId: string; productLabel: string }

/** Confirma o que o teste faz, roda e mostra o resultado no mesmo lugar. */
export function TestAppDialog({ target, onClose, onRun }: { target: TestTarget | null; onClose: () => void; onRun: (connectionId: string) => Promise<TestResult> }) {
  const [phase, setPhase] = useState<"ask" | "run" | "done">("ask");
  const [result, setResult] = useState<TestResult | null>(null);
  useEffect(() => { if (target) { setPhase("ask"); setResult(null); } }, [target]);

  const run = async () => {
    if (!target) return;
    setPhase("run");
    setResult(await onRun(target.connectionId));
    setPhase("done");
  };
  const note = target?.app.test?.note;
  const safe = target?.app.test?.mode === "safe";
  const blocked = target?.app.test?.mode === "blocked";

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose(); }} size="md" busy={phase === "run"}
      title={blocked ? `Teste do ${target?.app.name ?? ""}` : `Testar ${target?.app.name ?? ""}`} description={target?.productLabel}
      footer={phase === "ask" && blocked ? <Button variant="primary" onClick={onClose}>Entendi</Button>
        : phase === "ask" ? <><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={() => { void run(); }}>Enviar teste</Button></>
        : <Button variant="primary" onClick={onClose} disabled={phase === "run"}>Fechar</Button>}>
      <div className="ig-test" aria-live="polite">
        {target && <AppLogo app={target.app} />}
        {phase === "ask" && blocked && <Notice tone="warn" title="Este app não tem teste pelo painel">{note}</Notice>}
        {phase === "ask" && !blocked && (
          <>
            <p className="cn-body">{safe ? "Vamos mandar um pedido de teste agora, com cliente fictício e valor de R$ 99,90." : "Vamos mandar uma venda de teste de verdade, com cliente fictício e valor de R$ 99,90."}</p>
            <Notice tone={safe ? "info" : "warn"}>{note}</Notice>
          </>
        )}
        {phase === "run" && <p className="ig-running"><Spinner label="Enviando" />Enviando o teste. Pode levar até 10 segundos.</p>}
        {phase === "done" && result && (
          <>
            <Notice tone={result.ok ? "ok" : "bad"} title={result.ok ? "Chegou" : "Não chegou"}>{result.message}</Notice>
            {result.detail && <pre tabIndex={0} className="ig-pre ig-pre--short">{result.detail}</pre>}
          </>
        )}
      </div>
    </Dialog>
  );
}
