import type { Emprestimo, StatusEmprestimo } from '../Emprestimo.ts';
import type { ItemEmprestimo } from '../ItemEmprestimo.ts';

/**
 * Padrão GoF State — Abstração dos estados do ciclo de vida do Empréstimo.
 * Encapsula o comportamento específico de cada status e define os bloqueios padrão
 * para estados finais (Concluído e Cancelado).
 */
export abstract class EmprestimoState {
  public abstract readonly status: StatusEmprestimo;

  /**
   * Processa a devolução (total/parcial) e baixas de perda ou avaria de um item.
   * Por padrão, rejeita a operação caso o empréstimo não esteja pendente.
   */
  public devolverItem(
    _emprestimo: Emprestimo,
    _itemId: number,
    _quantidade: number,
    _quantidadePerdida: number = 0,
    _quantidadeDanificada: number = 0
  ): ItemEmprestimo {
    throw new Error('Apenas empréstimos com status "Pendente" podem receber devoluções.');
  }

  /**
   * Processa o cancelamento do empréstimo.
   * Por padrão, rejeita a operação caso o empréstimo não esteja pendente.
   */
  public cancelar(_emprestimo: Emprestimo): void {
    throw new Error('Apenas empréstimos com status "Pendente" podem ser cancelados.');
  }

  /**
   * Avalia os itens do empréstimo e realiza a transição de estado quando aplicável.
   */
  public abstract recalcularStatus(emprestimo: Emprestimo): void;
}
