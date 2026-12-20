/**
 * Fixtures escritas à mão: o "mundo" da conta de vitrine (Ana Ribeiro) e das outras contas.
 * Cada entrada é `tabela: () => linhas`. Colunas que faltarem são completadas com nulo/zero/falso
 * a partir dos tipos (ver db.ts). Tabela que não está aqui usa as linhas geradas (generated/tables.json).
 * Para acrescentar: crie a função aqui (ou num arquivo ao lado) e registre em `handTables`.
 */
import type { Row } from "../db";
import { accountTables } from "./accounts";
import { salesTables } from "./sales";
import { catalogTables } from "./catalog";
import { growthTables } from "./growth";
import { integrationTables } from "./integrations";
import { engagementTables } from "./engagement";
import { memberTables } from "./members";
import { teamTables } from "./team";

export const handTables: Record<string, () => Row[]> = {
  ...accountTables,
  ...catalogTables,
  ...salesTables,
  ...growthTables,
  ...integrationTables,
  ...engagementTables,
  ...memberTables,
  ...teamTables,
};
