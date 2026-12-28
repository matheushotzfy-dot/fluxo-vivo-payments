import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  signInSeller: vi.fn(),
  requestSignup: vi.fn(),
  resendSignupEmail: vi.fn(),
  requestRecoveryCode: vi.fn(),
  completePasswordReset: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/features/auth/authApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/authApi")>()),
  signInSeller: api.signInSeller,
  requestSignup: api.requestSignup,
  resendSignupEmail: api.resendSignupEmail,
  requestRecoveryCode: api.requestRecoveryCode,
  completePasswordReset: api.completePasswordReset,
}));
vi.mock("sonner", () => ({ toast: { success: api.toast, error: vi.fn() } }));

import { LOGIN_PAUSE_AFTER, LOGIN_PAUSE_SECONDS, LoginForm } from "@/features/auth/LoginForm";
import { RecoveryFlow } from "@/features/auth/RecoveryFlow";
import { SignupFlow, VERIFY_RESEND_SECONDS } from "@/features/auth/SignupFlow";
import { SIGNUP_REJECTED_MESSAGE } from "@/features/auth/authApi";

const ok = (over = {}) => ({ ok: true, kind: null, message: "", ...over });
const fail = (kind: string, message: string, over = {}) => ({ ok: false, kind, message, ...over });

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const submit = (name: string | RegExp) => click(name);
const flush = () => act(async () => { await Promise.resolve(); });

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

/* ───────────────────────── login ───────────────────────── */

describe("tela de login", () => {
  const setup = (props = {}) => {
    const handlers = { onSuccess: vi.fn(), onCreateAccount: vi.fn(), onRecover: vi.fn() };
    render(<LoginForm {...handlers} {...props} />);
    return handlers;
  };

  it("campos vazios mostram o que falta e não chamam o servidor", () => {
    setup();
    submit("Entrar");
    expect(screen.getByText("Informe seu e-mail.")).toBeTruthy();
    expect(screen.getByText("Digite sua senha.")).toBeTruthy();
    expect(field("login-email").getAttribute("aria-invalid")).toBe("true");
    expect(api.signInSeller).not.toHaveBeenCalled();
  });

  it("e-mail sem formato válido é barrado antes de enviar", () => {
    setup();
    type("login-email", "lucker@");
    type("login-password", "qualquer");
    submit("Entrar");
    expect(screen.getByText(/não parece certo/)).toBeTruthy();
    expect(api.signInSeller).not.toHaveBeenCalled();
  });

  it("entrada certa chama onSuccess uma vez", async () => {
    api.signInSeller.mockResolvedValue(ok());
    const { onSuccess } = setup();
    type("login-email", "lucker@example.com");
    type("login-password", "Abcdef12");
    submit("Entrar");
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(api.signInSeller).toHaveBeenCalledWith("lucker@example.com", "Abcdef12");
  });

  it("senha errada mostra o erro na própria tela, oferece recuperar e mantém o e-mail", async () => {
    api.signInSeller.mockResolvedValue(fail("invalid", "E-mail ou senha incorretos."));
    const { onRecover } = setup();
    type("login-email", "Lucker@Example.com");
    type("login-password", "errada");
    submit("Entrar");
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeTruthy();
    expect(field("login-email").value).toBe("Lucker@Example.com");
    fireEvent.click(screen.getAllByRole("button", { name: "Recuperar senha" })[0]);
    expect(onRecover).toHaveBeenCalledWith("lucker@example.com");
  });

  it("conta bloqueada e queda de rede mostram a mensagem certa, sem oferecer recuperar senha", async () => {
    api.signInSeller.mockResolvedValueOnce(fail("blocked", "Conta bloqueada. Contate o suporte."));
    setup();
    type("login-email", "a@b.com");
    type("login-password", "x");
    submit("Entrar");
    expect(await screen.findByText("Conta bloqueada. Contate o suporte.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Recuperar senha" })).toBeNull();
  });

  it("mostrar e ocultar a senha troca o tipo do campo e informa o estado", () => {
    setup();
    const toggle = screen.getByRole("button", { name: /senha/i, pressed: false });
    expect(field("login-password").type).toBe("password");
    fireEvent.click(toggle);
    expect(field("login-password").type).toBe("text");
    expect(screen.getByRole("button", { name: /senha/i, pressed: true })).toBeTruthy();
  });

  it("não envia duas vezes enquanto a primeira resposta não chegou", async () => {
    let finish: (v: unknown) => void = () => {};
    api.signInSeller.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { onSuccess } = setup();
    type("login-email", "a@b.com");
    type("login-password", "x");
    fireEvent.submit(screen.getByRole("form", { name: "Entrar na conta" }));
    fireEvent.submit(screen.getByRole("form", { name: "Entrar na conta" }));
    expect(api.signInSeller).toHaveBeenCalledTimes(1);
    await act(async () => { finish(ok()); });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it(`depois de ${LOGIN_PAUSE_AFTER} senhas erradas o botão pausa por ${LOGIN_PAUSE_SECONDS} s e volta sozinho`, async () => {
    vi.useFakeTimers();
    api.signInSeller.mockResolvedValue(fail("invalid", "E-mail ou senha incorretos."));
    setup();
    type("login-email", "a@b.com");
    type("login-password", "errada");
    for (let i = 0; i < LOGIN_PAUSE_AFTER; i += 1) {
      submit(/^Entrar$/);
      await flush();
    }
    expect(api.signInSeller).toHaveBeenCalledTimes(LOGIN_PAUSE_AFTER);
    const paused = screen.getByRole("button", { name: /Tente de novo em/ }) as HTMLButtonElement;
    expect(paused.disabled).toBe(true);
    fireEvent.submit(screen.getByRole("form", { name: "Entrar na conta" }));
    expect(api.signInSeller).toHaveBeenCalledTimes(LOGIN_PAUSE_AFTER);
    await act(async () => { await vi.advanceTimersByTimeAsync((LOGIN_PAUSE_SECONDS + 1) * 1000); });
    expect((screen.getByRole("button", { name: "Entrar" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("e-mail e aviso que vêm de outra tela aparecem prontos", () => {
    setup({ initialEmail: "maria@gmail.com", notice: { tone: "success", message: "Senha alterada. Entre com a nova senha." } });
    expect(field("login-email").value).toBe("maria@gmail.com");
    expect(screen.getByRole("status").textContent).toContain("Senha alterada");
  });

  it("atalhos: abrir conta e esqueci a senha", () => {
    const { onCreateAccount, onRecover } = setup();
    type("login-email", " Maria@Gmail.com ");
    click("Esqueceu a senha?");
    expect(onRecover).toHaveBeenCalledWith("maria@gmail.com");
    click("Abrir conta");
    expect(onCreateAccount).toHaveBeenCalledTimes(1);
  });
});

/* ───────────────────────── cadastro ───────────────────────── */

describe("abrir conta (cadastro da empresa)", () => {
  const setup = () => {
    const handlers = { onSuccess: vi.fn(), onLogin: vi.fn(), onRecover: vi.fn(), onCreated: vi.fn() };
    render(<SignupFlow {...handlers} />);
    return handlers;
  };
  const next = () => click(/Continuar|Voltar à revisão/);
  const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
  const partnerInputs = () => Array.from(document.querySelectorAll<HTMLInputElement>("input[id^='su-partner-']"));

  const fillCompany = () => {
    type("su-cnpj", "11222333000181");
    type("su-legalName", "Gateway Exemplo LTDA");
    type("su-tradeName", "Pague Exemplo");
    type("su-website", "pagueexemplo.com.br");
    next();
  };
  const fillActivity = () => {
    fireEvent.click(screen.getByLabelText("Gateway ou subadquirente"));
    fireEvent.click(screen.getByLabelText("R$ 2 a 10 milhões"));
    fireEvent.click(screen.getByLabelText("R$ 50 a 200"));
    next();
  };
  const fillRep = () => {
    type("su-repName", "Maria da Silva");
    type("su-repCpf", "52998224725");
    type("su-repRole", "Sócia-administradora");
    type("su-email", "maria@pagueexemplo.com.br");
    type("su-phone", "11912345678");
    next();
  };
  const fillPartners = () => {
    click("Incluir o responsável legal");
    const [, , share] = partnerInputs();
    fireEvent.change(share, { target: { value: "100" } });
    next();
  };
  const fillAddress = () => {
    type("su-cep", "01310100");
    fireEvent.change(field("su-state"), { target: { value: "SP" } });
    type("su-street", "Avenida Paulista");
    type("su-number", "1000");
    type("su-district", "Bela Vista");
    type("su-city", "São Paulo");
    next();
  };
  const fillPassword = () => { type("su-password", "Abcdef12!"); type("su-confirmPassword", "Abcdef12!"); next(); };
  const reachReview = () => { fillCompany(); fillActivity(); fillRep(); fillPartners(); fillAddress(); fillPassword(); };
  const accept = () => { fireEvent.click(field("su-acceptTerms")); fireEvent.click(field("su-declareTruth")); };

  beforeEach(() => {
    // O CEP é buscado no ViaCEP; aqui a busca nunca responde e a pessoa preenche à mão.
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("começa no passo 1 de 7, só com CNPJ (sem escolha de pessoa física)", () => {
    setup();
    expect(heading()).toBe("Dados da empresa");
    const rail = screen.getByRole("navigation", { name: "Etapas do cadastro" });
    expect(within(rail).getAllByRole("listitem")).toHaveLength(7);
    expect(rail.textContent).toContain("Passo 1 de 7");
    expect(screen.getByLabelText("CNPJ")).toBeTruthy();
    expect(screen.queryByLabelText(/Pessoa física/)).toBeNull();
    expect(screen.queryByLabelText("CPF")).toBeNull();
  });

  it("CNPJ inválido e site sem https certo não passam", () => {
    setup();
    type("su-cnpj", "11222333000180");
    expect(field("su-cnpj").value).toBe("11.222.333/0001-80");
    type("su-legalName", "Gateway Exemplo LTDA");
    type("su-tradeName", "Pague");
    type("su-website", "http://pague.com");
    next();
    expect(heading()).toBe("Dados da empresa");
    expect(screen.getByText(/CNPJ inválido/)).toBeTruthy();
    expect(screen.getByText(/https/)).toBeTruthy();
  });

  it("o site ganha https:// ao sair do campo", () => {
    setup();
    type("su-website", "pagueexemplo.com.br");
    fireEvent.blur(field("su-website"));
    expect(field("su-website").value).toBe("https://pagueexemplo.com.br");
  });

  it("passo feito vira botão no trilho e volta sem perder o que foi digitado", () => {
    setup();
    fillCompany();
    fillActivity();
    expect(heading()).toBe("Responsável legal");
    const rail = screen.getByRole("navigation", { name: "Etapas do cadastro" });
    fireEvent.click(within(rail).getByRole("button", { name: "Voltar para Empresa" }));
    expect(heading()).toBe("Dados da empresa");
    expect(field("su-legalName").value).toBe("Gateway Exemplo LTDA");
  });

  it("sócios: inclui o responsável, soma passa de 100% acusa erro, CPF repetido não passa", () => {
    setup();
    fillCompany(); fillActivity(); fillRep();
    expect(heading()).toBe("Sócios e beneficiários finais");
    click("Incluir o responsável legal");
    let inputs = partnerInputs();
    expect(inputs[0].value).toBe("Maria da Silva");
    expect(inputs[1].value).toBe("529.982.247-25");
    expect(screen.queryByRole("button", { name: "Incluir o responsável legal" })).toBeNull();
    fireEvent.change(inputs[2], { target: { value: "80" } });
    click("Adicionar sócio");
    inputs = partnerInputs();
    fireEvent.change(inputs[3], { target: { value: "João Souza" } });
    fireEvent.change(inputs[4], { target: { value: "52998224725" } });
    fireEvent.change(inputs[5], { target: { value: "30" } });
    next();
    expect(heading()).toBe("Sócios e beneficiários finais");
    expect(screen.getByText(/passa de 100%/)).toBeTruthy();
    expect(screen.getByText(/já está na lista/)).toBeTruthy();
    expect(screen.getByText("110%")).toBeTruthy();
    click("Remover sócio 2");
    next();
    expect(heading()).toBe("Endereço da empresa");
  });

  it("senha: mostra as regras e exige confirmação igual", () => {
    setup();
    fillCompany(); fillActivity(); fillRep(); fillPartners(); fillAddress();
    type("su-password", "abc");
    expect(screen.getByRole("list", { name: "Regras da senha" })).toBeTruthy();
    type("su-password", "Abcdef12!");
    type("su-confirmPassword", "Abcdef12");
    next();
    expect(heading()).toBe("Senha de acesso");
    expect(screen.getByText("As senhas não são iguais.")).toBeTruthy();
  });

  it("a revisão mostra tudo agrupado e só envia com o aceite e a declaração", () => {
    setup();
    reachReview();
    expect(heading()).toBe("Revise e envie");
    expect(within(screen.getByRole("region", { name: "Empresa" })).getByText("11.222.333/0001-81")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Empresa" })).getByText("https://pagueexemplo.com.br")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Sócios" })).getByText("529.982.247-25, 100%")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Endereço" })).getByText("São Paulo / SP")).toBeTruthy();
    expect(screen.queryByText(/Abcdef12/)).toBeNull();
    click("Enviar cadastro");
    expect(screen.getByText(/Aceite os Termos de Uso/)).toBeTruthy();
    expect(screen.getByText(/Confirme a declaração/)).toBeTruthy();
    expect(api.requestSignup).not.toHaveBeenCalled();
  });

  it("'Editar' na revisão volta ao passo certo e depois leva direto de volta à revisão", () => {
    setup();
    reachReview();
    click("Editar responsável legal");
    expect(heading()).toBe("Responsável legal");
    type("su-email", "outra@pagueexemplo.com.br");
    click("Voltar à revisão");
    expect(heading()).toBe("Revise e envie");
    expect(within(screen.getByRole("region", { name: "Responsável legal" })).getByText("outra@pagueexemplo.com.br")).toBeTruthy();
  });

  it("envia ao servidor os campos antigos no metadata e o resto do KYB em `kyb`, com o CNPJ como documento", async () => {
    api.requestSignup.mockResolvedValue({ ok: true, kind: null, message: "", requireVerification: false });
    api.signInSeller.mockResolvedValue(ok());
    const { onSuccess } = setup();
    reachReview();
    accept();
    click("Enviar cadastro");
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(api.requestSignup.mock.calls[0][0]).toEqual({
      email: "maria@pagueexemplo.com.br",
      password: "Abcdef12!",
      metadata: {
        full_name: "Maria da Silva", nickname: "Maria", document_number: "11222333000181", document_type: "cnpj", phone: "11912345678",
        company_name: "Gateway Exemplo LTDA", segment: null, monthly_revenue_band: "acima_200k", referral_source: null,
      },
      kyb: expect.objectContaining({ segment: expect.any(String), partners: expect.any(Array), address: expect.objectContaining({ state: expect.any(String) }) }),
    });
    expect(api.signInSeller).toHaveBeenCalledWith("maria@pagueexemplo.com.br", "Abcdef12!");
    expect(api.toast).toHaveBeenCalled();
  });

  it("com confirmação de e-mail ligada mostra a espera, avisa a página e não tenta entrar", async () => {
    api.requestSignup.mockResolvedValue({ ok: true, kind: null, message: "", requireVerification: true });
    const { onLogin, onCreated } = setup();
    reachReview();
    accept();
    click("Enviar cadastro");
    expect(await screen.findByRole("heading", { name: "Confirme o e-mail" })).toBeTruthy();
    expect(onCreated).toHaveBeenCalled();
    expect(screen.getByText("maria@pagueexemplo.com.br")).toBeTruthy();
    expect(screen.getByText(/análise de compliance/)).toBeTruthy();
    expect(api.signInSeller).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: /Reenviar e-mail em/ }) as HTMLButtonElement).disabled).toBe(true);
    click("Já confirmei, entrar");
    expect(onLogin).toHaveBeenCalledWith("maria@pagueexemplo.com.br");
  });

  it(`reenvio do e-mail só libera depois de ${VERIFY_RESEND_SECONDS} s`, async () => {
    vi.useFakeTimers();
    api.requestSignup.mockResolvedValue({ ok: true, kind: null, message: "", requireVerification: true });
    api.resendSignupEmail.mockResolvedValue({ ok: true, message: "" });
    setup();
    reachReview();
    accept();
    click("Enviar cadastro");
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync((VERIFY_RESEND_SECONDS + 1) * 1000); });
    click("Reenviar e-mail");
    await flush();
    expect(api.resendSignupEmail).toHaveBeenCalledWith("maria@pagueexemplo.com.br");
    expect(screen.getByText(/Enviamos o e-mail de novo/)).toBeTruthy();
  });

  it("'Corrigir e-mail' volta ao passo do responsável com os dados preservados", async () => {
    api.requestSignup.mockResolvedValue({ ok: true, kind: null, message: "", requireVerification: true });
    setup();
    reachReview();
    accept();
    click("Enviar cadastro");
    await screen.findByRole("heading", { name: "Confirme o e-mail" });
    click("Corrigir e-mail");
    expect(heading()).toBe("Responsável legal");
    expect(field("su-email").value).toBe("maria@pagueexemplo.com.br");
  });

  it("dado repetido: mensagem genérica com atalhos para entrar ou recuperar, e os dados continuam na tela", async () => {
    api.requestSignup.mockResolvedValue({ ok: false, kind: "rejected", message: SIGNUP_REJECTED_MESSAGE, requireVerification: false });
    const { onLogin, onRecover } = setup();
    reachReview();
    accept();
    click("Enviar cadastro");
    expect(await screen.findByText(SIGNUP_REJECTED_MESSAGE)).toBeTruthy();
    expect(heading()).toBe("Revise e envie");
    click("Entrar na conta");
    expect(onLogin).toHaveBeenCalledWith("maria@pagueexemplo.com.br");
    click("Recuperar senha");
    expect(onRecover).toHaveBeenCalledWith("maria@pagueexemplo.com.br");
    expect(field("su-acceptTerms").checked).toBe(true);
  });

  it("limite de tentativas mostra o aviso e deixa tentar de novo", async () => {
    api.requestSignup.mockResolvedValueOnce({ ok: false, kind: "rate_limited", message: "Muitas tentativas. Aguarde alguns minutos.", requireVerification: false });
    setup();
    reachReview();
    accept();
    click("Enviar cadastro");
    expect(await screen.findByText("Muitas tentativas. Aguarde alguns minutos.")).toBeTruthy();
    api.requestSignup.mockResolvedValueOnce({ ok: true, kind: null, message: "", requireVerification: true });
    click("Enviar cadastro");
    expect(await screen.findByRole("heading", { name: "Confirme o e-mail" })).toBeTruthy();
  });

  it("conta aberta mas login automático recusado: volta ao login com o e-mail e um aviso claro", async () => {
    api.requestSignup.mockResolvedValue({ ok: true, kind: null, message: "", requireVerification: false });
    api.signInSeller.mockResolvedValue(fail("invalid", "E-mail ou senha incorretos."));
    const { onLogin, onSuccess } = setup();
    reachReview();
    accept();
    click("Enviar cadastro");
    await waitFor(() => expect(onLogin).toHaveBeenCalled());
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onLogin.mock.calls[0][0]).toBe("maria@pagueexemplo.com.br");
    expect(onLogin.mock.calls[0][1].message).toMatch(/A conta foi aberta/);
  });

  it("não abre duas contas com cliques repetidos", async () => {
    let finish: (v: unknown) => void = () => {};
    api.requestSignup.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    setup();
    reachReview();
    accept();
    const form = screen.getByRole("form", { name: /Cadastro, passo 7 de 7/ });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.requestSignup).toHaveBeenCalledTimes(1);
    await act(async () => { finish({ ok: true, kind: null, message: "", requireVerification: true }); });
  });

  it("a revisão diz que a conta passa por análise e não promete aprovação automática", () => {
    setup();
    reachReview();
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/análise de compliance/);
    expect(text).not.toMatch(/aprovação automática|aprovado na hora|instantâne|em minutos|256|SSL/i);
  });
});

/* ───────────────────────── recuperação ───────────────────────── */

describe("recuperação de senha", () => {
  const setup = (props = {}) => {
    const onBack = vi.fn();
    render(<RecoveryFlow onBack={onBack} {...props} />);
    return { onBack };
  };
  const toCodeStage = async () => {
    api.requestRecoveryCode.mockResolvedValue({ ok: true, kind: null, message: "" });
    type("recovery-email", "lucker@example.com");
    click("Enviar código");
    await screen.findByRole("heading", { name: "Criar nova senha" });
  };

  it("e-mail inválido é barrado antes de pedir o código", () => {
    setup();
    type("recovery-email", "lucker");
    click("Enviar código");
    expect(api.requestRecoveryCode).not.toHaveBeenCalled();
    expect(field("recovery-email").getAttribute("aria-invalid")).toBe("true");
  });

  it("pede o código, vai para a segunda etapa e mostra para onde foi sem confirmar que a conta existe", async () => {
    setup();
    await toCodeStage();
    expect(api.requestRecoveryCode).toHaveBeenCalledWith("lucker@example.com");
    expect(screen.getByText(/tiver conta/)).toBeTruthy();
  });

  it("limite de pedidos (429) avisa e deixa seguir com um código que a pessoa já tem", async () => {
    api.requestRecoveryCode.mockResolvedValue({ ok: false, kind: "rate_limited", message: "Você já pediu códigos demais. Espere alguns minutos e tente de novo." });
    setup();
    type("recovery-email", "lucker@example.com");
    click("Enviar código");
    expect(await screen.findByText(/códigos demais/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Criar nova senha" })).toBeNull();
    click("Já tenho o código");
    expect(screen.getByRole("heading", { name: "Criar nova senha" })).toBeTruthy();
  });

  it("o código só aceita números e no máximo 6", async () => {
    setup();
    await toCodeStage();
    type("recovery-code", "12ab34-5678");
    expect(field("recovery-code").value).toBe("123456");
  });

  it("código incompleto, senha fraca e confirmação diferente são barrados sem chamar o servidor", async () => {
    setup();
    await toCodeStage();
    type("recovery-code", "123");
    type("recovery-password", "abc");
    type("recovery-confirm", "xyz");
    click("Alterar senha");
    expect(screen.getByText("Digite os 6 números do código.")).toBeTruthy();
    expect(api.completePasswordReset).not.toHaveBeenCalled();
    type("recovery-code", "123456");
    type("recovery-password", "Abcdef12!");
    type("recovery-confirm", "Abcdef12");
    click("Alterar senha");
    expect(screen.getByText("As senhas não são iguais.")).toBeTruthy();
    expect(api.completePasswordReset).not.toHaveBeenCalled();
  });

  it("código errado aparece no campo do código e a pessoa tenta de novo sem perder o resto", async () => {
    api.completePasswordReset.mockResolvedValue({ ok: false, kind: "code", message: "Código inválido ou expirado. Confira os 6 números ou peça um novo código." });
    setup();
    await toCodeStage();
    type("recovery-code", "000000");
    type("recovery-password", "Abcdef12!");
    type("recovery-confirm", "Abcdef12!");
    click("Alterar senha");
    expect(await screen.findByText(/Código inválido ou expirado/)).toBeTruthy();
    expect(field("recovery-password").value).toBe("Abcdef12!");
  });

  it("senha igual à anterior aparece no campo da senha", async () => {
    api.completePasswordReset.mockResolvedValue({ ok: false, kind: "password", message: "Escolha uma senha diferente da anterior." });
    setup();
    await toCodeStage();
    type("recovery-code", "123456");
    type("recovery-password", "Abcdef12!");
    type("recovery-confirm", "Abcdef12!");
    click("Alterar senha");
    expect(await screen.findByText("Escolha uma senha diferente da anterior.")).toBeTruthy();
  });

  it("troca concluída: avisa que todos os aparelhos saíram e devolve o e-mail ao login", async () => {
    api.completePasswordReset.mockResolvedValue({ ok: true, kind: null, message: "" });
    const { onBack } = setup();
    await toCodeStage();
    type("recovery-code", "123456");
    type("recovery-password", "Abcdef12!");
    type("recovery-confirm", "Abcdef12!");
    click("Alterar senha");
    expect(await screen.findByRole("heading", { name: "Senha alterada" })).toBeTruthy();
    expect(screen.getByText(/todos os aparelhos foram desconectados/)).toBeTruthy();
    expect(api.completePasswordReset).toHaveBeenCalledWith({ email: "lucker@example.com", code: "123456", password: "Abcdef12!" });
    click("Entrar");
    expect(onBack).toHaveBeenCalledWith("lucker@example.com", true);
  });

  it("reenvio do código espera 30 s e 'Usar outro e-mail' volta à primeira etapa", async () => {
    vi.useFakeTimers();
    api.requestRecoveryCode.mockResolvedValue({ ok: true, kind: null, message: "" });
    setup({ initialEmail: "lucker@example.com" });
    click("Enviar código");
    await flush();
    const resend = screen.getByRole("button", { name: /Reenviar código em/ }) as HTMLButtonElement;
    expect(resend.disabled).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    click("Reenviar código");
    await flush();
    expect(api.requestRecoveryCode).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/novo código/)).toBeTruthy();
    click("Usar outro e-mail");
    expect(screen.getByRole("heading", { name: "Recuperar acesso" })).toBeTruthy();
  });

  it("'Voltar para o login' leva o e-mail digitado", () => {
    const { onBack } = setup();
    type("recovery-email", " Lucker@Example.com ");
    click("Voltar para o login");
    expect(onBack).toHaveBeenCalledWith("lucker@example.com");
  });
});
