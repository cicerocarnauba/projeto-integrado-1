import type { Emprestimo, StatusEmprestimo } from '../Emprestimo.ts';
import { EmprestimoState } from './EmprestimoState.ts';

/**
 * Estado concreto "CANCELADO" do Empréstimo.
 * Estado terminal: rejeita devoluções e novos cancelamentos e não muda no recálculo.
 */
export class CanceladoState extends EmprestimoState {
  public readonly status: StatusEmprestimo = 'CANCELADO';

  public override recalcularStatus(_emprestimo: Emprestimo): void {
    // Empréstimo cancelado preserva permanentemente o estado CANCELADO.
  }
}
