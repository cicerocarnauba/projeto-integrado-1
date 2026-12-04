import type { Emprestimo, StatusEmprestimo } from '../Emprestimo.ts';
import { EmprestimoState } from './EmprestimoState.ts';
import { PendenteState } from './PendenteState.ts';

/**
 * Estado concreto "CONCLUIDO" do Empréstimo.
 * Bloqueia novas devoluções e cancelamentos; reverte para pendente apenas se
 * o recálculo detectar pendências nos itens.
 */
export class ConcluidoState extends EmprestimoState {
  public readonly status: StatusEmprestimo = 'CONCLUIDO';

  public override recalcularStatus(emprestimo: Emprestimo): void {
    if (!emprestimo.isTotalmenteConcluido()) {
      emprestimo.alterarEstado(new PendenteState());
    }
  }
}
