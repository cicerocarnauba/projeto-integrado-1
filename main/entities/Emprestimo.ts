import { ItemEmprestimo } from './ItemEmprestimo.ts';
import { EmprestimoState, criarEstadoEmprestimo } from './states/index.ts';

export type StatusEmprestimo = 'PENDENTE' | 'CONCLUIDO' | 'CANCELADO';

// Emprestimo — Context do padrão GoF State, representa o registro geral de uma retirada.
// Vincula um professor, uma turma, a data e uma lista de itens.
export class Emprestimo {
  id: number | null;
  professorId: number;
  turmaId: number;
  dataRetirada: Date;
  declare status: StatusEmprestimo;
  itens: ItemEmprestimo[];
  #estado: EmprestimoState;

  constructor(props: {
    id?: number | null;
    professorId: number;
    turmaId: number;
    dataRetirada?: Date;
    status?: StatusEmprestimo;
    itens?: ItemEmprestimo[];
  }) {
    this.id = props.id ?? null;
    this.professorId = props.professorId;
    this.turmaId = props.turmaId;
    this.dataRetirada = props.dataRetirada ?? new Date();
    this.#estado = criarEstadoEmprestimo(props.status ?? 'PENDENTE');

    // Mantém `status` enumerável e sincronizado com `#estado` para IPC/clone/deepEqual.
    Object.defineProperty(this, 'status', {
      enumerable: true,
      configurable: true,
      get: (): StatusEmprestimo => this.#estado.status,
      set: (novoStatus: StatusEmprestimo): void => {
        this.#estado = criarEstadoEmprestimo(novoStatus);
      },
    });

    this.itens = props.itens ?? [];
  }

  /**
   * HU19 — Criação de novo empréstimo no sistema.
   * A data do empréstimo é SEMPRE a data atual do sistema (não editável).
   * O status inicial é SEMPRE "PENDENTE".
   */
  public static criarNovo(props: {
    professorId: number;
    turmaId: number;
    itens: ItemEmprestimo[];
  }): Emprestimo {
    return new Emprestimo({
      professorId: props.professorId,
      turmaId: props.turmaId,
      dataRetirada: new Date(),
      status: 'PENDENTE',
      itens: props.itens,
    });
  }

  public getEstado(): EmprestimoState {
    return this.#estado;
  }

  public alterarEstado(novoEstado: EmprestimoState): void {
    if (!novoEstado) {
      throw new Error('O estado do empréstimo não pode ser nulo.');
    }
    this.#estado = novoEstado;
  }

  public getTotalPendente(): number {
    return this.itens.reduce((acc, item) => acc + item.getQuantidadePendente(), 0);
  }

  public isTotalmenteConcluido(): boolean {
    return this.itens.every((item) => item.isTotalmenteBaixado());
  }

  public recalcularStatus(): void {
    this.#estado.recalcularStatus(this);
  }

  public devolverItem(
    itemId: number,
    quantidade: number,
    quantidadePerdida: number = 0,
    quantidadeDanificada: number = 0
  ): ItemEmprestimo {
    return this.#estado.devolverItem(
      this,
      itemId,
      quantidade,
      quantidadePerdida,
      quantidadeDanificada
    );
  }

  public cancelar(): void {
    this.#estado.cancelar(this);
  }
}
