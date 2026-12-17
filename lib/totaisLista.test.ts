import { describe, it, expect } from "vitest";
import { totaisDaLista } from "./totaisLista";

const linha = (tipo: "receita" | "despesa", valor: number, falta: number) => ({
  lancamento: { tipo, valor },
  falta,
});

describe("totaisDaLista", () => {
  it("lista vazia dá zero", () => {
    const t = totaisDaLista([]);
    expect(t.quantidade).toBe(0);
    expect(t.total).toEqual({ valor: 0, falta: 0 });
    expect(t.temEntradas).toBe(false);
    expect(t.temSaidas).toBe(false);
  });

  it("só saídas: total é a soma das saídas, negativa", () => {
    const t = totaisDaLista([linha("despesa", 100, 100), linha("despesa", 50.5, 20)]);
    expect(t.saidas).toEqual({ valor: 150.5, falta: 120 });
    expect(t.total).toEqual({ valor: -150.5, falta: -120 });
    expect(t.temEntradas).toBe(false);
    expect(t.temSaidas).toBe(true);
  });

  it("mistura: separa entradas e saídas e o total é o líquido", () => {
    const t = totaisDaLista([
      linha("receita", 300, 300),
      linha("despesa", 100, 40),
      linha("receita", 0.1, 0.1),
      linha("receita", 0.2, 0.2),
    ]);
    expect(t.quantidade).toBe(4);
    expect(t.entradas).toEqual({ valor: 300.3, falta: 300.3 });
    expect(t.saidas).toEqual({ valor: 100, falta: 40 });
    expect(t.total).toEqual({ valor: 200.3, falta: 260.3 });
  });
});
