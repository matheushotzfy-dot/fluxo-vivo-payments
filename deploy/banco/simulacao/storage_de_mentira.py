#!/usr/bin/env python3
"""Simulação: um serviço de arquivos de mentira, só com o que o enviar-arquivos.py usa.

  POST /storage/v1/object/<bucket>/<nome>          guarda o arquivo e grava a linha em storage.objects (exige a chave)
  GET  /storage/v1/object/<bucket>/<nome>          devolve o arquivo guardado (exige a chave)
  GET  /storage/v1/object/public/<bucket>/<nome>   devolve um arquivo da pasta "antigo" (o backend do Lovable)

Uso: storage_de_mentira.py PORTA PASTA_GUARDADOS PASTA_ANTIGO CHAVE
"""
import json
import os
import subprocess
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

PORTA, GUARDADOS, ANTIGO, CHAVE = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
PREFIXO = "/storage/v1/object/"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _partes(self):
        caminho = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if not caminho.startswith(PREFIXO):
            return None
        return caminho[len(PREFIXO):]

    def _autorizado(self):
        return self.headers.get("Authorization") == f"Bearer {CHAVE}" and self.headers.get("apikey") == CHAVE

    def _responder(self, status, corpo=b"{}", tipo="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        resto = self._partes()
        if resto is None:
            return self._responder(404)
        if resto.startswith("public/"):
            arquivo = os.path.join(ANTIGO, resto[len("public/"):])
        elif self._autorizado():
            arquivo = os.path.join(GUARDADOS, resto)
        else:
            return self._responder(401)
        if not os.path.isfile(arquivo):
            return self._responder(404)
        self._responder(200, open(arquivo, "rb").read(), "application/octet-stream")

    def do_POST(self):
        resto = self._partes()
        if resto is None:
            return self._responder(404)
        if not self._autorizado():
            return self._responder(401)
        bucket, _, nome = resto.partition("/")
        corpo = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        destino = os.path.join(GUARDADOS, bucket, nome)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        open(destino, "wb").write(corpo)
        meta = json.dumps({"size": len(corpo), "mimetype": self.headers.get("Content-Type")})
        sql = "DELETE FROM storage.objects WHERE bucket_id = :'b' AND name = :'n'; INSERT INTO storage.objects (bucket_id, name, metadata) VALUES (:'b', :'n', :'m'::jsonb);"
        r = subprocess.run(["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-v", f"b={bucket}", "-v", f"n={nome}", "-v", f"m={meta}"], input=sql, text=True, capture_output=True)
        if r.returncode != 0:
            return self._responder(500, r.stderr.encode())
        self._responder(200, json.dumps({"Key": f"{bucket}/{nome}"}).encode())


HTTPServer(("127.0.0.1", PORTA), Handler).serve_forever()
