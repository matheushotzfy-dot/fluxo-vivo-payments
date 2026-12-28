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
