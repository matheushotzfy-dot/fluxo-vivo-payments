# CoinPag Sub — proposta de tabelas novas (Postgres/Supabase)

Versão 0.1 — 20/12/2026. Proposta para discussão. **Nenhuma migration foi escrita.** Nomes de tabela com prefixo `sub_` para não misturar com as tabelas da gateway herdadas da CoinPag.

Base lida (só leitura): `src/integrations/supabase/types.ts` e `AGENTS.md`.

---

## 1. O que já existe e o que fazemos com cada coisa

O repositório é uma cópia da CoinPag (gateway com seller pessoa física/jurídica = um usuário). A Sub muda o dono do dinheiro: **o cliente é uma empresa com vários membros**, e o seller dela é uma **subconta sem login**. Por isso quase tudo de dinheiro precisa de tabela nova.

| Já existe | Serve para a Sub? | Decisão |
|---|---|---|
| `profiles`, `user_roles` (`admin`, `user`, `employee`, `manager`, `partner`), `staff_permissions` | Login de pessoa e equipe da Sub | **Reusar** para login. O vínculo pessoa→empresa vai em `sub_membros`. Equipe da Sub (admin/compliance/gerente) continua em `user_roles`. |
| `kyc_submissions`, bucket `kyc-documents` | KYC de pessoa | **Não** serve para KYB nem para subconta. Padrão (arquivos travados durante a análise, decisão por RPC, auditoria) é **copiado** em `sub_kyb_*` e `sub_subconta_documentos`. |
| `transactions`, `financial_ledger`, `withdrawals`, `disputes`, `refund_requests`, `reserve_settings` | Venda de produto e saque do seller da gateway | **Não usar** na Sub: chave é `user_id` do seller, tem produto/cupom/afiliado. Novas: `sub_cobrancas`, `sub_lancamentos`, `sub_envios`, `sub_med_*`. |
| `api_keys` (`permissions[]`, `ip_allowlist[]`, hash com pepper), `api_idempotency_keys`, `api_rate_limit_buckets`, `api_request_logs` | Chaves por usuário, sem ambiente | **Novas** por empresa e ambiente (`sub_credenciais`, `sub_ips_liberados`, `sub_idempotencia`, `sub_api_logs`). Reaproveitar a lógica da edge `generate-api-key` e de `api_rate_limit_buckets`. |
| `webhook_configs`, `webhook_deliveries`, worker com assinatura `X-CoinPag-*` | Webhooks por usuário | **Novas** (`sub_webhooks`, `sub_webhook_entregas`) com o MESMO esquema de assinatura e o mesmo `ssrfSafeFetch`. |
| `acquirers`, `acquirer_health_events`, `acquirer_failover_events`, `podpay_webhook_events` | Cadastro e saúde da adquirente | **Reusar** `acquirers` (a Efí entra como uma linha) e a saúde. Eventos brutos da Efí em `sub_provedor_eventos` (mesmo papel de `podpay_webhook_events`). |
| `support_tickets`, `ticket_messages` | Suporte | **Reusar**, com coluna nova `empresa_id` (chamado é da empresa, não só da pessoa). |
| `audit_logs`, `security_audit_log` | Auditoria | **Reusar** `audit_logs` para ações da equipe da Sub; ações do cliente em `sub_auditoria` (precisa de `empresa_id` e leitura pelo cliente). |
| `global_blacklist`, `velocity_rules`, `fraud_logs` | Antifraude | **Reusar**: os envios e subcontas consultam `global_blacklist`; regras de velocidade ganham escopo de empresa. |
| `notifications` | Avisos no painel | **Reusar** (um aviso por membro). |

---

## 2. Tabelas novas

Convenções: `id uuid default gen_random_uuid()`; `created_at`/`updated_at timestamptz`; **valores em centavos `bigint`** com `CHECK (valor > 0)` onde couber; `ambiente text CHECK (ambiente in ('producao','teste'))` em tudo que é operação; documento sempre em três colunas (`*_enc` cifrado, `*_fingerprint` para unicidade, `*_masked` para exibir), como `profiles` já faz.

### 2.1 Empresa e equipe

**`sub_empresas`** — o cliente (gateway).
`id`, `razao_social`, `nome_fantasia`, `cnpj_enc`, `cnpj_fingerprint` (único), `cnpj_masked`, `site`, `segmento`, `volume_mensal_faixa`, `ticket_medio_centavos`, `ip_autorizada_bcb bool`, `processo_autorizacao_bcb text`, `status` (`rascunho`, `em_analise`, `pendencia`, `aprovada`, `reprovada`, `bloqueada`, `encerrada`), `motivo_status`, `risco` (`baixo`, `medio`, `alto`), `modo_conta` (`individual`, `consolidada`) — ver decisão nº 1, `gerente_user_id → auth.users`, `aprovada_em`, `aprovada_por`, `aprovacao_dupla_ativa bool`, `alcada_1_centavos`, `alcada_2_centavos`, `aceitar_pix_sem_cobranca bool default false`.

**`sub_kyb_socios`** — sócios e beneficiários finais (árvore).
`id`, `empresa_id → sub_empresas`, `socio_pai_id → sub_kyb_socios` (nulo = direto), `tipo_pessoa`, `nome`, `documento_enc/_fingerprint/_masked`, `nascimento`, `participacao_pct numeric(5,2)`, `controlador bool`, `representante_legal bool`, `pep bool`, `status_verificacao`.

**`sub_kyb_documentos`** — `id`, `empresa_id`, `socio_id` (nulo = da empresa), `tipo` (`contrato_social`, `cartao_cnpj`, `comprovante_endereco`, `procuracao`, `politica_pld`, `politica_kyc_sellers`, `faturamento`, `documento_frente`, `documento_verso`, `selfie`), `caminho` (bucket privado `sub-kyb`), `hash_sha256`, `status`, `motivo`, `enviado_por`, `revisado_por`, `revisado_em`.

**`sub_kyb_analises`** — histórico de cada envio para análise e decisão (copia o padrão de `kyc_submissions`): `empresa_id`, `questionario jsonb` (respostas do PLD), `documentos jsonb` (fotografia do que foi analisado), `status`, `decisao_por`, `decisao_em`, `motivo_interno`, `motivo_cliente`, `versao_termos`, `aceite_ip`, `aceite_em`.

**`sub_membros`** — pessoa dentro da empresa.
`id`, `empresa_id`, `user_id → auth.users`, `papel` (`dono`, `admin`, `financeiro`, `aprovador`, `desenvolvedor`, `atendimento`, `leitura`), `permissoes_extra text[]`, `alcada_criar_centavos`, `alcada_aprovar_centavos`, `status` (`ativo`, `suspenso`, `removido`), `convidado_por`, `entrou_em`. Único `(empresa_id, user_id)`. CHECK: pelo menos um `dono` ativo por empresa (por gatilho).

**`sub_convites`** — `empresa_id`, `email`, `papel`, `token_hash`, `expira_em` (72 h), `aceito_em`, `criado_por`.

**`sub_papeis_permissoes`** — tabela fixa papel → permissão (ex.: `financeiro` → `envios.criar`, `extrato.ver`). Lida pela função de permissão; o painel usa a mesma lista.

### 2.2 Conta na instituição e subcontas

**`sub_contas_provedor`** — a conta de verdade na parceira (separa "quem é o dono" de "onde o dinheiro está").
`id`, `acquirer_id → acquirers`, `empresa_id` (nulo = conta da própria Sub, modelo consolidado), `subconta_id` (preenchido se a subconta for conta real na parceira), `ambiente`, `conta_externa_id`, `chaves_pix jsonb` (aleatórias, com webhook configurado), `credenciais_enc` (client_id/secret/certificado da conta, se for conta própria do cliente), `status`, `aberta_em`. **Sem leitura pelo cliente** (só view mascarada).

**`sub_subcontas`** — seller da gateway.
`id`, `empresa_id`, `ambiente`, `id_externo` (único por empresa+ambiente), `tipo_pessoa`, `nome`, `documento_enc/_fingerprint/_masked` (único por empresa+ambiente), `nascimento`, `email`, `telefone`, `segmento`, `faturamento_mensal_estimado`, `status` (`pendente`, `ativa`, `bloqueada`, `encerrada`), `bloqueio_escopo` (`envios`, `tudo`), `bloqueio_origem` (`cliente`, `sub`), `bloqueio_motivo`, `kyc_status` (`nao_iniciado`, `em_analise`, `pendencia`, `aprovado`, `reprovado`), `kyc_nivel` (`basico`, `completo`), `conta_provedor_id → sub_contas_provedor` (nulo = só no razão), `split_regra_padrao_id`.

**`sub_subconta_documentos`** — mesmo formato de `sub_kyb_documentos`, com `subconta_id`.

**`sub_limites`** — limites e taxas por escopo.
`id`, `empresa_id`, `subconta_id` (nulo = da empresa), `cobranca_max`, `envio_max_transacao`, `envio_max_dia`, `envio_max_mes`, `envio_max_noturno`, `envios_max_qtd_dia`, `favorecido_novo_max_24h`, `reserva_pct numeric(5,2)`, `reserva_dias`, `liberacao_dias` (D+N), `vigente_desde`, `definido_por`, `motivo`. Regra: limite de subconta ≤ limite da empresa (gatilho). Mudança nunca altera operação passada (copiar a ideia de `reserve_settings`).

**`sub_taxas`** — `empresa_id`, `pix_in_pct`, `pix_in_fixo`, `pix_in_min`, `pix_in_max`, `pix_out_fixo`, `devolucao_fixo`, `med_fixo`, `transferencia_interna_fixo`, `subconta_criacao_fixo`, `mensalidade`, `vigente_desde`, `definido_por`. Só a equipe da Sub escreve.

### 2.3 Dinheiro

**`sub_lancamentos`** — **livro-razão** (só inserção, nunca UPDATE/DELETE).
`id`, `empresa_id`, `subconta_id` (nulo = conta principal), `ambiente`, `balde` (`disponivel`, `a_liberar`, `bloqueado_med`, `bloqueado_judicial`, `reserva`, `reservado_envio`), `valor bigint` (positivo = entra no balde, negativo = sai), `tipo` (os tipos do extrato em `api.md` 5.5), `ref_tipo` + `ref_id` (cobranca, recebido, envio, devolucao, med, split, ajuste, liquidacao), `grupo_id uuid` (todas as pernas do mesmo fato; a soma de um grupo que não entra nem sai de fora é zero), `chave_idempotencia` (**única**), `descricao`, `criado_por`, `created_at`.
Índices: `(empresa_id, subconta_id, balde, created_at)`, `(ref_tipo, ref_id)`.

**`sub_saldos`** — saldo atual por `(empresa_id, subconta_id, ambiente, balde)`, atualizado **na mesma transação** do lançamento por função `app_private.sub_lancar(...)` com `SELECT … FOR UPDATE`. CHECK `valor >= 0` em `disponivel` (sem saldo negativo por corrida). Conferência noturna: soma dos lançamentos = saldo.

**`sub_cobrancas`** — `id`, `empresa_id`, `subconta_id`, `ambiente`, `tipo` (`imediata`, `vencimento`), `txid` (único por conta provedor), `id_externo`, `valor_original`, `valor_pago`, `valor_devolvido`, `status`, `expiracao_segundos`, `expira_em`, `vencimento`, `validade_apos_vencimento_dias`, `encargos jsonb` (multa, juros, abatimento, desconto), `devedor_nome`, `devedor_doc_enc/_masked`, `mensagem_pagador`, `info_adicionais jsonb`, `pix_copia_e_cola`, `loc_id`, `split_regra_id`, `split_revisao`, `metadados jsonb` (≤ 4 KB), `conta_provedor_id`, `criada_por_credencial_id`, `criada_por_user_id`, `paga_em`.

**`sub_pix_recebidos`** — `id`, `e2e_id` (único), `cobranca_id` (nulo = Pix direto), `empresa_id`, `subconta_id`, `ambiente`, `valor`, `tarifa_provedor`, `pagador_nome`, `pagador_doc_masked`, `pagador_ispb`, `horario`, `info_pagador`, `status` (`creditado`, `devolvido_parcial`, `devolvido`, `em_med`), `evento_provedor_id`.

**`sub_devolucoes`** — `id`, `pix_recebido_id`, `empresa_id`, `id_devolucao_provedor` (o `id` da devolução na Efí, único), `rtr_id`, `valor`, `natureza`, `motivo`, `descricao`, `origem` (`cliente`, `med`), `status` (`em_processamento`, `devolvida`, `nao_realizada`), `motivo_falha`, `solicitada_por`, `concluida_em`.

**`sub_envios`** — `id` (= `idEnvio` na Efí), `empresa_id`, `subconta_id`, `ambiente`, `id_externo` (único por empresa+ambiente), `valor`, `tarifa`, `descricao`, `destino_tipo` (`chave`, `qrcode`, `dados_bancarios`, `interno`), `destino jsonb` (chave mascarada, ispb, agência, conta mascarada, doc mascarado, nome — **sem dado completo em texto aberto**; completo em `destino_enc`), `status`, `requer_aprovacoes smallint`, `aprovacoes_recebidas smallint`, `e2e_id` (único quando houver), `motivo_falha`, `lote_id`, `criado_por_user_id`, `criado_por_credencial_id`, `ip_origem inet`, `enviado_ao_provedor_em`, `concluido_em`, `expira_aprovacao_em`.
CHECK: `criado_por_user_id` ou `criado_por_credencial_id` preenchido.

**`sub_aprovacoes`** — `id`, `objeto_tipo` (`envio`, `lote`, `limite`, `credencial`), `objeto_id`, `empresa_id`, `membro_id`, `decisao` (`aprovado`, `recusado`), `comentario`, `mfa_em`, `ip`, `created_at`. Único `(objeto_tipo, objeto_id, membro_id)`. Gatilho: quem criou não aprova; alçada do membro ≥ valor.

**`sub_lotes`** — `id`, `empresa_id`, `ambiente`, `nome_arquivo`, `hash_arquivo`, `caminho`, `total_itens`, `total_valor`, `validos`, `invalidos`, `status`, `criado_por`, `confirmado_em`, `concluido_em`.
**`sub_lote_itens`** — `lote_id`, `linha`, `dados jsonb` (mascarado), `dados_enc`, `erros jsonb`, `envio_id → sub_envios`, `status`.

**`sub_split_regras`** — `id`, `empresa_id`, `ambiente`, `nome`, `revisao int`, `quem_paga_tarifa`, `ativa`, `config_provedor_id` (se usar split nativo da Efí). Único `(id, revisao)` via tabela de revisões ou coluna + linha nova por revisão.
**`sub_split_destinos`** — `regra_id`, `revisao`, `subconta_id`, `tipo` (`percentual`, `fixo`), `valor` (centésimos de % ou centavos). Até 20 por revisão (gatilho).
**`sub_split_execucoes`** — `cobranca_id`, `regra_id`, `revisao`, `divisao jsonb`, `grupo_lancamento_id`, `executado_em`.

**`sub_liquidacoes`** — agenda. `id`, `empresa_id`, `subconta_id`, `ambiente`, `origem_tipo`, `origem_id`, `valor`, `data_prevista`, `motivo` (`reserva`, `prazo_cliente`, `retencao_cautelar`), `status` (`prevista`, `liberada`, `retida`, `usada_med`, `cancelada`), `liberada_em`, `grupo_lancamento_id`. Liberação por job (pg_cron), como `release_due_card_holds` já faz.

### 2.4 MED

**`sub_med_infracoes`** — `id`, `id_infracao_provedor` (único), `empresa_id`, `subconta_id`, `pix_recebido_id`, `cobranca_id`, `ambiente`, `e2e_id`, `protocolo`, `identificador_ticket`, `valor_infracao`, `valor_bloqueado`, `valor_devolvido`, `razao`, `status` (`aberta`, `em_defesa`, `aceita`, `rejeitada`, `cancelada`), `status_provedor` (texto bruto: ABERTA, EM_DEFESA, ACEITA, REJEITADA, CANCELADA_EFI), `aberta_em`, `prazo_provedor` (de `dadosAnalise.prazoFinalizacao`), `prazo_cliente` (calculado), `finalizada_em`, `dados_provedor jsonb`.
**`sub_med_defesas`** — `infracao_id`, `versao`, `justificativa`, `arquivos jsonb` (caminhos no bucket privado `sub-med`), `enviada_por`, `enviada_em`, `enviada_ao_provedor_em`, `encaminhada_ticket_em` (anexos vão por chamado, a API da Efí não aceita), `status`.
**`sub_med_eventos`** — histórico (`infracao_id`, `tipo`, `detalhe jsonb`, `ator`, `created_at`).

### 2.5 Desenvolvedores

**`sub_credenciais`** — `id`, `empresa_id`, `ambiente`, `nome`, `client_id` (único), `segredo_hash`, `segredo_prefixo`, `hash_versao`, `segredo_assinatura_enc` (para conferir HMAC; precisa ser recuperável pelo servidor, então cifrado, não hash), `escopos text[]`, `mtls_fingerprint`, `status` (`ativa`, `pausada`, `revogada`), `expira_em`, `ultimo_uso_em`, `criada_por`, `revogada_em`, `revogada_por`, `segredo_anterior_hash`, `segredo_anterior_ate` (rotação de 24 h).
Mesmas travas de `api_keys`: nasce só pela edge; escopos só diminuem; revogada não volta; validade não estende.

**`sub_ips_liberados`** — `id`, `empresa_id`, `ambiente`, `faixa cidr`, `descricao`, `vale_para` (`todas`, `dinheiro`), `criado_por`, `created_at`. Índice GiST em `faixa` para conferir `ip <<= faixa`.

**`sub_idempotencia`** — `empresa_id`, `ambiente`, `chave`, `metodo`, `rota`, `hash_corpo`, `status` (`em_andamento`, `concluida`), `resposta_status`, `resposta_corpo jsonb`, `expira_em` (24 h). Único `(empresa_id, ambiente, chave)`. Limpeza por job.

**`sub_api_logs`** — **particionada por mês** (volume alto). `id`, `empresa_id`, `credencial_id`, `ambiente`, `request_id`, `metodo`, `rota` (modelo, ex. `/v1/pix/envios/{id}`), `status`, `latencia_ms`, `ip inet`, `user_agent`, `chave_idempotencia`, `codigo_erro`, `corpo_req_mascarado jsonb`, `corpo_resp_mascarado jsonb`, `created_at`. Corpo guardado 30 dias; depois só agregado (`sub_api_uso_diario`).

**`sub_ip_bloqueados`** — tentativas de IP fora da lista (para a tela "Liberar este IP"): `empresa_id`, `credencial_id`, `ip`, `rota`, `vezes`, `ultima_em`.

**`sub_webhooks`** — `id`, `empresa_id`, `ambiente`, `url` (passa por `validate_webhook_url`), `eventos text[]`, `segredo_enc`, `segredo_masked`, `status` (`ativo`, `pausado`, `desligado_por_falha`), `criado_por`.
**`sub_eventos`** — caixa de saída (outbox): `id` (`evt_…`), `empresa_id`, `ambiente`, `tipo`, `objeto_tipo`, `objeto_id`, `dados jsonb`, `created_at`. Escrito na mesma transação da mudança de estado.
**`sub_webhook_entregas`** — `id`, `evento_id`, `webhook_id`, `tentativa`, `status` (`pendente`, `enviando`, `entregue`, `falhou`, `esgotada`), `proxima_em`, `http_status`, `resposta_trecho` (2 KB), `latencia_ms`, `erro`, `entregue_em`. Reaproveitar o worker atual e `reap_stuck_webhook_deliveries`.

### 2.6 Provedor, conciliação, relatórios, auditoria

**`sub_provedor_eventos`** — webhook bruto da Efí antes de processar: `id`, `acquirer_id`, `tipo`, `chave_dedup` (e2e/idDevolucao/idEnvio + tipo, **única**), `payload jsonb`, `recebido_em`, `processado_em`, `erro`, `tentativas`.
**`sub_conciliacoes`** — por conta provedor e dia: `conta_provedor_id`, `data`, `relatorio_id_provedor`, `status`, `qtd_provedor`, `qtd_sub`, `conferidos`, `so_provedor`, `so_sub`, `divergencia_valor`, `arquivo`.
**`sub_conciliacao_itens`** — itens divergentes com referência dos dois lados e `resolvido_por`/`resolucao`.
**`sub_exportacoes`** — pedidos de CSV/OFX/PDF e relatórios: `empresa_id`, `tipo`, `filtros jsonb`, `formato`, `status`, `caminho`, `expira_em`, `pedido_por`.
**`sub_auditoria`** — ações de membros do cliente: `empresa_id`, `ator_user_id`, `ator_credencial_id`, `acao`, `objeto_tipo`, `objeto_id`, `antes jsonb`, `depois jsonb`, `ip`, `created_at`. Só inserção.

### 2.7 Mudanças em tabelas existentes

- `support_tickets`: `+ empresa_id uuid → sub_empresas` (nulo para o legado) e categoria nova.
- `acquirers`: uma linha `efi` com `supported_methods = {pix}`.
- `global_blacklist`: tipo novo `chave_pix` [se ainda não existir].

---

## 3. Segurança (RLS) em alto nível

Regras do repositório que continuam valendo: rotinas privilegiadas em `app_private` (SECURITY DEFINER) com wrapper `public` SECURITY INVOKER; `anon` sem privilégio em tabela nenhuma; nem admin escreve direto em dinheiro (só por RPC com `assert_recent_auth` + auditoria); `select("*")` proibido onde há coluna secreta.

**Funções de apoio**
- `app_private.sub_membro_de(_empresa uuid) → bool`: membro ativo da empresa.
- `app_private.sub_pode(_empresa uuid, _permissao text) → bool`: papel + `permissoes_extra`.
- `app_private.sub_mfa_recente() → bool`: sessão com `aal2` e 2FA nos últimos 10 min (claim `amr` do JWT).
- `app_private.sub_staff(_permissao text) → bool`: equipe da Sub (`user_roles` + `staff_permissions`).

**Leitura (SELECT) pelo cliente** — política `USING (app_private.sub_pode(empresa_id, '<x>.ver'))`:
- `sub_empresas` (a própria), `sub_membros`, `sub_convites` (admin), `sub_subcontas`, `sub_cobrancas`, `sub_pix_recebidos`, `sub_devolucoes`, `sub_envios`, `sub_aprovacoes`, `sub_lotes`, `sub_lote_itens`, `sub_split_*`, `sub_liquidacoes`, `sub_lancamentos`, `sub_saldos`, `sub_med_*`, `sub_limites`, `sub_taxas`, `sub_webhook_entregas`, `sub_api_logs`, `sub_ip_bloqueados`, `sub_exportacoes`, `sub_auditoria`.
- Colunas `*_enc`, `segredo_*`, `credenciais_enc`, `destino_enc`, `dados_enc`: **sem GRANT de coluna** para `authenticated`; o painel lê views `*_safe`. Revelar documento completo só por RPC (`sub_revelar_documento`) com permissão `dados.revelar`, MFA recente e auditoria.
- `sub_contas_provedor`, `sub_provedor_eventos`, `sub_conciliacao_*`, `sub_idempotencia`: **nenhum acesso** do cliente (só service role e equipe da Sub por RPC).

**Escrita pelo cliente** — **nenhuma política de INSERT/UPDATE/DELETE direta** em tabelas de dinheiro. Tudo passa por:
- Edge functions da API (service role, depois de autenticar credencial, IP, assinatura, escopo, idempotência), ou
- RPCs do painel (`sub_criar_envio`, `sub_aprovar`, `sub_criar_cobranca`, `sub_devolver`, `sub_bloquear_subconta`, `sub_enviar_defesa_med`, `sub_convidar_membro`, `sub_mudar_papel`, `sub_criar_ip`, …) que conferem `sub_pode`, `sub_mfa_recente` (nas sensíveis), alçada, limites e gravam `sub_auditoria`.
- Exceções com UPDATE direto restrito por coluna: nenhuma prevista (até nome de credencial vai por RPC, para auditar).

**Travas por gatilho (defesa em profundidade)**
- `sub_lancamentos`, `sub_auditoria`, `sub_med_eventos`: só INSERT, e só por `app_private` (REVOKE de UPDATE/DELETE de todos os papéis, inclusive `authenticated`).
- `sub_saldos.disponivel >= 0`.
- `sub_envios`: status só anda para frente (máquina de estados por gatilho); valor e destino imutáveis depois de criado.
- `sub_aprovacoes`: criador ≠ aprovador; alçada.
- `sub_subcontas`: documento imutável; desbloqueio de bloqueio com `bloqueio_origem = 'sub'` só pela equipe.
- `sub_credenciais`: espelha `guard_api_keys_insert/update`.
- `sub_membros`: sempre ≥ 1 dono ativo.

**Ambiente**: toda política de leitura também filtra pelo ambiente escolhido na tela via parâmetro das RPCs (não é segurança, é organização); o isolamento real é: credencial de teste nunca acessa linha `producao` (conferido na edge).

**Storage**: buckets privados `sub-kyb`, `sub-subcontas`, `sub-med`, `sub-lotes`, `sub-exportacoes`, pasta `<empresa_id>/…`; leitura só por URL assinada curta gerada por RPC que confere `sub_pode`; mesma regra de tipos e tamanhos do `block_dangerous_uploads_all_user_buckets`.

---

## 4. Diagrama de relações (resumo)

```
sub_empresas ─┬─< sub_membros >── auth.users
              ├─< sub_kyb_socios ─< sub_kyb_documentos
              ├─< sub_subcontas ─┬─< sub_subconta_documentos
              │                  └── sub_contas_provedor (opcional)
              ├─< sub_contas_provedor >── acquirers
              ├─< sub_cobrancas ─< sub_pix_recebidos ─┬─< sub_devolucoes
              │                                       └─< sub_med_infracoes ─< sub_med_defesas
              ├─< sub_envios >── sub_lotes ; sub_envios ─< sub_aprovacoes
              ├─< sub_lancamentos → sub_saldos
              ├─< sub_liquidacoes
              ├─< sub_split_regras ─< sub_split_destinos
              ├─< sub_credenciais ; sub_ips_liberados ; sub_api_logs ; sub_idempotencia
              ├─< sub_webhooks ─< sub_webhook_entregas >── sub_eventos
              └─< sub_auditoria ; sub_exportacoes ; support_tickets(empresa_id)
```

---

## 5. Pontos abertos

- Modelo de conta (`modo_conta`): define se `sub_contas_provedor` tem uma linha por empresa (e talvez por subconta) ou uma só. A tabela suporta os dois.
- Retenção de dados: prazo mínimo de guarda de registros de PLD e de contas encerradas [a confirmar com advogado; a Res. BCB 518 fala em 10 anos para a documentação de encerramento de contas pela instituição].
- Se o Lovable continuar regenerando `types.ts` e aplicando migrations, as tabelas `sub_*` precisam entrar como migrations normais (não SQL avulso como `deploy/banco/aplicado-2026-12-20.sql`).
