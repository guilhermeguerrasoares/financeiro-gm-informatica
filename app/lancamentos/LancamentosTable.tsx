"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Pencil, Paperclip, ChevronRight, ChevronDown, Trash2, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { StatusTag } from "@/components/StatusTag";
import { saldo, status as calcStatus, totalPago, dentroDoPeriodo, ordenarLinhas } from "@/lib/calculations";
import { classeDoSaldo } from "@/lib/corSituacao";
import { totaisDaLista } from "@/lib/totaisLista";
import { aceitaPagamento, podeEditarNoFormulario } from "@/lib/fornecedores";
import { estornarTransferenciaAction } from "@/app/contas/actions";
import { money, formatDataBR, hoje } from "@/lib/format";
import type {
  LancamentoRow,
  PagamentoRow,
  Categoria,
  Cliente,
  Fornecedor,
  ContaFinanceira,
  SerieLancamento,
} from "@/lib/types";
import { LancamentoModal } from "./LancamentoModal";
import { PagamentoModal } from "./PagamentoModal";
import {
  getComprovanteUrlAction,
  anexarComprovanteAction,
  estornarPagamentoAction,
  alterarContaPagamentoAction,
} from "./pagamentoActions";
import { uploadComprovante } from "./uploadComprovante";
import { reabastecerSeriesFixasAction } from "./serieActions";
import { FORMAS_PAGAMENTO_LABEL } from "@/lib/formasPagamento";

function VerComprovanteButton({ path }: { path: string }) {
  const [carregando, setCarregando] = useState(false);

  return (
    <button
      type="button"
      disabled={carregando}
      onClick={async (e) => {
        e.stopPropagation();
        setCarregando(true);
        try {
          const url = await getComprovanteUrlAction(path);
          window.open(url, "_blank", "noopener,noreferrer");
        } catch {
          alert("Não foi possível abrir o comprovante.");
        } finally {
          setCarregando(false);
        }
      }}
      className="text-xs text-[var(--accent-blue)] underline disabled:opacity-50"
    >
      {carregando ? "Abrindo..." : "Ver comprovante"}
    </button>
  );
}

function AnexarComprovanteButton({ pagamentoId, lancamentoId }: { pagamentoId: string; lancamentoId: string }) {
  const [enviando, setEnviando] = useState(false);

  return (
    <label className={`text-xs text-[var(--accent-blue)] underline cursor-pointer ${enviando ? "opacity-50" : ""}`}>
      {enviando ? "Enviando..." : "Anexar comprovante"}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        disabled={enviando}
        onClick={(e) => e.stopPropagation()}
        onChange={async (e) => {
          const file = e.target.files?.[0] ?? null;
          if (!file) return;
          if (file.size > 10 * 1024 * 1024) {
            alert("Arquivo maior que 10MB. Escolha um arquivo menor.");
            e.target.value = "";
            return;
          }
          setEnviando(true);
          try {
            const path = await uploadComprovante(file, lancamentoId);
            await anexarComprovanteAction(pagamentoId, path);
          } catch (e) {
            alert(e instanceof Error ? e.message : "Não foi possível anexar o comprovante.");
          } finally {
            setEnviando(false);
          }
        }}
      />
    </label>
  );
}

// Troca a conta de um pagamento já registrado, direto na linha. Salva na
// hora: é um campo só, e obrigar um "salvar" para uma escolha única seria
// atrito à toa. Pagamento em permuta não passa por conta nenhuma, então ali
// o campo nem aparece.
function ContaPagamentoSelect({
  pagamentoId,
  contaAtual,
  contas,
  ehPermuta,
}: {
  pagamentoId: string;
  contaAtual: string | null;
  contas: ContaFinanceira[];
  ehPermuta: boolean;
}) {
  const [salvando, setSalvando] = useState(false);

  if (ehPermuta) {
    return <span className="text-[var(--text-dim)]" title="Permuta não passa por conta: é item de estoque.">—</span>;
  }

  return (
    <select
      value={contaAtual ?? ""}
      disabled={salvando}
      onClick={(e) => e.stopPropagation()}
      onChange={async (e) => {
        const novaConta = e.target.value || null;
        setSalvando(true);
        try {
          await alterarContaPagamentoAction(pagamentoId, novaConta);
        } catch {
          alert("Não foi possível alterar a conta deste pagamento.");
        } finally {
          setSalvando(false);
        }
      }}
      className={`text-xs px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] disabled:opacity-50 ${
        contaAtual ? "" : "text-[var(--accent-amber)]"
      }`}
      title={contaAtual ? "Conta onde este dinheiro entrou/saiu" : "Sem conta: este pagamento não entra em nenhum saldo"}
    >
      <option value="">Sem conta</option>
      {contas.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nome}
        </option>
      ))}
    </select>
  );
}

function EstornarPagamentoButton({ pagamentoId }: { pagamentoId: string }) {
  const [enviando, setEnviando] = useState(false);

  return (
    <button
      type="button"
      aria-label="Excluir pagamento"
      title="Excluir este pagamento"
      disabled={enviando}
      onClick={async (e) => {
        e.stopPropagation();
        if (
          !confirm(
            "Excluir este pagamento? Se ele tiver um item de permuta vinculado, o item também será removido. Essa ação não pode ser desfeita."
          )
        )
          return;
        setEnviando(true);
        try {
          await estornarPagamentoAction(pagamentoId);
        } catch (e) {
          alert(e instanceof Error ? e.message : "Não foi possível excluir o pagamento.");
        } finally {
          setEnviando(false);
        }
      }}
      className="p-1 rounded text-[var(--text-dim)] hover:text-[var(--accent-red)] hover:bg-[var(--surface)] disabled:opacity-50"
    >
      <Trash2 size={12} />
    </button>
  );
}

// Entrada = receita, Saída = despesa. O rótulo segue o nome da aba, que é o
// vocabulário do dia a dia da loja, não o do banco.
function TipoTag({ tipo }: { tipo: LancamentoRow["tipo"] }) {
  const ehEntrada = tipo === "receita";
  return (
    <span
      className={`text-xs font-semibold px-2 py-1 rounded-full ${
        ehEntrada ? "bg-[var(--tag-verde-bg)] text-[var(--accent-green)]" : "bg-[var(--tag-vermelho-bg)] text-[var(--accent-red)]"
      }`}
    >
      {ehEntrada ? "Entrada" : "Saída"}
    </span>
  );
}

export function LancamentosTable({
  lancamentos,
  pagamentos,
  categorias,
  clientes,
  fornecedores,
  contas,
  series,
}: {
  lancamentos: LancamentoRow[];
  pagamentos: PagamentoRow[];
  categorias: Categoria[];
  clientes: Cliente[];
  fornecedores: Fornecedor[];
  contas: ContaFinanceira[];
  series: SerieLancamento[];
}) {
  const [filtroStatus, setFiltroStatus] = useState<"pendentes" | "atrasado" | "quitado" | "todos">(
    "pendentes"
  );
  const [filtroTipo, setFiltroTipo] = useState<"todos" | "receita" | "despesa">("todos");
  const [dataDe, setDataDe] = useState("");
  const [dataAte, setDataAte] = useState("");
  const [busca, setBusca] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<LancamentoRow | null>(null);
  const [pagando, setPagando] = useState<{ lancamento: LancamentoRow; falta: number } | null>(null);
  const [estornandoTransferencia, setEstornandoTransferencia] = useState<string | null>(null);

  async function estornarTransferencia(transferenciaId: string) {
    if (!confirm("Estornar esta transferência? As duas pernas são apagadas e o dinheiro volta para a conta de origem.")) {
      return;
    }
    setEstornandoTransferencia(transferenciaId);
    try {
      await estornarTransferenciaAction(transferenciaId);
    } catch {
      // Mensagem montada aqui, e não vinda do erro da action: em produção o
      // Next troca o texto de erro de Server Action por um genérico.
      alert("Não foi possível estornar a transferência. Recarregue a página e tente novamente.");
    } finally {
      setEstornandoTransferencia(null);
    }
  }
  const [expandido, setExpandido] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"data" | "situacao" | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const hojeStr = hoje();

  const nomeCategoria = (id: string | null) =>
    categorias.find((c) => c.id === id)?.nome ?? "—";

  const serieDo = (l: LancamentoRow) =>
    l.serie_id ? series.find((s) => s.id === l.serie_id) ?? null : null;

  // Mantém as contas fixas com 12 meses à frente. Roda aqui, e não no
  // carregamento do server component, porque renderizar uma página não deve
  // gravar no banco - e uma escrita ali brigaria com o cache do App Router.
  // A action é idempotente, então rodar a cada abertura não duplica nada.
  useEffect(() => {
    reabastecerSeriesFixasAction().catch(() => {
      // Falhar aqui não pode derrubar a tela: os lançamentos já criados
      // continuam visíveis, e a próxima abertura tenta de novo.
    });
  }, []);

  const toggleSort = (campo: "data" | "situacao") => {
    if (sortBy === campo) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(campo);
      setSortDir("asc");
    }
  };

  const linhas = useMemo(() => {
    const filtradas = lancamentos
      .map((l) => ({
        lancamento: l,
        status: calcStatus(l, pagamentos, hojeStr),
        pago: totalPago(pagamentos, l.id),
        falta: saldo(l, pagamentos),
      }))
      .filter((row) => {
        if (filtroStatus === "pendentes") return row.status !== "quitado";
        if (filtroStatus === "atrasado") return row.status === "atrasado";
        if (filtroStatus === "quitado") return row.status === "quitado";
        return true;
      })
      .filter((row) => (filtroTipo === "todos" ? true : row.lancamento.tipo === filtroTipo))
      .filter((row) => dentroDoPeriodo(row.lancamento.vencimento, dataDe, dataAte))
      .filter((row) =>
        busca ? row.lancamento.descricao.toLowerCase().includes(busca.toLowerCase()) : true
      );

    return ordenarLinhas(filtradas, sortBy, sortDir);
  }, [lancamentos, pagamentos, filtroStatus, filtroTipo, dataDe, dataAte, busca, hojeStr, sortBy, sortDir]);

  const totais = useMemo(() => totaisDaLista(linhas), [linhas]);
  const misturaTipos = totais.temEntradas && totais.temSaidas;
  // Lista de um tipo só mostra a soma como ela é; misturada, o líquido.
  const somaDoTipo = totais.temEntradas ? totais.entradas : totais.saidas;
  const totaisValor = misturaTipos ? totais.total.valor : somaDoTipo.valor;
  const totaisFalta = misturaTipos ? totais.total.falta : somaDoTipo.falta;
  // Cor de sinal só faz sentido no líquido: negativo é sair mais do que entra.
  const corTotal = (n: number) =>
    !misturaTipos ? "" : n < 0 ? "text-[var(--accent-red)]" : "text-[var(--accent-green)]";

  return (
    <div>
      <div className="flex gap-2 mb-4">
        {(["pendentes", "atrasado", "quitado", "todos"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFiltroStatus(f)}
            aria-pressed={filtroStatus === f}
            className={`px-3 py-1.5 rounded-full text-sm font-semibold border border-[var(--border)] ${
              filtroStatus === f ? "bg-[var(--accent-blue)] text-[var(--bg)]" : "text-[var(--text-dim)]"
            }`}
          >
            {f === "pendentes" ? "Pendentes" : f === "atrasado" ? "Atrasadas" : f === "quitado" ? "Quitadas" : "Todas"}
          </button>
        ))}
        <input
          placeholder="Buscar por descrição"
          aria-label="Buscar por descrição"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="px-3 py-1.5 rounded bg-[var(--surface-2)] border border-[var(--border)] text-sm"
        />
        <button
          onClick={() => {
            setEditando(null);
            setModalOpen(true);
          }}
          className="ml-auto px-4 py-1.5 rounded bg-[var(--accent-blue)] text-[var(--bg)] text-sm font-semibold"
        >
          + Novo lançamento
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {(["todos", "receita", "despesa"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setFiltroTipo(t)}
            aria-pressed={filtroTipo === t}
            className={`px-3 py-1.5 rounded-full text-sm font-semibold border border-[var(--border)] ${
              filtroTipo === t ? "bg-[var(--accent-blue)] text-[var(--bg)]" : "text-[var(--text-dim)]"
            }`}
          >
            {t === "todos" ? "Entradas e saídas" : t === "receita" ? "Só entradas" : "Só saídas"}
          </button>
        ))}

        <span className="ml-2 text-xs uppercase text-[var(--text-dim)]">Vencimento de</span>
        <input
          type="date"
          aria-label="Vencimento a partir de"
          value={dataDe}
          onChange={(e) => setDataDe(e.target.value)}
          className="px-3 py-1.5 rounded bg-[var(--surface-2)] border border-[var(--border)] text-sm"
        />
        <span className="text-xs uppercase text-[var(--text-dim)]">até</span>
        <input
          type="date"
          aria-label="Vencimento até"
          value={dataAte}
          onChange={(e) => setDataAte(e.target.value)}
          className="px-3 py-1.5 rounded bg-[var(--surface-2)] border border-[var(--border)] text-sm"
        />
        {(dataDe || dataAte) && (
          <button
            type="button"
            onClick={() => {
              setDataDe("");
              setDataAte("");
            }}
            className="px-2 py-1.5 text-xs text-[var(--text-dim)] underline"
          >
            Limpar datas
          </button>
        )}
      </div>

      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="text-left text-[var(--text-dim)] text-xs uppercase border-b border-[var(--border)]">
            <th className="py-2 w-10">Anexos</th>
            <th>
              <button
                type="button"
                onClick={() => toggleSort("data")}
                className="flex items-center gap-1 uppercase text-xs font-semibold text-[var(--text-dim)] hover:text-[var(--text)]"
              >
                Vencimento
                {sortBy === "data" ? (
                  sortDir === "asc" ? (
                    <ArrowUp size={12} />
                  ) : (
                    <ArrowDown size={12} />
                  )
                ) : (
                  <ArrowUpDown size={12} className="opacity-40" />
                )}
              </button>
            </th>
            <th>Tipo</th>
            <th>Descrição</th>
            <th>Categoria</th>
            <th>
              <button
                type="button"
                onClick={() => toggleSort("situacao")}
                className="flex items-center gap-1 uppercase text-xs font-semibold text-[var(--text-dim)] hover:text-[var(--text)]"
              >
                Situação
                {sortBy === "situacao" ? (
                  sortDir === "asc" ? (
                    <ArrowUp size={12} />
                  ) : (
                    <ArrowDown size={12} />
                  )
                ) : (
                  <ArrowUpDown size={12} className="opacity-40" />
                )}
              </button>
            </th>
            <th className="text-right">Valor</th>
            <th className="text-right">Falta</th>
            <th className="text-right">Ações</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map(({ lancamento, status, falta }) => {
            const pagamentosDoLancamento = pagamentos.filter((p) => p.lancamento_id === lancamento.id);
            // As duas pernas de uma transferência nascem e morrem juntas. O
            // banco recusa mexer numa só (migração 0022); esconder os botões
            // aqui é para o usuário não bater nessa recusa.
            const ehTransferencia = lancamento.transferencia_id !== null;
            const estaExpandido = expandido === lancamento.id;
            const totalComprovantes = pagamentosDoLancamento.filter((p) => p.comprovante_url).length;

            return (
              <Fragment key={lancamento.id}>
                <tr
                  onClick={() => {
                    setEditando(lancamento);
                    setModalOpen(true);
                  }}
                  className="border-b border-[var(--border)] cursor-pointer hover:bg-[var(--surface-2)]"
                >
                  <td className="py-2">
                    {pagamentosDoLancamento.length > 0 && (
                      <button
                        type="button"
                        aria-label={estaExpandido ? "Recolher pagamentos" : "Ver pagamentos e anexos"}
                        title={
                          totalComprovantes > 0
                            ? `${totalComprovantes} comprovante(s)`
                            : "Ver pagamentos"
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandido(estaExpandido ? null : lancamento.id);
                        }}
                        className="flex items-center gap-1 text-[var(--text-dim)] hover:text-[var(--text)]"
                      >
                        {estaExpandido ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {totalComprovantes > 0 && (
                          <span className="flex items-center gap-0.5 text-[10px]">
                            <Paperclip size={12} />
                            {totalComprovantes}
                          </span>
                        )}
                      </button>
                    )}
                  </td>
                  <td className="py-2">{formatDataBR(lancamento.vencimento)}</td>
                  <td>
                    <TipoTag tipo={lancamento.tipo} />
                  </td>
                  <td className="font-medium">
                    {lancamento.descricao}
                    {/* "(2/4)" é montado na hora a partir da série, não gravado
                        na descrição: assim editar o texto de uma parcela não
                        quebra a numeração das outras. */}
                    {(() => {
                      const serie = serieDo(lancamento);
                      if (!serie) return null;
                      if (serie.tipo_serie === "parcelada") {
                        return (
                          <span className="ml-2 text-xs text-[var(--text-dim)]">
                            ({lancamento.parcela_numero}/{serie.total_parcelas})
                          </span>
                        );
                      }
                      return (
                        <span
                          className="ml-2 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide border border-[var(--border)] text-[var(--text-dim)]"
                          title="Conta fixa mensal: o sistema mantém 12 meses criados à frente."
                        >
                          fixa
                        </span>
                      );
                    })()}
                    {/* Marca visível para o ajuste não ser lido como venda ou
                        despesa de verdade ao bater o extrato. */}
                    {lancamento.ajuste_saldo && (
                      <span
                        className="ml-2 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide border border-[var(--border)] text-[var(--text-dim)]"
                        title="Conciliação de conta: entra no saldo, fora do faturamento e do DRE."
                      >
                        ajuste
                      </span>
                    )}
                    {ehTransferencia && (
                      <span
                        className="ml-2 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide border border-[var(--border)] text-[var(--text-dim)]"
                        title="Transferência entre contas: muda o saldo das duas, fora do faturamento e do DRE."
                      >
                        transferência
                      </span>
                    )}
                    {lancamento.movimento_fornecedor === "ajuste" && (
                      <span
                        className="ml-2 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide border border-[var(--border)] text-[var(--text-dim)]"
                        title="Dívida informada com o fornecedor: não saiu dinheiro, e ela se paga pela tela do fornecedor."
                      >
                        dívida de fornecedor
                      </span>
                    )}
                  </td>
                  <td className="text-[var(--text-dim)]">{nomeCategoria(lancamento.categoria_id)}</td>
                  <td>
                    <StatusTag status={status} />
                  </td>
                  <td className="text-right">{money(lancamento.valor)}</td>
                  <td className={`text-right font-semibold ${classeDoSaldo(status)}`}>{money(falta)}</td>
                  <td className="text-right">
                    <div className="flex justify-end items-center gap-2">
                      {ehTransferencia ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            estornarTransferencia(lancamento.transferencia_id!);
                          }}
                          disabled={estornandoTransferencia === lancamento.transferencia_id}
                          className="px-3 py-1 text-xs border border-[var(--border)] rounded text-[var(--text-dim)] hover:text-[var(--accent-red)] disabled:opacity-50"
                        >
                          {estornandoTransferencia === lancamento.transferencia_id ? "Estornando..." : "Estornar transferência"}
                        </button>
                      ) : (
                        <>
                      {falta > 0.004 && aceitaPagamento(lancamento) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPagando({ lancamento, falta });
                          }}
                          className="px-3 py-1 text-xs bg-[var(--accent-green)] text-[var(--bg)] font-semibold rounded"
                        >
                          Pagar
                        </button>
                      )}
                      {podeEditarNoFormulario(lancamento) && (
                        <button
                          type="button"
                          aria-label="Editar lançamento"
                          title="Editar"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditando(lancamento);
                            setModalOpen(true);
                          }}
                          className="p-1.5 rounded text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
                {estaExpandido && (
                  <tr key={`${lancamento.id}-pagamentos`} className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                    <td></td>
                    <td colSpan={8} className="py-2 pr-4">
                      <table className="w-full text-xs">
                        <tbody>
                          {pagamentosDoLancamento.map((p) => (
                            <tr key={p.id}>
                              <td className="py-1 text-[var(--text-dim)]">{formatDataBR(p.data_pagamento)}</td>
                              <td className="py-1 text-[var(--text-dim)]">
                                {p.forma_pagamento ? FORMAS_PAGAMENTO_LABEL[p.forma_pagamento] ?? p.forma_pagamento : "—"}
                              </td>
                              <td className="py-1">
                                {/* Trocar a conta de uma perna de transferência
                                    desequilibraria os saldos, e o banco recusa:
                                    aqui a conta só se lê. */}
                                {ehTransferencia ? (
                                  <span className="text-[var(--text-dim)]">
                                    {contas.find((c) => c.id === p.conta_financeira_id)?.nome ?? "—"}
                                  </span>
                                ) : (
                                  <ContaPagamentoSelect
                                    pagamentoId={p.id}
                                    contaAtual={p.conta_financeira_id}
                                    contas={contas}
                                    ehPermuta={p.forma_pagamento === "permuta"}
                                  />
                                )}
                              </td>
                              <td className="py-1 text-right">{money(p.valor)}</td>
                              <td className="py-1 text-right w-32">
                                {p.comprovante_url ? (
                                  <VerComprovanteButton path={p.comprovante_url} />
                                ) : (
                                  <AnexarComprovanteButton pagamentoId={p.id} lancamentoId={lancamento.id} />
                                )}
                              </td>
                              <td className="py-1 text-right w-8">
                                {!ehTransferencia && <EstornarPagamentoButton pagamentoId={p.id} />}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {linhas.length === 0 && (
            <tr>
              <td colSpan={9} className="py-8 text-center text-[var(--text-dim)]">
                Nenhum lançamento com esses filtros.
              </td>
            </tr>
          )}
        </tbody>
        {/* Soma só o que está na tela, depois dos filtros. Com entradas e
            saídas juntas, o total é o líquido (entradas − saídas): somar as
            duas sem sinal daria um número que não quer dizer nada. Fica
            grudado no pé da tela para o total aparecer sem rolar a lista. */}
        {totais.quantidade > 0 && (
          <tfoot className="sticky bottom-0 bg-[var(--surface-modal)]">
            <tr className="bg-[var(--tag-azul-bg)] border-t-2 border-[var(--accent-blue)] font-semibold">
              <td colSpan={6} className="py-3 pl-3 text-xs uppercase">
                Total{misturaTipos ? " (entradas − saídas)" : ""}
                <span className="ml-2 font-normal normal-case text-[var(--text-dim)]">
                  {totais.quantidade} {totais.quantidade === 1 ? "lançamento" : "lançamentos"}
                </span>
              </td>
              <td className={`py-3 pl-4 text-right whitespace-nowrap ${corTotal(totaisValor)}`}>{money(totaisValor)}</td>
              <td className={`py-3 pl-4 text-right whitespace-nowrap ${corTotal(totaisFalta)}`}>{money(totaisFalta)}</td>
              <td></td>
            </tr>
          </tfoot>
        )}
      </table>

      {/* `key` remonta o formulário a cada abertura. Sem ela, os estados que
          nascem do lançamento (tipo, fornecedor, vencimento) guardam o valor
          da primeira montagem - então editar uma receita mostraria "Saída" e
          salvar a converteria em despesa. O PagamentoModal abaixo já fazia
          isso. */}
      <LancamentoModal
        key={editando?.id ?? "novo"}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        lancamento={editando}
        categorias={categorias}
        clientes={clientes}
        fornecedores={fornecedores}
        contas={contas}
      />

      <PagamentoModal
        key={pagando?.lancamento.id ?? "fechado"}
        open={!!pagando}
        onClose={() => setPagando(null)}
        lancamento={pagando?.lancamento ?? null}
        falta={pagando?.falta ?? 0}
        contas={contas}
      />
    </div>
  );
}
