# Abrir conta (cadastro da empresa): o que já é gravado e o que falta

20/12/2026. Tela: `/auth?mode=signup` (`src/features/auth/SignupFlow.tsx`, regras em `src/features/auth/kybModel.ts`, testes em `src/test/auth-kyb-model.test.ts` e `src/test/auth-flows.test.tsx`).

## Como ficou a tela

Sete passos num único formulário, conforme a seção 2 de `especificacao.md` (adaptada para o que dá para fazer sem mexer no servidor):

1. **Empresa**: CNPJ (só CNPJ; não existe mais a escolha "pessoa física"), razão social, nome fantasia, site da gateway (https; quem digita só o domínio ganha o `https://`).
2. **Atividade**: segmento, volume mensal esperado em Pix (faixas) e ticket médio (faixas).
3. **Responsável legal**: nome, CPF, cargo, e-mail corporativo (é o login) e celular.
4. **Sócios e beneficiários finais**: lista (1 a 10) com nome, CPF e participação em %; CPF repetido e soma acima de 100% são barrados; atalho "Incluir o responsável legal".
5. **Endereço**: CEP (preenche rua, bairro, cidade e estado pelo ViaCEP quando dá), logradouro, número, complemento, bairro, cidade, UF.
6. **Senha** (mesma regra do servidor: 8+ com maiúscula, minúscula e número).
7. **Revisão**: um bloco por passo com "Editar", aceite dos termos e declaração de veracidade/representação.

Depois de enviar, a tela diz que a conta passa por **análise de compliance** e que a produção só abre depois da aprovação. Nenhum texto promete aprovação automática ou prazo.

## O que o servidor grava (desde 28/12/2026)

Tudo. `buildKybSignupRequest` manda para `secure-signup`:

- `metadata` (texto): `full_name`, `nickname`, `document_number` (CNPJ), `document_type` (`cnpj`), `phone`, `company_name` (razão social) e os campos antigos nulos;
- `kyb` (objeto, formato de `kybPendingData`): nome fantasia, site, segmento, volume, ticket, CPF e cargo do responsável, sócios (nome, CPF, %) e endereço.

A função recusa (400) CPF no lugar de CNPJ, razão social vazia e `kyb` fora do formato (`supabase/functions/_shared/sub-kyb.ts`, testado em `auth-kyb-model.test.ts` com o mesmo objeto da tela). O `kyb` validado vai no metadado do usuário como `sub_kyb`; o banco (`handle_new_user` → `app_private.sub_bootstrap_signup`) cria:

| Tabela | O quê |
|---|---|
| `sub_companies` | razão social, fantasia, CNPJ (cifrado + mascarado), site, segmento, volume, ticket, responsável (CPF cifrado), endereço, número da conta (sequencial, 6 dígitos), situação `em_analise` |
| `sub_company_members` | o dono como Administrador (`is_owner`) |
| `sub_company_partners` | cada sócio (CPF cifrado + mascarado, participação) |
| `profiles` | endereço (o mesmo da empresa, para a aba Empresa) |
| `sub_audit_log` | "empresa.cadastrada" |

Depois de gravar, `sub_kyb` sai do metadado do usuário (o CPF dos sócios não fica em texto aberto no `auth.users`).
A função `secure-signup` só vale depois de publicada de novo (as edge functions do Lovable saem do ramo principal).

## Conta da empresa (`/perfil`)

- Topo: número da conta e situação da empresa.
- Aba Empresa: cartão "Dados da empresa" com tudo do cadastro e a lista de sócios (`get_my_sub_company`).
- Aba Verificação: "Documentos da empresa" com envio de verdade (contrato social, comprovante de endereço, política de PLD/FT, política de KYC dos sellers e o documento com foto de cada sócio) no bucket privado `kyc-documents`, pasta `kyb/<empresa>/`, registrado por `sub_register_kyb_document`. Só o Administrador da empresa envia, e só em análise/pendência. Documento com foto e selfie do responsável e o cartão CNPJ continuam no envio de baixo (`mark_kyc_submitted`).
- RPCs para editar durante a análise (ainda sem tela): `sub_update_company(jsonb)`, `sub_add_partner`, `sub_remove_partner`.

## Pendências

- Rascunho salvo ("dá para sair e voltar", da especificação), confirmação de e-mail e celular por código e 2FA no cadastro não foram feitos.
- Busca automática dos dados do CNPJ (razão social, situação cadastral) não foi feita: depende de escolher a fonte.
- Quem aprova a empresa (muda `sub_companies.status` para `ativa`) é o admin (outro agente).
