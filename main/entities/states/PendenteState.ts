import type { Emprestimo, StatusEmprestimo } from '../Emprestimo.ts';
import type { ItemEmprestimo } from '../ItemEmprestimo.ts';
import { EmprestimoState } from './EmprestimoState.ts';
import { ConcluidoState } from './ConcluidoState.ts';
import { CanceladoState } from './CanceladoState.ts';

/**
 * Estado concreto "PENDENTE" do Empréstimo.
 * Único estado que permite registrar devoluções/baixas e realizar o cancelamento
 * (desde que ainda não haja movimentações nos itens).
 */
export class PendenteState extends EmprestimoState {
  public readonly status: StatusEmprestimo = 'PENDENTE';

  public override devolverItem(
    emprestimo: Emprestimo,
    itemId: number,
    quantidade: number,
    quantidadePerdida: number = 0,
    quantidadeDanificada: number = 0
  ): ItemEmprestimo {
    const item = emprestimo.itens.find((i) => i.id === itemId);
    if (!item) {
      throw new Error('Item de empréstimo não encontrado.');
    }
    if (item.getQuantidadePendente() <= 0) {
      throw new Error('Este item já foi totalmente devolvido ou baixado.');
    }

    item.devolver(quantidade, quantidadePerdida, quantidadeDanificada);
    this.recalcularStatus(emprestimo);
    return item;
  }

  public override cancelar(emprestimo: Emprestimo): void {
    const possuiMovimentacao = emprestimo.itens.some(
      (item) =>
        item.quantidadeDevolvida !== 0 ||
        item.quantidadePerdida !== 0 ||
        item.quantidadeDanificada !== 0
    );

    if (possuiMovimentacao) {
      throw new Error(
        'Não é possível cancelar um empréstimo com devolução, perda ou avaria registrada.'
      );
    }

    emprestimo.alterarEstado(new CanceladoState());
  }

  public override recalcularStatus(emprestimo: Emprestimo): void {
    if (emprestimo.isTotalmenteConcluido()) {
      emprestimo.alterarEstado(new ConcluidoState());
    }
  }
}
