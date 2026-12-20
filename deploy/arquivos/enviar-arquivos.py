#!/usr/bin/env python3
"""Arquivos (imagens de produto, banners, documentos, vídeos de aula) entre o Lovable e este servidor.

A exportação do banco NÃO traz os arquivos, só a lista deles. Este script usa essa lista (guardada no banco de
rascunho que o restaurar.sh cria) para saber o que precisa existir aqui.

  enviar-arquivos.py --baixar-publicos   baixa do backend antigo o que é público (imagens de produto, banners,
                                         capas). Não precisa de senha nenhuma.
  enviar-arquivos.py                     envia para este servidor tudo o que estiver na pasta de importação e
                                         confere contra a lista. Pode rodar várias vezes: só envia o que falta.
  enviar-arquivos.py --conferir          só confere, sem enviar.
  enviar-arquivos.py --espelhar PASTA    o caminho inverso, para backup: copia os arquivos deste servidor para
                                         PASTA (só o que mudou).

Pasta de importação: /opt/coinpag/importacao/arquivos/<bucket>/<caminho do arquivo>
Os buckets privados (documentos de verificação, vídeos de aula) você baixa no Lovable (More → Storage) e põe
nessa pasta; se a estrutura de pastas vier diferente, o script acha o arquivo pelo nome quando ele é único.

Rode como root no servidor (lê as chaves de /opt/coinpag/supabase/.env; nada é impresso).
"""
import argparse
import http.client
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE_DIR = os.environ.get("BASE_DIR", "/opt/coinpag")
SUPA = os.environ.get("SUPA", os.path.join(BASE_DIR, "supabase"))
RASCUNHO = os.environ.get("RASCUNHO", "lovable_export")
ANTIGO_API = os.environ.get("ANTIGO_API", "https://glccldyjevnmoogakqxw.supabase.co").rstrip("/")
API_LOCAL = os.environ.get("API_LOCAL", "http://127.0.0.1:8000").rstrip("/")


def falha(msg):
    print(f"ERRO: {msg}", file=sys.stderr)
    sys.exit(1)


def ler_env(nome, arquivo=None):
    arquivo = arquivo or os.path.join(SUPA, ".env")
    valor = ""
    try:
        for linha in open(arquivo, encoding="utf-8"):
            if linha.startswith(nome + "="):
                valor = linha[len(nome) + 1:].rstrip("\r\n")
    except FileNotFoundError:
        falha(f"não achei {arquivo}. O Supabase está instalado? (ou defina BASE_DIR)")
    if len(valor) >= 2 and valor[0] == valor[-1] == "'":
        valor = valor[1:-1]
    return valor


def consulta(sql, banco):
    env = dict(os.environ)
    env.setdefault("PGHOST", "127.0.0.1")
    env.setdefault("PGPORT", "54322")
    env.setdefault("PGUSER", "supabase_admin")
    if not env.get("PGPASSWORD"):
        env["PGPASSWORD"] = ler_env("POSTGRES_PASSWORD")
    env["PGDATABASE"] = banco
    env["PGCONNECT_TIMEOUT"] = "10"
    r = subprocess.run(["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", sql], env=env, capture_output=True, text=True)
    if r.returncode != 0:
        falha(f"consulta ao banco {banco} falhou: {r.stderr.strip()[:300]}")
    return json.loads(r.stdout.strip() or "[]") or []


BANCO = os.environ.get("PGDATABASE", "postgres")

LISTA = """SELECT coalesce(json_agg(json_build_object('bucket', o.bucket_id, 'nome', o.name, 'tipo', o.metadata ->> 'mimetype',
  'tamanho', (o.metadata ->> 'size')::bigint, 'publico', coalesce(b.public, false)) ORDER BY o.bucket_id, o.name), '[]')
FROM storage.objects o JOIN storage.buckets b ON b.id = o.bucket_id
WHERE o.name IS NOT NULL AND o.name NOT LIKE '%/.emptyFolderPlaceholder'
  -- versões apagadas ou arquivadas não são arquivos (as colunas só existem nas versões novas do serviço)
  AND (to_jsonb(o) ->> 'is_delete_marker') IS DISTINCT FROM 'true' AND (to_jsonb(o) ->> 'archived_at') IS NULL"""


def esperados():
    existe = consulta(f"SELECT json_agg(1) FROM pg_database WHERE datname = '{RASCUNHO}'", BANCO)
    if not existe:
        falha(f"o banco de rascunho \"{RASCUNHO}\" não existe. Rode antes deploy/banco/restaurar.sh (é dele que sai a lista de arquivos).")
    return consulta(LISTA, RASCUNHO)


def no_servidor():
    return {(o["bucket"], o["nome"]): o for o in consulta(LISTA, BANCO)}


def caminho_seguro(raiz, bucket, nome):
    destino = os.path.realpath(os.path.join(raiz, bucket, *nome.split("/")))
    if not destino.startswith(os.path.realpath(raiz) + os.sep):
        falha(f"nome de arquivo fora da pasta: {bucket}/{nome}")
    return destino


def indexar(raiz):
    indice = {}
    if not os.path.isdir(raiz):
        return indice
    for bucket in os.listdir(raiz):
        pasta = os.path.join(raiz, bucket)
        if not os.path.isdir(pasta):
            continue
        nomes = indice.setdefault(bucket, {})
        for atual, _dirs, arquivos in os.walk(pasta):
            for a in arquivos:
                nomes.setdefault(a, []).append(os.path.join(atual, a))
    return indice


def achar_local(raiz, bucket, nome, indice):
    exato = caminho_seguro(raiz, bucket, nome)
    if os.path.isfile(exato):
        return exato
    # Estrutura de pastas diferente: vale o nome do arquivo, se ele for único dentro do bucket.
    candidatos = indice.get(bucket, {}).get(os.path.basename(nome), [])
    return candidatos[0] if len(candidatos) == 1 else None


def url_objeto(base, bucket, nome, publico=False):
    meio = "/storage/v1/object/public/" if publico else "/storage/v1/object/"
    return base + meio + urllib.parse.quote(bucket, safe="") + "/" + urllib.parse.quote(nome, safe="/")


def humano(n):
    for u in ("B", "KB", "MB", "GB"):
        if n < 1024 or u == "GB":
            return f"{n:.0f} {u}" if u == "B" else f"{n:.1f} {u}"
        n /= 1024


def baixar(url, destino, cabecalhos=None):
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    req = urllib.request.Request(url, headers=cabecalhos or {})
    parcial = destino + ".parcial"
    with urllib.request.urlopen(req, timeout=120) as resp, open(parcial, "wb") as saida:
        shutil.copyfileobj(resp, saida, 1024 * 1024)
    os.replace(parcial, destino)
    return os.path.getsize(destino)


def baixar_publicos(raiz):
    lista = esperados()
    itens = [o for o in lista if o["publico"]]
    host = urllib.parse.urlsplit(ANTIGO_API).hostname or ""
    if not (ANTIGO_API.startswith("https://") or host in ("127.0.0.1", "localhost")):
        falha("ANTIGO_API precisa ser https.")
    ok = ja = erro = 0
    for o in itens:
        destino = caminho_seguro(raiz, o["bucket"], o["nome"])
        if os.path.isfile(destino) and (o["tamanho"] is None or os.path.getsize(destino) == o["tamanho"]):
            ja += 1
            continue
        try:
            tam = baixar(url_objeto(ANTIGO_API, o["bucket"], o["nome"], publico=True), destino)
            if o["tamanho"] is not None and tam != o["tamanho"]:
                print(f"  tamanho diferente do esperado: {o['bucket']}/{o['nome']} ({tam} em vez de {o['tamanho']})")
                erro += 1
            else:
                ok += 1
        except (urllib.error.URLError, OSError) as e:
            print(f"  não baixou: {o['bucket']}/{o['nome']} ({e})")
            erro += 1
    print(f"Públicos: {ok} baixados, {ja} já estavam na pasta, {erro} com problema (de {len(itens)}).")
    privados = {}
    for o in lista:
        if not o["publico"]:
            privados[o["bucket"]] = privados.get(o["bucket"], 0) + 1
    if privados:
        resumo = ", ".join(f"{b} ({n})" for b, n in sorted(privados.items()))
        print(f"Faltam os buckets privados, que só saem pelo painel do Lovable (More → Storage): {resumo}.")
        print(f"Ponha cada um em {raiz}/<nome do bucket>/ e rode este script sem opções.")
    return 1 if erro else 0


def enviar_um(chave, origem, o):
    alvo = urllib.parse.urlsplit(url_objeto(API_LOCAL, o["bucket"], o["nome"]))
    classe = http.client.HTTPSConnection if alvo.scheme == "https" else http.client.HTTPConnection
    con = classe(alvo.netloc, timeout=1800)
    try:
        with open(origem, "rb") as corpo:
            con.request("POST", alvo.path, body=corpo, headers={
                "Authorization": f"Bearer {chave}", "apikey": chave, "x-upsert": "true",
                "Content-Type": o["tipo"] or "application/octet-stream",
                "Content-Length": str(os.path.getsize(origem)), "cache-control": "3600",
            })
            resp = con.getresponse()
            texto = resp.read(400).decode("utf-8", "replace")
        if resp.status not in (200, 201):
            return f"o servidor respondeu {resp.status}: {texto[:200]}"
        return None
    except OSError as e:
        return str(e)
    finally:
        con.close()


def enviar(raiz, so_conferir, reenviar):
    lista = esperados()
    atual = no_servidor()
    indice = indexar(raiz)
    chave = ler_env("SERVICE_ROLE_KEY")
    if not so_conferir and not chave:
        falha(f"SERVICE_ROLE_KEY não está em {SUPA}/.env.")
    enviados = ja = 0
    faltam, erros = [], []
    for o in lista:
        tem = atual.get((o["bucket"], o["nome"]))
        if tem and not reenviar and (o["tamanho"] is None or tem["tamanho"] == o["tamanho"]):
            ja += 1
            continue
        origem = achar_local(raiz, o["bucket"], o["nome"], indice)
        if not origem:
            faltam.append(f"{o['bucket']}/{o['nome']}")
            continue
        if o["tamanho"] is not None and os.path.getsize(origem) != o["tamanho"]:
            erros.append(f"{o['bucket']}/{o['nome']}: o arquivo da pasta tem {os.path.getsize(origem)} bytes e a lista diz {o['tamanho']}")
            continue
        if so_conferir:
            faltam.append(f"{o['bucket']}/{o['nome']} (está na pasta, falta enviar)")
            continue
        problema = enviar_um(chave, origem, o)
        if problema:
            erros.append(f"{o['bucket']}/{o['nome']}: {problema}")
        else:
            enviados += 1
            if o["tamanho"] and o["tamanho"] > 20 * 1024 * 1024:
                print(f"  enviado: {o['bucket']}/{o['nome']} ({humano(o['tamanho'])})")

    depois = no_servidor()
    nomes = {(o["bucket"], o["nome"]) for o in lista}
    certos = sum(1 for o in lista if (o["bucket"], o["nome"]) in depois and (o["tamanho"] is None or depois[(o["bucket"], o["nome"])]["tamanho"] == o["tamanho"]))
    por_bucket = {}
    for o in lista:
        b = por_bucket.setdefault(o["bucket"], [0, 0])
        b[0] += 1
        b[1] += 1 if (o["bucket"], o["nome"]) in depois else 0
    for b, (total, tem) in sorted(por_bucket.items()):
        print(f"  {b}: {tem} de {total}")
    print(f"Arquivos: {certos} de {len(lista)} no servidor ({enviados} enviados agora, {ja} já estavam).")
    for f in faltam[:40]:
        print(f"  falta: {f}")
    if len(faltam) > 40:
        print(f"  ... e mais {len(faltam) - 40}")
    for e in erros[:40]:
        print(f"  problema: {e}")
    a_mais = [k for k in depois if k not in nomes]
    if a_mais:
        print(f"  ({len(a_mais)} arquivo(s) no servidor que não estavam na exportação: enviados depois dela, nada a fazer)")
    return 0 if certos == len(lista) and not erros else 1


def espelhar(pasta):
    chave = ler_env("SERVICE_ROLE_KEY")
    if not chave:
        falha(f"SERVICE_ROLE_KEY não está em {SUPA}/.env.")
    atual = no_servidor()
    os.makedirs(pasta, exist_ok=True)
    novos = iguais = erro = 0
    for (bucket, nome), o in sorted(atual.items()):
        destino = caminho_seguro(pasta, bucket, nome)
        if os.path.isfile(destino) and o["tamanho"] is not None and os.path.getsize(destino) == o["tamanho"]:
            iguais += 1
            continue
        try:
            baixar(url_objeto(API_LOCAL, bucket, nome), destino, {"Authorization": f"Bearer {chave}", "apikey": chave})
            novos += 1
        except (urllib.error.URLError, OSError) as e:
            print(f"  não copiou: {bucket}/{nome} ({e})")
            erro += 1
    print(f"Espelho dos arquivos em {pasta}: {novos} copiados, {iguais} já estavam, {erro} com problema (de {len(atual)}).")
    return 1 if erro else 0


def main():
    ap = argparse.ArgumentParser(description="Arquivos do storage: baixar os públicos do Lovable, enviar para este servidor, conferir, espelhar.")
    ap.add_argument("--pasta", default=os.path.join(BASE_DIR, "importacao", "arquivos"), help="pasta de importação")
    ap.add_argument("--baixar-publicos", action="store_true")
    ap.add_argument("--conferir", action="store_true")
    ap.add_argument("--reenviar", action="store_true", help="envia de novo mesmo o que já está no servidor")
    ap.add_argument("--espelhar", metavar="PASTA")
    args = ap.parse_args()
    if args.espelhar:
        sys.exit(espelhar(args.espelhar))
    if args.baixar_publicos:
        sys.exit(baixar_publicos(args.pasta))
    sys.exit(enviar(args.pasta, args.conferir, args.reenviar))


if __name__ == "__main__":
    main()
