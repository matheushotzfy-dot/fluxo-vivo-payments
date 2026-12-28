-- CoinPag Sub, rodada final, item 3e: o CNPJ não fica mais em texto aberto no metadado do login.
--
-- Conferido no banco: em `sub_companies` o CNPJ é cifrado de fato (`cnpj_enc`, pgp_sym AES-256 com a chave field_v1,
-- que agora mora no Vault) e só sobram a impressão digital (HMAC, para achar repetido) e a máscara; em `profiles` o
-- gatilho `profiles_document_encrypt_tg` cifra e zera `document_number`. MAS o cadastro (`secure-signup`) manda o
-- documento no metadado da conta (`auth.users.raw_user_meta_data->document_number`) e ele ficava lá aberto para
-- sempre (o `handle_new_user` só tirava o `sub_kyb`). Conferido numa transação desfeita: depois do cadastro,
-- `meta_tem_doc = true`.
--
-- Agora o `handle_new_user` (mesmo corpo de antes) tira também `document_number` do metadado, depois de o perfil e a
-- empresa terem gravado a versão cifrada. Nada lê esse campo depois do cadastro (procurado no código das funções e
-- do painel e em todas as funções do banco: só o `handle_new_user` lê `raw_user_meta_data`). Hoje não há nenhuma
-- conta no banco, então não há linha antiga para limpar.

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _doc_type text := COALESCE(NEW.raw_user_meta_data->>'document_type', 'cpf');
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name, nickname, document_number, document_type, phone)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'nickname', ''),
    COALESCE(NEW.raw_user_meta_data->>'document_number', NULL),
    _doc_type,
    COALESCE(NEW.raw_user_meta_data->>'phone', NULL)
  )
  ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.seller_signup_info (user_id, company_name, business_segment, monthly_revenue_band, referral_source)
  VALUES (
    NEW.id,
    CASE WHEN _doc_type = 'cnpj' THEN app_private.signup_company_name(NEW.raw_user_meta_data->>'company_name') END,
    app_private.signup_choice(NEW.raw_user_meta_data->>'segment',
      ARRAY['infoproduto','mentoria','comunidade','ebook','software','servico','fisico','outro']),
    app_private.signup_choice(NEW.raw_user_meta_data->>'monthly_revenue_band',
      ARRAY['ate_10k','10k_50k','50k_200k','acima_200k']),
    app_private.signup_choice(NEW.raw_user_meta_data->>'referral_source',
      ARRAY['instagram','indicacao','youtube','pesquisa','tiktok','outro'])
  )
  ON CONFLICT (user_id) DO NOTHING;

  -- CoinPag Sub: empresa, dono como membro e sócios (CNPJ); dados do KYB saem do metadado depois de gravados.
  -- Nunca derruba o cadastro: se a parte da Sub falhar, a conta nasce sem empresa e o erro vai para o log do banco.
  BEGIN
    PERFORM app_private.sub_bootstrap_signup(NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data, '{}'::jsonb));
  EXCEPTION WHEN others THEN
    RAISE WARNING 'handle_new_user: empresa da Sub não criada (%)', SQLERRM;
  END;
  -- O documento (CPF/CNPJ) e o KYB já foram gravados cifrados no perfil e na empresa: não ficam abertos no metadado.
  IF NEW.raw_user_meta_data ?| ARRAY['sub_kyb', 'document_number'] THEN
    UPDATE auth.users SET raw_user_meta_data = raw_user_meta_data - 'sub_kyb' - 'document_number' WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$function$;
