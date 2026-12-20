#!/usr/bin/env python3
"""Escolhe o que restaurar da exportação do Lovable.

Lê a lista de conteúdo do arquivo (saída de `pg_restore -l`) e escreve a lista filtrada que o `pg_restore -L` usa.

  --modo rascunho  tudo, menos o que não serve num banco de conferência (lixo de log, gatilhos de evento).
  --modo destino   só o que é da aplicação: esquemas public e app_private inteiros (estrutura, dados,
                   permissões, políticas, gatilhos), as políticas dos arquivos (storage.objects), os gatilhos
                   nossos em auth.users e as extensões. O que pertence aos serviços do Supabase (auth, storage,
                   realtime, cron, vault...) fica como o servidor novo criou.

Uso: pg_restore -l arquivo.backup | filtrar_toc.py --modo destino > destino.lista
"""
import argparse
import re
import sys

APP_SCHEMAS = ("public", "app_private")

# Tipos de entrada que o pg_dump escreve (com espaço no nome primeiro, para casar o mais longo).
DESCS = sorted([
    "ACCESS METHOD", "ACL", "AGGREGATE", "BLOB", "BLOBS", "BLOB METADATA", "CAST", "CHECK CONSTRAINT", "COLLATION",
    "COMMENT", "CONSTRAINT", "CONVERSION", "DATABASE", "DATABASE PROPERTIES", "DEFAULT", "DEFAULT ACL", "DOMAIN",
    "ENCODING", "EVENT TRIGGER", "EXTENSION", "FK CONSTRAINT", "FOREIGN DATA WRAPPER", "FOREIGN TABLE", "FUNCTION",
    "INDEX", "INDEX ATTACH", "LARGE OBJECT", "MATERIALIZED VIEW", "MATERIALIZED VIEW DATA", "OPERATOR",
    "OPERATOR CLASS", "OPERATOR FAMILY", "POLICY", "PROCEDURAL LANGUAGE", "PROCEDURE", "PUBLICATION",
    "PUBLICATION TABLE", "PUBLICATION TABLES IN SCHEMA", "ROW SECURITY", "RULE", "SCHEMA", "SEARCHPATH",
    "SECURITY LABEL", "SEQUENCE", "SEQUENCE OWNED BY", "SEQUENCE SET", "SERVER", "SHELL TYPE", "STATISTICS",
    "STATISTICS DATA", "STDSTRINGS", "SUBSCRIPTION", "SUBSCRIPTION TABLE", "TABLE", "TABLE ATTACH", "TABLE DATA",
    "TEXT SEARCH CONFIGURATION", "TEXT SEARCH DICTIONARY", "TEXT SEARCH PARSER", "TEXT SEARCH TEMPLATE",
    "TRANSFORM", "TRIGGER", "TYPE", "USER MAPPING", "VIEW",
], key=len, reverse=True)

LINE = re.compile(r"^(\d+); (\d+) (\d+) (.*)$")

# Tabelas de log que só fazem volume (centenas de MB em produção) e não fazem falta para conferir.
LIXO = {("net", "_http_response"), ("cron", "job_run_details")}


def parse(line):
    """Devolve (desc, esquema, resto) ou None para comentário/linha que não é entrada."""
    m = LINE.match(line)
    if not m:
        return None
    rest = m.group(4)
    for desc in DESCS:
        if rest.startswith(desc + " "):
            after = rest[len(desc) + 1:]
            schema, _, tag = after.partition(" ")
            return desc, schema, tag
    return "?", "?", rest


def keep_scratch(desc, schema, tag):
    if desc == "EVENT TRIGGER":
        return False
    if desc == "TABLE DATA" and (schema, tag.split(" ")[0]) in LIXO:
        return False
    return True


def keep_target(desc, schema, tag):
    if desc in ("ENCODING", "STDSTRINGS", "SEARCHPATH"):
        return True
    if desc == "EXTENSION":
        return True
    if schema in APP_SCHEMAS:
        return True
    if schema == "-":
        name = tag.split(" ")
        # "SCHEMA - app_private dono": o public já existe no servidor novo.
        if desc == "SCHEMA":
            return name[0] in APP_SCHEMAS and name[0] != "public"
        # "ACL - SCHEMA public dono": quem pode usar cada esquema.
        if desc == "ACL" and len(name) >= 2 and name[0] == "SCHEMA":
            return name[1] in APP_SCHEMAS
        return False
    # Regras de acesso aos arquivos (escritas por nós em cima das tabelas do serviço de storage).
    if desc == "POLICY" and schema == "storage":
        return tag.split(" ")[0] in ("objects", "buckets")
    # Gatilhos nossos em tabelas do login (criar perfil, entregar acesso ao confirmar o e-mail).
    if desc == "TRIGGER" and schema == "auth":
        return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--modo", choices=("rascunho", "destino"), required=True)
    args = ap.parse_args()
    keep = keep_scratch if args.modo == "rascunho" else keep_target
    kept = dropped = 0
    unknown = []
    by_kind = {}
    for raw in sys.stdin:
        line = raw.rstrip("\n")
        entry = parse(line)
        if entry is None:
            continue
        desc, schema, tag = entry
        if desc == "?":
            unknown.append(line)
            # No rascunho vai tudo; no destino, tipo desconhecido fica de fora e é avisado.
            if args.modo == "rascunho":
                print(line); kept += 1
            else:
                dropped += 1
            continue
        if keep(desc, schema, tag):
            print(line)
            kept += 1
            by_kind[desc] = by_kind.get(desc, 0) + 1
        else:
            dropped += 1
    resumo = ", ".join(f"{n} {d}" for d, n in sorted(by_kind.items(), key=lambda kv: -kv[1])[:8])
    print(f"[{args.modo}] {kept} entradas escolhidas, {dropped} deixadas de fora. Principais: {resumo}", file=sys.stderr)
    for line in unknown:
        print(f"[{args.modo}] AVISO: tipo de entrada desconhecido: {line}", file=sys.stderr)
    if kept == 0:
        print("Nenhuma entrada escolhida: o arquivo é mesmo uma exportação do banco?", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
