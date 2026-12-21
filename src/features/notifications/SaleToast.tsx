import { X } from "lucide-react";
import { CnRoot, Icon, Money } from "@/components/kit";
import { usePrivacyMode } from "@/hooks/usePrivacyMode";
import { burstText, whenLabel, type Burst } from "./noticeModel";
import "./notices.css";

/**
 * Aviso na tela de Pix recebido ou Pix gerado (o `ToastCard` da maquete, com o botão de abrir).
 * Várias seguidas viram um aviso só, com o total. Fica num portal do sonner, por isso leva o próprio CnRoot.
 */
export function SaleToast({ burst, onOpen, onClose }: { burst: Burst; onOpen: (href: string) => void; onClose: () => void }) {
  const { hidden } = usePrivacyMode();
  const t = burstText(burst);
  const sale = burst.kind === "sale";
  const multi = burst.items.length > 1;
  return (
    <CnRoot area="seller" className="cn-toast nt-toast" data-kind={burst.kind} role="status">
      <span className="cn-toast-ic">{sale ? <Icon name="check" /> : <Icon name="pix" />}</span>
      <div className="cn-toast-body">
        <small><span className="nt-toast-ev">{t.title}</span><span>· {whenLabel(new Date(burst.startedAt).toISOString())}</span></small>
        {t.line && <b title={t.line}>{t.line}</b>}
        <p className="nt-toast-sum"><span>{t.caption}</span> <Money value={burst.total} hidden={hidden} size="sm" /></p>
        {t.sub && !hidden && <p className="nt-toast-sub">{t.sub}</p>}
        <button type="button" onClick={() => onOpen(t.href)} className="nt-toast-open">
          {multi ? (sale ? "Ver os Pix" : "Ver as cobranças") : sale ? "Ver o Pix" : "Ver a cobrança"}
          <Icon name="arrow-right" size={14} />
        </button>
      </div>
      <button type="button" onClick={onClose} className="cn-toast-x" aria-label="Fechar aviso"><X aria-hidden /></button>
    </CnRoot>
  );
}
