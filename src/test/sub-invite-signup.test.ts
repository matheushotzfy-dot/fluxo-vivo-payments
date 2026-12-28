import { describe, expect, it } from "vitest";
import { buildInviteSignupRequest, inviteSignupErrors } from "@/features/auth/InviteSignup";
import { inviteLink } from "@/features/sub/data/useTeam";

describe("acesso de convidado", () => {
  const ok = { name: "Fina Ceira", cpf: "111.444.777-35", phone: "(44) 91111-2222", email: " Fin@Empresa.com ", password: "Abcdef12" };
  it("confere nome, CPF, celular, e-mail e senha", () => {
    expect(inviteSignupErrors(ok)).toEqual({});
    expect(Object.keys(inviteSignupErrors({ ...ok, cpf: "111.444.777-36", password: "abc" })).sort()).toEqual(["cpf", "password"]);
  });
  it("manda pessoa com CPF e sem KYB (o servidor confere o convite pelo e-mail)", () => {
    const body = buildInviteSignupRequest(ok);
    expect(body.email).toBe("fin@empresa.com");
    expect(body.metadata).toMatchObject({ document_number: "11144477735", document_type: "cpf", company_name: null, full_name: "Fina Ceira" });
    expect(body.kyb).toBeUndefined();
  });
  it("link do convite leva ao modo convite com o e-mail", () => {
    expect(inviteLink("a+b@x.com")).toMatch(/\/auth\?mode=convite&email=a%2Bb%40x\.com$/);
  });
});
