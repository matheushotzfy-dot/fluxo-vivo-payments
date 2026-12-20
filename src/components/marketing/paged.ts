/**
 * Lê uma tabela inteira em páginas (o PostgREST corta cada resposta em 1000 linhas).
 * `load` monta a consulta de novo a cada página, sempre com ordem estável.
 * `capped` avisa quando parou no teto de páginas: aí a tela diz que o número é parcial.
 */
export async function fetchAllPages<T>(
  load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = 1000,
  maxPages = 30,
): Promise<{ rows: T[]; capped: boolean }> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const { data, error } = await load(from, from + pageSize - 1);
    if (error) throw error;
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < pageSize) return { rows, capped: false };
  }
  return { rows, capped: true };
}
