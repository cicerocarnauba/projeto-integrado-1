import type { StatusEmprestimo } from '../Emprestimo.ts';
import { EmprestimoState } from './EmprestimoState.ts';
import { PendenteState } from './PendenteState.ts';
import { ConcluidoState } from './ConcluidoState.ts';
import { CanceladoState } from './CanceladoState.ts';

const ESTADOS_POR_STATUS: Record<StatusEmprestimo, () => EmprestimoState> = {
  PENDENTE: () => new PendenteState(),
  CONCLUIDO: () => new ConcluidoState(),
  CANCELADO: () => new CanceladoState(),
};

/**
 * Converte um StatusEmprestimo persistido na instância de Estado GoF correspondente.
 */
export function criarEstadoEmprestimo(status: StatusEmprestimo): EmprestimoState {
  const factory = ESTADOS_POR_STATUS[status];
  if (!factory) {
    throw new Error(`Status de empréstimo inválido: ${status}`);
  }
  return factory();
}

export { EmprestimoState, PendenteState, ConcluidoState, CanceladoState };
