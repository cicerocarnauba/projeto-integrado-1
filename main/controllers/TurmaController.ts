import { Turma } from '../entities/Turma.ts';
import { TurmaDAO } from '../daos/TurmaDAO.ts';
import {
  BaseCadastroController,
  type MensagensCadastro,
} from './BaseCadastroController.ts';

export interface CadastrarTurmaInput {
  nome: string;
}

export interface ConsultarTurmaInput {
  nome?: string;
  incluirInativos?: boolean;
}

export interface EditarTurmaInput {
  nome: string;
}

export interface TurmaDTO {
  id: number | null;
  nome: string;
  status: 'ATIVO' | 'INATIVO';
  dataCadastro: Date;
  dataAtualizacao: Date;
  possuiHistorico: boolean;
  possuiEmprestimoPendente: boolean;
}

export interface ResultadoExclusaoTurmaDTO {
  tipo: 'EXCLUSAO' | 'DESATIVACAO';
  turma: Turma;
}

// GRASP Controller / Creator e subclasse concreta do GoF Template Method (BaseCadastroController)
export class TurmaController extends BaseCadastroController<
  Turma,
  CadastrarTurmaInput,
  ResultadoExclusaoTurmaDTO,
  Turma
> {
  private turmaDAO: TurmaDAO;

  protected readonly mensagens: MensagensCadastro = {
    naoEncontrado: 'Turma não encontrada.',
    duplicidadeCadastro:
      'Já existe uma turma cadastrada com esse nome. Informe um nome diferente.',
    duplicidadeEdicao:
      'Já existe uma turma cadastrada com esse nome. Informe um nome diferente.',
    jaInativo: 'Esta turma já está inativa.',
    jaAtivo: 'Esta turma já está ativa.',
    editarInativo:
      'Não é possível editar uma turma inativa. Ative o cadastro antes de editá-la.',
    pendenciaDesativar:
      'Não é possível desativar esta turma, pois ela possui empréstimos pendentes.',
    pendenciaExcluir:
      'Não é possível excluir ou desativar esta turma, pois ela possui empréstimos pendentes.',
    semHistoricoDesativar:
      'Esta turma não possui histórico de empréstimos. Utilize a opção "Excluir" para removê-la definitivamente.',
  };

  constructor(turmaDAO: TurmaDAO) {
    super();
    this.turmaDAO = turmaDAO;
  }

  protected buscarEntidadePorId(id: number): Turma | null {
    return this.turmaDAO.buscarPorId(id);
  }

  protected possuiHistorico(id: number): boolean {
    return this.turmaDAO.possuiHistoricoEmprestimos(id);
  }

  protected possuiEmprestimoPendente(id: number): boolean {
    return this.turmaDAO.possuiEmprestimoPendente(id);
  }

  protected excluirFisicamente(id: number): void {
    this.turmaDAO.excluir(id);
  }

  protected aplicarDesativacao(id: number, turma: Turma): void {
    turma.inativar();
    this.turmaDAO.atualizarStatus(id, 'INATIVO');
  }

  protected override instanciarCadastro(input: CadastrarTurmaInput): Turma {
    return new Turma({ nome: input.nome });
  }

  protected existeDuplicidadeCadastro(turma: Turma): boolean {
    return Boolean(this.turmaDAO.buscarPorNome(turma.nome));
  }

  protected persistirInsercao(turma: Turma): Turma {
    return this.turmaDAO.inserir(turma);
  }

  protected criarRetornoExclusao(
    _id: number,
    turma: Turma,
    acao: 'EXCLUIDO' | 'DESATIVADO'
  ): ResultadoExclusaoTurmaDTO {
    return {
      tipo: acao === 'DESATIVADO' ? 'DESATIVACAO' : 'EXCLUSAO',
      turma,
    };
  }

  protected criarRetornoDesativacao(turma: Turma): Turma {
    return turma;
  }

  /**
   * RF13 — Consultar Turma
   */
  public consultar(input: ConsultarTurmaInput): TurmaDTO[] {
    const turmas = this.turmaDAO.consultar({
      nome: input.nome,
      incluirInativos: input.incluirInativos,
    });
    return turmas.map((t) => this.toDTO(t));
  }

  /**
   * Apoio ao fluxo de Detalhes/Edição.
   */
  public buscarPorId(id: number): Turma {
    return this.obterEntidadeExistente(id);
  }

  /**
   * HU18 — Ativar Turma
   */
  public ativar(id: number): Turma {
    return this.executarAtivacao(id, (turma) => {
      turma.ativar();
      this.turmaDAO.atualizarStatus(id, 'ATIVO');
    });
  }

  /**
   * HU14 — Editar Turma
   */
  public editar(id: number, input: EditarTurmaInput): Turma {
    return this.executarEdicao(
      id,
      (turma) => {
        const dadosAtualizados = new Turma({
          nome: input.nome,
          status: turma.status,
          dataCadastro: turma.dataCadastro,
        });
        dadosAtualizados.validarCamposObrigatorios();

        const nomeNormalizado = dadosAtualizados.getNomeNormalizado();
        if (nomeNormalizado !== turma.getNomeNormalizado()) {
          const turmaComMesmoNome = this.turmaDAO.buscarPorNome(input.nome);
          if (turmaComMesmoNome && turmaComMesmoNome.id !== turma.id) {
            throw new Error(this.mensagens.duplicidadeEdicao);
          }
        }

        turma.atualizarNome(input.nome);
      },
      (turma) => this.turmaDAO.atualizar(turma)
    );
  }

  /**
   * Monta o DTO da turma, incluindo `possuiHistorico` (usado pelo front
   * para decidir entre habilitar "Desativar" ou "Excluir").
   */
  private toDTO(turma: Turma): TurmaDTO {
    return {
      id: turma.id,
      nome: turma.nome,
      status: turma.status,
      dataCadastro: turma.dataCadastro,
      dataAtualizacao: turma.dataAtualizacao,
      ...this.criarIndicadoresHistorico(turma.id),
    };
  }
}