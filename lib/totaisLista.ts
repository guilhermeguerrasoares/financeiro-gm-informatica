import { round2 } from "./calculations";

export type SomaColunas = { valor: number; falta: number };

export type TotaisLista = {
  quantidade: number;
  entradas: SomaColunas;
  saidas: SomaColunas;
  // Entradas menos saídas. Somar receita com despesa sem sinal daria um número
  // sem significado, então o total da lista é sempre o líquido.
  total: SomaColunas;
  temEntradas: boolean;
  temSaidas: boolean;
};

// Totais das colunas Valor e Falta das linhas que estão na tela, depois dos
// filtros. Recebe as linhas já filtradas, para o rodapé bater com a lista.
export function totaisDaLista(
  linhas: { lancamento: { tipo: "receita" | "despesa"; valor: number }; falta: number }[]
): TotaisLista {
  const entradas = { valor: 0, falta: 0 };
  const saidas = { valor: 0, falta: 0 };
  let temEntradas = false;
  let temSaidas = false;

  for (const { lancamento, falta } of linhas) {
    const alvo = lancamento.tipo === "receita" ? entradas : saidas;
    if (lancamento.tipo === "receita") temEntradas = true;
    else temSaidas = true;
    alvo.valor += lancamento.valor;
    alvo.falta += falta;
  }

  return {
    quantidade: linhas.length,
    entradas: { valor: round2(entradas.valor), falta: round2(entradas.falta) },
    saidas: { valor: round2(saidas.valor), falta: round2(saidas.falta) },
    total: {
      valor: round2(entradas.valor - saidas.valor),
      falta: round2(entradas.falta - saidas.falta),
    },
    temEntradas,
    temSaidas,
  };
}
