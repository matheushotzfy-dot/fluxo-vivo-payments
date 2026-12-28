import { Suspense, lazy } from "react";
import { useSearchParams } from "react-router-dom";
import { Seo } from "@/components/Seo";
import { useAuth } from "@/hooks/useAuth";
import { useMyCryptoWithdraw } from "@/features/crypto-withdraw/cryptoApi";
import { WithdrawMethodTabs } from "@/features/crypto-withdraw/WithdrawMethodTabs";
import Saques from "./Saques";

const CryptoWithdraw = lazy(() => import("@/features/crypto-withdraw/CryptoWithdraw"));

/**
 * Saldo e saques. Todo mundo tem o saque por Pix. O saque em cripto (USDT na rede TRON) vem desligado e o dono
 * liga conta por conta no admin: só aí aparecem a troca "Pix / Cripto" e a tela `?tab=cripto`. Para quem não
 * tem a liberação, nada muda na tela e `?tab=cripto` cai no Pix (o servidor recusaria o pedido de qualquer jeito).
 */
export default function SaquesHub() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const crypto = useMyCryptoWithdraw(user?.id);
  const enabled = crypto.data?.enabled === true;
  const onCrypto = enabled && params.get("tab") === "cripto";
  const tabs = enabled ? <WithdrawMethodTabs active={onCrypto ? "cripto" : "pix"} /> : undefined;

  return (
    <>
      <Seo title="Sacar | CoinPag Sub" description="Solicite saques e acompanhe o histórico das suas retiradas." path="/financeiro/saques" noindex />
      {onCrypto && crypto.data
        ? <Suspense fallback={null}><CryptoWithdraw terms={crypto.data} tabs={tabs} /></Suspense>
        : <Saques tabs={tabs} />}
    </>
  );
}
