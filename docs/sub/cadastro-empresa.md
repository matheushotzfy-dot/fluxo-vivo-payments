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

## O que o servidor grava hoje

A função `secure-signup` não foi alterada. Ela só aceita `email`, `password` e `metadata` com chaves de texto da lista antiga
(`full_name`, `nickname`, `document_number`, `document_type`, `phone`, `company_name`, `segment`, `monthly_revenue_band`, `referral_source`).
Chave fora da lista é descartada em silêncio; valor que não é texto (um objeto JSON, por exemplo) faz a função responder 400 e o cadastro falha. Por isso não dá para mandar os dados extras num JSON junto.

`buildKybSignupRequest` manda:

| Campo da função | Vem de |
|---|---|
| `email`, `password` | e-mail do responsável, senha |
| `full_name`, `nickname` | nome do responsável (apelido = primeiro nome) |
| `document_number`, `document_type` | CNPJ (`cnpj`) |
| `company_name` | razão social |
| `phone` | celular do responsável |
| `monthly_revenue_band` | `acima_200k` quando a faixa de volume é de R$ 500 mil para cima; nulo em "Até R$ 500 mil" (não cabe inteira numa faixa antiga) |
| `segment`, `referral_source` | nulos (as listas antigas são de infoproduto) |

## O que AINDA NÃO é gravado

Nome fantasia, site, segmento da gateway, faixa de volume exata, ticket médio, CPF e cargo do responsável, sócios (nome, CPF, %) e endereço.
Eles são conferidos na tela e aparecem na revisão, mas se perdem ao enviar. A revisão avisa: "Os dados de atividade, sócios e endereço são conferidos de novo com os documentos, na análise de compliance dentro do painel."

`kybPendingData(form)` (em `kybModel.ts`) já monta esses dados no formato que deve ir para o servidor.

## Para fechar (próxima etapa, servidor)

- Aceitar em `secure-signup` um campo `kyb` (objeto) com o formato de `kybPendingData`, validado no servidor, e gravar numa tabela própria (`company_kyb` ou a desenhada em `banco.md`), com CPFs criptografados como o `document_number_enc`.
- Recusar CPF (11 dígitos) no `secure-signup` da Sub: hoje a tela só manda CNPJ, mas a função ainda aceita CPF de quem chamar direto.
- Rascunho salvo ("dá para sair e voltar", da especificação), confirmação de e-mail e celular por código e 2FA no cadastro não foram feitos.
- Busca automática dos dados do CNPJ (razão social, situação cadastral) não foi feita: depende de escolher a fonte.
