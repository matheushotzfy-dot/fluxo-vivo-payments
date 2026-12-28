# CoinPag Sub — SQL aplicado no banco (projeto "sub gateway")

Cada arquivo em `deploy/banco/sub-<data>-*.sql` foi aplicado pela ferramenta `query_database` (papel `postgres`).
Nenhum dado foi apagado. As mudanças não viram migration do Lovable (aviso da ferramenta): se uma migration futura do
Lovable falhar por "objeto já existe", é por causa disto.

## Convenções combinadas entre os agentes

- Empresa = `public.sub_companies.id` (nas outras tabelas, `company_id`). Subconta = `public.sub_subaccounts.id` (`subaccount_id`; nulo = conta principal da empresa).
- Quem é de qual empresa: `app_private.sub_company_of(uid)`. Permissão: `app_private.sub_can(company, perm)`; em RPC, `app_private.sub_require(perm)` devolve a empresa ou levanta 42501.
- Papéis (`sub_company_members.role`): `admin`, `financeiro`, `operador`, `dev`, `leitura`. Permissões (`app_private.sub_role_permissions`): `ver`, `empresa`, `equipe`, `config`, `dev`, `subcontas`, `subcontas.bloquear`, `split`, `med`, `cobrar`, `envios`, `devolver`, `aprovar`, `relatorios`.
- Auditoria do cliente: `public.sub_audit_log` por `app_private.sub_audit(company, ação, tipo, id, detalhes)` (só inserção).
- Livro-razão e saldos são do banco 2 (`sub_ledger`, `sub_balances`, `app_private.sub_ledger_post`); cobranças/envios Pix, API, webhooks e parceira também (`sub_pix_*`, `sub_api_*`, `sub_webhook_*`, `sub_partner_*`).
- Modelo de conta: `sub_companies.account_mode` = `consolidada` (padrão: uma conta da Sub na parceira, razão interno por empresa e subconta) ou `individual`; `partner_account_id` fica para a conta própria na parceira.

## Arquivos

### `sub-2026-12-28-01-empresa-kyb.sql` (item 1: empresa e KYB)
- Infra que faltava nesta cópia: chave `field_v1` em `app_private.encryption_keys` (tabela do próprio banco, a mesma que `get_key` lê; estava vazia e todo `*_enc` saía nulo) e o gatilho `on_auth_user_created` em `auth.users` (não existia: cadastro não criava perfil).
- Tabelas: `sub_companies`, `sub_company_members`, `sub_company_partners`, `sub_kyb_documents`, `sub_audit_log` (RLS; cliente só lê, colunas cifradas fora do GRANT).
- Funções: `sub_encrypt`, `sub_fingerprint`, `sub_valid_doc`, `sub_company_of`, `sub_role_permissions`, `sub_can`, `sub_require`, `sub_audit`, `sub_bootstrap_signup`; `handle_new_user` (mesmo de antes + ON CONFLICT + empresa da Sub, sem derrubar o cadastro).
- RPCs (wrapper público): `get_my_sub_company()`, `sub_update_company(jsonb)`, `sub_add_partner(text,text,numeric)`, `sub_remove_partner(uuid)`, `sub_register_kyb_document(text,text,uuid,text)`.
- Storage: políticas novas no bucket `kyc-documents` para `kyb/<empresa>/<tipo>_<token>.<ext>` (enviar: Administrador da empresa em análise/pendência; ler: Administrador da empresa e admin da Sub).
- Conferido numa transação desfeita: cadastro com KYB cria empresa (conta 001001), dono, 2 sócios válidos (o inválido é ignorado), endereço; `sub_kyb` sai do metadado; outra conta não vê empresa nem sócios; cadastro sem metadado não quebra; CNPJ repetido continua recusado pelo índice do perfil.

## Banco 2 — dinheiro e API (`deploy/banco/sub-2026-12-28-b2-*.sql`)

Aplicado no banco do projeto "sub gateway" em 28/12/2026 pela ferramenta do Lovable (não vira migration do Lovable).

### Dinheiro e cobranças (`sub-2026-12-28-b2-01-dinheiro-cobrancas.sql`)

- **Modelo de conta:** hoje UMA conta da Sub na Efí (`sub_partner_accounts` com `company_id` nulo) e o razão interno diz de quem é cada centavo. A mesma tabela aceita uma linha por empresa (ou subconta) quando cada gateway tiver conta própria na parceira; `sub_pix_charges.partner_account_id` guarda em qual conta a cobrança nasceu. Ver o risco de conta-bolsão em `riscos-e-regras.md`.
- **`sub_ledger`** (livro-razão, só inserção; gatilho barra UPDATE/DELETE) e **`sub_balances`** (saldo por empresa, subconta, ambiente e balde: `disponivel`, `a_liberar`, `bloqueado_med`, `bloqueado_judicial`, `reserva`, `reservado_envio`; nunca negativo).
- **`app_private.sub_ledger_post(_company, _subaccount, _env, _bucket, _amount, _kind, _ref_type, _ref_id, _group, _key, _description, _e2e)`**: uma perna, idempotente pela `_key`, trava o saldo (`FOR UPDATE`), recusa saldo negativo (`saldo_insuficiente`). `app_private.sub_ledger_move(...)` move entre baldes (duas pernas). Usadas também pelo banco 1 (split, MED, liquidação).
- **`app_private.sub_fee_cents(_company, _op, _amount)`**: tarifa da Sub; hoje devolve 0 (o banco 1 troca quando criar as taxas).
- **`sub_events`** + `app_private.sub_emit_event(...)`: caixa de saída dos webhooks das gateways (deduplicada por `dedup_key`).
- **`sub_partner_events`**: aviso bruto da Efí gravado antes de processar (chave única por fato).
- **`sub_pix_charges`** (cobranças, valor e txid imutáveis, situação só anda para frente), **`sub_pix_received`** (Pix recebidos, únicos pelo e2e; sem cobrança conhecida = `sem_dono`, não credita ninguém), **`sub_pix_refunds`** (devoluções; o `id` mandado à Efí é o UUID sem hífens).
- Funções (todas `app_private`, SECURITY DEFINER, EXECUTE só `service_role`; as edge functions chamam pelos embrulhos `public.sub_svc_*`): `sub_pix_charge_open` → `sub_pix_charge_activated` (cria antes de chamar a Efí), `sub_pix_receive` (credita no razão, tarifa, split/liquidação do banco 1 se existirem, eventos `cobranca.paga` e `pix.recebido`), `sub_pix_charge_close` (cancelada/expirada), `sub_pix_charges_expire`, `sub_pix_refund_open` (debita ANTES de chamar a Efí) → `sub_pix_refund_result` (devolvida fecha; não realizada estorna).
- Painel: `public.sub_money_context(_perm, _env)` (empresa, papel, alçada; recusa produção para empresa não aprovada) e `public.sub_pix_charges_page(...)` (lista paginada com totais), só para `authenticated` com a permissão.
- RLS: o cliente só LÊ (`sub_can(company_id,'ver')`); `debtor_doc_enc` não tem GRANT de coluna; `sub_partner_*` sem acesso do cliente.
- Conferido numa transação desfeita (dono, outra empresa, anônimo): Pix creditado uma vez só (o repetido volta "repetido"), devolução idempotente pela chave, acima do devolvível recusada, devolução não realizada devolve o saldo, devolvida atualiza a cobrança, razão imutável, sem saldo negativo; outra empresa não vê nada nem devolve; anônimo sem acesso; o dono não chama `sub_svc_*`, não insere no razão nem lê o documento cifrado.

### `sub-2026-12-28-02-subcontas.sql` (item 2: subcontas)
- `sub_companies` ganhou `limit_per_tx_cents`, `limit_daily_cents`, `limit_nightly_cents` (nulo = a CoinPag Sub ainda não definiu).
- Tabelas: `sub_subaccounts` (documento e chave Pix cifrados + mascarados; status `analise|ativa|bloqueada|encerrada`; KYC `pendente|basico|aprovado|recusado` com pendências; bloqueio com escopo `envios|tudo`, origem `cliente|coinpag` e motivo; limites próprios; `split_rule_id`; `partner_account_id` para o modelo A) e `sub_subaccount_events` (histórico, só inserção). Gatilho impede trocar documento, tipo, empresa e ambiente.
- Saldo da subconta = `sub_balances` do banco 2 (Disponível = `disponivel`; A liberar = `a_liberar` + `reserva`; Bloqueado = `bloqueado_med` + `bloqueado_judicial` + `reservado_envio`). Volume de 30 dias = `sub_pix_received`.
- FKs compostas `(company_id, subaccount_id) → sub_subaccounts(company_id, id)` em `sub_ledger`, `sub_pix_charges`, `sub_pix_received`, `sub_pix_refunds` (subconta precisa ser da mesma empresa; nulo = conta principal).
- RPCs: `sub_list_subaccounts(_status, _search, _page, _page_size, _env)` (paginada, busca por nome/ID/ID externo/e-mail e por CPF/CNPJ exato via impressão digital, resumo e limites da empresa), `sub_get_subaccount(_id)` (com 10 últimas movimentações do razão e histórico), `sub_create_subaccount(jsonb)` (valida tudo de novo, blacklist global, documento e ID externo únicos, nasce "Em análise"), `sub_block_subaccount`, `sub_unblock_subaccount` (senha recente, motivo 10 a 300, bloqueio da CoinPag não sai pelo cliente), `sub_set_subaccount_limits` (senha recente, nunca acima do da empresa).
- Só service role / equipe da Sub (para o admin embrulhar): `app_private.sub_review_subaccount(_id, _kyc, _pendencias, _ativar, _nota)` e `app_private.sub_staff_block_subaccount(_id, _bloquear, _escopo, _motivo)`.
- Eventos de webhook (pelo `sub_emit_event` do banco 2): `subconta.criada`, `subconta.bloqueada`, `subconta.desbloqueada`, `subconta.ativada`.
- Conferido numa transação desfeita: dono cria (em análise, documento e chave mascarados), documento repetido e chave de outro CPF recusados, bloquear em análise recusado, depois de ativada bloqueia/desbloqueia, busca por CPF acha; outra empresa não vê nem mexe; anônimo sem acesso à função e à tabela.

### `sub-2026-12-28-03-equipe.sql` (item 6: equipe e permissões)
- Tabela `sub_company_invites` (e-mail, papel, alçada, `pendente|aceito|cancelado`, validade de 72 h; um convite aberto por e-mail e empresa; RLS: só quem tem `equipe` vê).
- Aceite: gatilhos `sub_on_auth_user_confirmed_ins/_upd` em `auth.users` (conta nova com o e-mail confirmado entra na equipe; nunca derrubam o cadastro) e `sub_accept_my_invites()` (quem já tinha conta entra ao abrir o painel; o `DashboardLayout` chama uma vez por carga).
- Cadastro de convidado: `secure-signup` aceita CPF só se `public.sub_signup_invite_allowed(email)` (só service role) disser que há convite pendente; tela `/auth?mode=convite&email=…` (`InviteSignup.tsx`).
- RPCs: `sub_list_team()` (membros com nome, e-mail, papel, alçada, 2FA verificado em `auth.mfa_factors`, último acesso; convites só para quem tem `equipe`; regra de aprovação), `sub_invite_member`, `sub_cancel_invite`, `sub_renew_invite`, `sub_update_member` (dono é sempre Administrador; alçada nunca acima da de quem muda, exceto o dono), `sub_set_member_active` (não desativa a si mesmo nem o único dono), `sub_set_approval_rule(_one_cents, _two_cents)` (sem tela ainda). Tudo que muda pede senha recente e grava `sub_audit_log`.
- Limitação: o e-mail do convite não sai sozinho (não há envio de e-mail próprio nesta cópia); a tela mostra o link do convite para copiar.
- Conferido numa transação desfeita: dono convida; convite repetido recusado; CPF liberado só para e-mail convidado; conta do convidado sem e-mail confirmado não entra; ao confirmar entra como Financeiro com a alçada; o Financeiro vê empresa, subcontas e equipe, mas não convida; dono não se desativa nem se rebaixa; desativado perde acesso a tudo.

### `sub-2026-12-28-04-configuracoes.sql` (item 7: configurações)
- `sub_companies` ganhou `night_start`, `night_end` (padrão 20:00 às 06:00), `night_limit_cents` (nulo = sem limite próprio; nunca acima de `limit_nightly_cents`, o contratado) e `notify_emails` (até 10).
- Tabelas: `sub_notification_prefs` (aviso por e-mail ligado/desligado por evento; catálogo em `app_private.sub_notify_catalog()`) e `sub_ip_allowlist` (cidr, nome, ambiente `producao|teste`, vale para `tudo|dinheiro`; até 20 por empresa; sem rede interna; índice GiST).
- Para o banco 2 (edge da API): `app_private.sub_ip_allowed(empresa, ambiente, ip, rota_de_dinheiro)` (só service role). Lista vazia: rota de dinheiro em produção recusada, o resto passa. Com lista: só IP dentro de uma faixa; faixa "dinheiro" vale só para rotas de dinheiro. O banco 2 lê também `night_start/night_end/night_limit_cents` ao validar envio.
- RPCs: `sub_get_settings()`, `sub_save_notifications(jsonb, text[])` (papel com `config`), `sub_set_night(text, text, bigint)` (`config`, senha recente), `sub_add_ip(text, text, text, text)` e `sub_remove_ip(uuid)` (`dev`, senha recente). Auditoria em tudo.
- Limitação: os e-mails de aviso não saem ainda (não há envio de e-mail próprio); a tela diz isso. Ambiente de teste (sandbox) continua "Em implantação" (é do banco 2).
- Conferido numa transação desfeita: avisos e e-mails gravados (repetidos juntados), noturno acima do contratado recusado, IP interno e lixo recusados, `sub_ip_allowed` nos casos de faixa, "só dinheiro", fora da lista e lista vazia; outra empresa não vê nem remove.

### Envios Pix e lotes (`sub-2026-12-28-b2-02-envios-lotes.sql`, banco 2 item 3)

- **`sub_pix_transfers`** (envio; `provider_id` = idEnvio da Efí = UUID sem hífens; destino cifrado em `dest_enc`, só a máscara sai para o navegador), **`sub_pix_batches`** + **`sub_pix_batch_items`** (lote, até 1.000 linhas), **`sub_pix_approvals`** (quem aprovou/recusou; uma decisão por pessoa).
- Dinheiro: criar reserva `disponivel → reservado_envio` (valor + tarifa, `envio_reservado`); concluir debita o reservado (`pix_enviado` e `tarifa`); falhar, recusar, cancelar ou a aprovação vencer (24 h) devolve ao disponível (`envio_estornado`). Saldo insuficiente recusa na criação.
- Regras (`app_private.sub_transfer_check`): empresa ativa (produção), subconta da empresa e sem bloqueio de envios, limites por transação, do dia (São Paulo) e noturno (20h–6h), o menor entre empresa e subconta. Alçada (`sub_required_approvals`): acima de `approval_one_cents` 1 aprovação, acima de `approval_two_cents` 2.
- Aprovação: `public.sub_pix_decide(_object 'envio'|'lote', _id, _decision 'aprovado'|'recusado', _comment)` — membro com `aprovar`, senha nos últimos 10 min (`assert_recent_auth`), quem criou não aprova, alçada do membro (`approval_limit_cents`, nulo = sem teto) cobre o valor, uma decisão por pessoa.
- Lote: `sub_pix_batch_create` (linhas já conferidas no servidor), `sub_pix_batch_confirm` (alçada pelo TOTAL), `sub_pix_batch_materialize` (um envio 'pronto' por linha; linha sem saldo/limite vira inválida), `sub_pix_batch_cancel`, `sub_pix_batch_refresh` (fecha quando nada mais está em andamento). Envio sai aos poucos pela varredura (até 40 por minuto, 150 ms entre um e outro).
- Painel: `public.sub_pix_transfers_page(_env, _filter, _search, _page, _page_size)` (com contagens, alçadas e limites) e `public.sub_pix_batches_list(_env, _limit)`.
- Edge (chave de serviço): `sub_svc_pix_transfer_open/claim/result/cancel`, `sub_svc_pix_approvals_expire`, `sub_svc_pix_batch_create/confirm/cancel`, `sub_svc_transfer_json`, `sub_svc_batch_json`.
- Conferido numa transação desfeita: reserva e conclusão batem com o razão (soma do razão = saldo), idempotência pela chave, claim não pega duas vezes, resultado final não muda, criador não aprova, alçada baixa recusada, sem senha recusada, mesma pessoa não aprova duas vezes, recusa devolve o valor, falha devolve o valor, limite diário, outra empresa não vê nem aprova, cliente não insere aprovação nem lê o destino cifrado; lote 2 válidas + 1 inválida → processado e fechado.

### `sub-2026-12-28-05-split.sql` (item 3: split)
- Tabelas: `sub_split_rules` (nome, `ativa|pausada`, revisão atual), `sub_split_revisions` (quem paga a tarifa: `dono|rateado|principal`; só inserção), `sub_split_destinations` (até 20 por revisão: `dona|principal|subconta`, `pct` com 2 casas ou `fixed_cents`; só inserção), `sub_split_executions` (uma por Pix recebido: valor, tarifa, partes, `executado|falhou` com o motivo). RLS: membro com `ver` lê.
- FKs compostas: `sub_subaccounts(company_id, split_rule_id)` e `sub_pix_charges(company_id, split_rule_id)` → `sub_split_rules(company_id, id)`.
- `app_private.sub_split_compute(valor, tarifa, pagador, destinos)` (IMMUTABLE): a mesma conta de `splitModel.ts`.
- `app_private.sub_split_on_received(_received_id)` (gancho chamado pelo banco 2 dentro do crédito do Pix): move o líquido de cada destino da dona para ele por `sub_ledger_post` (chaves `split:<recebido>:<n>:de|para`), tarifa "da principal" sem a principal como destino = principal devolve a tarifa à dona antes. Idempotente (uma execução por recebido). Nunca derruba o crédito do Pix: erro vira execução "falhou" e o valor fica com a dona.
- `app_private.sub_fee_cents` (do banco 2) agora lê `custom_user_fees` do dono da empresa, senão `fees` ("Taxa PIX", "Taxa Fixa PIX"; Pix enviado = "Taxa de Saque"); sem nada configurado = 0. `sub_my_fees()` dá o mesmo para o simulador.
- RPCs: `sub_list_split_rules(_env)`, `sub_save_split_rule(_rule, _name, _payer, _destinations, _env)` (cria ou faz a revisão seguinte; papel `split`, senha recente), `sub_set_split_rule_status(_rule, _active)` (senha recente), `sub_list_split_executions(_rule, _search, _page, _page_size, _env)` (paginada, com resumo do dia e quanto ficou na conta principal).
- Para o banco 2: ao criar a cobrança com regra, gravar `split_revision` = `current_revision` da regra e recusar regra pausada.
- Conferido numa transação desfeita: soma 95% recusada; regra criada e revisão 2; Pix de R$ 100,00 com tarifa 1% + R$ 0,10 (R$ 1,10) e regra 90/5/5 rateada: dona R$ 89,00, coprodutor R$ 4,95, principal R$ 4,95 (soma R$ 98,90); repetir o mesmo Pix e chamar o gancho de novo não divide duas vezes.

### API pública (`sub-2026-12-28-b2-03-api.sql`, banco 2 item 4)

- **`sub_api_credentials`** (por empresa e ambiente; `client_id` `cps_live_`/`cps_test_`; `secret_hash` = HMAC com o pepper `API_KEY_PEPPER`; segredo de assinatura cifrado; escopos só diminuem, revogada não volta, validade não aumenta — gatilho `sub_api_credentials_guard`; cliente com `dev` lê só as colunas sem segredo), **`sub_api_tokens`** (token opaco por hash, 1 h), **`sub_api_idempotency`** (24 h; 5XX não fica guardado), **`sub_api_nonces`** (assinatura usada, 10 min), **`sub_api_logs`** (corpos mascarados, 30 dias; leitura com `dev`).
- RPCs do painel: `public.sub_api_credential_create(...)` (papel `dev`, senha recente, produção só com empresa aprovada, até 10 por ambiente), `public.sub_api_credential_set(_id, _status)` (pausar/reativar/revogar com senha; revogar apaga os tokens), `public.sub_api_logs_page(...)`.
- Edge (chave de serviço): `sub_svc_api_credential_lookup`, `sub_svc_api_token_lookup`, `sub_svc_api_idem_begin/finish`, `sub_svc_api_cleanup`, `sub_svc_sandbox_seed` (R$ 100.000,00 fictícios uma vez no teste), `sub_svc_ledger_page` (extrato), `sub_svc_ip_allowed` (usa `app_private.sub_ip_allowed` do banco 1: produção + dinheiro sem IP liberado = recusado).
- Conferido numa transação desfeita: produção recusada para empresa em análise, escopo inventado descartado, dono não lê hash nem muda credencial direto, outra empresa não vê nem revoga, token some ao revogar, idempotência novo/andamento/conflito/repetido, IP (teste sem lista passa; produção sem lista só passa consulta; IP inválido recusado), sandbox credita uma vez, logs com resumo.

### `sub-2026-12-28-06-med.sql` (item 4: MED da Sub)
- Bucket privado novo `sub-med` (10 MB, PDF/JPEG/PNG). Envio só em `<empresa>/<infração>/<token>_<nome>.<pdf|jpg|jpeg|png>`, por quem tem `med`, com a infração aberta ou em defesa; leitura por quem tem `med` e pelo admin da Sub.
- Tabelas: `sub_med_infractions` (ligada a `sub_pix_received` e `sub_pix_charges`; valor, bloqueado, devolvido, motivo, `aberta|defesa|aceita|rejeitada|cancelada`, prazo da parceira e da Sub = 24 h antes, dados da parceira; único por ambiente + id da parceira), `sub_med_defenses` (versões: texto e anexos), `sub_med_events` (histórico, só inserção). RLS: membro com `ver` lê; colunas de dados da parceira fora do GRANT.
- Para o banco 2 (webhook da parceira; só service role): `app_private.sub_med_open(_env, _id_parceira, _e2e, _valor, _motivo, _prazo, _protocolo, _dados)` (idempotente; prende o que houver no disponível da dona com `sub_ledger_move` disponivel→bloqueado_med; marca o Pix recebido como `em_med`; evento `med.aberta`) e `app_private.sub_med_decide(_env, _id_parceira, 'aceita'|'rejeitada'|'cancelada', _devolvido, _status_parceira)` (aceita: tira o devolvido de bloqueado_med com `devolucao_med` e solta o resto; rejeitada/cancelada: solta tudo; evento `med.decidida`). O envio da defesa à parceira (só texto pela API) e dos anexos por chamado fica com o banco 2 (`sub_med_defenses.forwarded_at`/`files_forwarded_at`).
- RPCs: `sub_list_med(_env, _limit)` (até 500, com a taxa de MED de 30 dias = infrações ÷ Pix recebidos) e `sub_submit_med_defense(_id, _texto, _anexos)` (papel `med`; 50 a 4000 caracteres na primeira, complemento depois; até 5 anexos por infração; confere que cada arquivo existe na pasta certa; antes do prazo da Sub).
- `sub_subaccount_json` passou a contar MED aberta por subconta.
- Tela: as disputas antigas (`disputes_seller`) continuam aparecendo junto e com defesa só em texto.
- Conferido numa transação desfeita: Pix de R$ 100,00, MED de R$ 60,00 bloqueia R$ 60,00 (disponível R$ 40,00); abrir de novo = repetido; anexo em pasta de outra infração recusado pela política; defesa curta recusada; defesa com 1 anexo aceita; decisão "aceita" devolve R$ 60,00; defesa depois de decidida recusada.

### `sub-2026-12-28-07-liquidacao.sql` (item 5: liquidação)
- Regras: `sub_companies.settlement_days` (D+N), `reserve_pct` e `reserve_days` (padrão 0 = tudo cai na hora, como hoje) e as mesmas colunas, opcionais, em `sub_subaccounts`. Quem define é a CoinPag Sub (sem tela de cliente; o admin edita).
- Tabela `sub_settlements` (agenda: conta, Pix recebido, balde `a_liberar|reserva`, motivo `prazo_cliente|reserva|retencao_cautelar`, valor, quando libera, `prevista|liberada|retida|usada_med|cancelada`).
- Gancho do banco 2 `app_private.sub_settlement_on_received(_received_id)`: depois do crédito e do split, para cada conta que ficou com dinheiro do Pix, move a reserva (disponivel→reserva, `reserva_retida`) e, com prazo, o resto (disponivel→a_liberar, `liquidacao`) e grava a agenda. Idempotente, nunca derruba o crédito.
- `app_private.sub_release_due_settlements(_limit)` no pg_cron `sub-release-settlements` (de 5 em 5 min): solta o que venceu para o disponível (`liquidacao` / `reserva_liberada`, chave `settle_release:<item>`).
- `app_private.sub_med_open` (item 4) passou a prender também o que ainda está a liberar daquele Pix quando o disponível não cobre (itens viram `usada_med`, com divisão do item quando é parcial).
- Equipe da Sub (service role, para o admin embrulhar): `app_private.sub_staff_hold_settlement(_id, _reter, _motivo)` (retenção cautelar, sem data).
- RPC: `sub_list_settlements(_env, _limit)` (o que está por liberar + o que saiu nos últimos 90 dias, até 5.000 itens, e a regra da empresa). A tela `/liquidacao` (via `useAgenda` em `useSubMoney.ts`) lê daqui.
- Conferido numa transação desfeita: com D+2 e reserva de 10% por 30 dias, Pix de R$ 100,00 e R$ 50,00 viram R$ 135,00 a liberar e R$ 15,00 de reserva (disponível 0); MED de R$ 95,00 prende R$ 90,00 a liberar + R$ 5,00 da reserva do mesmo Pix; vencidos, o job solta R$ 55,00 para o disponível.

### `sub-2026-12-28-08-relatorios.sql` (item 8: relatórios)
- Tabela `sub_report_jobs` (fila e histórico: quem pediu, tipo `extrato|cobrancas|envios|med|tarifas|subcontas`, período, escopo `todas|principal|subconta`, situação `gerando|pronto|falhou`, linhas, tamanho, validade de 7 dias). RLS: membro com `relatorios` lê; escrita só pelas RPCs.
- O arquivo não fica guardado: o navegador lê as linhas pelo banco em páginas de até 1000 (`sub_report_rows`), monta o CSV e avisa o fim (`sub_finish_report`). "Baixar" de novo remonta com os dados de agora. Assim não existe link de arquivo para vazar nem bucket a limpar. Só CSV (PDF/OFX desligados na tela).
- RPCs (papel `relatorios`, que admin, financeiro, operador e leitura têm): `sub_list_reports(_env)` (últimos 50), `sub_request_report(_tipo, _de, _ate, _escopo, _subconta, _env)` (até 366 dias, até 30 pedidos por hora por empresa, auditoria `relatorio.pedido`), `sub_report_rows(_job, _page, _page_size)` (cabeçalho, linhas, total, `has_more`, `money_columns` em centavos; documentos e chaves sempre mascarados), `sub_finish_report(_job, _ok, _linhas, _tamanho, _erro)`. `sub_report_json` também devolve `scope_kind` e `subaccount_id` (para "Gerar de novo").
- `sub_report_overview(_dias, _env)` (papel `ver`, até 90 dias): por dia em São Paulo, entradas (Pix recebidos com dono), quantidade, saídas (envios concluídos) e tarifas (lançamentos `tarifa`/`tarifa_estorno`), mais as 10 subcontas que mais receberam em 30 dias e o total de subcontas.
- O CSV usa `;`, vírgula decimal e aspas; texto que começa com `= + - @` ganha um apóstrofo para o Excel não executar fórmula (`csvCell` em `useReports.ts`, testado).
- Conferido numa transação desfeita: Pix de R$ 100,00 numa subconta aparece no extrato (entrada 10000, saldo após 10000, e2e), nas cobranças filtradas pela subconta e no saldo por subconta (documento mascarado); concluir marca pronto; o resumo do dia traz R$ 100,00 / 1 Pix e a subconta no topo; outra empresa recebe "relatório não encontrado" e lista vazia.

### Webhooks do cliente (`sub-2026-12-28-b2-04-webhooks.sql`, banco 2 item 6)

- Reaproveita o que já existia: endpoints em `webhook_configs`, fila em `webhook_deliveries`, worker `webhook-dispatcher` (assinatura `X-CoinPag-Signature`, 5 tentativas, proteção contra rede interna). Nenhuma tabela nova.
- Colunas novas (nada apagado): `webhook_configs.sub_environments text[]` (padrão `{producao}`; só `producao`/`teste`), `webhook_deliveries.sub_event_id` (+ índice único por endpoint e evento), `sub_events.fanned_at`. A view `webhook_configs_safe` ganhou `sub_environments` no fim.
- `app_private.sub_webhook_payload`, `app_private.sub_webhook_fanout(evento)`, gatilho `sub_events_fanout` (AFTER INSERT; erro vira aviso e nunca desfaz o lançamento), `app_private.sub_webhook_fanout_pending` + `public.sub_svc_webhook_fanout_pending` (só service_role, chamada pela varredura).
- `app_private.enqueue_test_webhook` (mesma assinatura e permissões) passou a aceitar os 22 eventos da Sub, no formato da Sub.
- Worker: cabeçalho novo `X-CoinPag-Environment` quando o evento é da Sub.
- Conferido numa transação desfeita: admin da empresa recebe; financeiro (sem `dev`) e outra empresa não; filtro de evento e de ambiente; pausado não recebe; redistribuir não duplica; evento repetido (mesma chave) não gera nada; teste da Sub e o antigo funcionam; evento inventado e endpoint de outra pessoa recusados; ambiente inválido ou vazio recusado.
