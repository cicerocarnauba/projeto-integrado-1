import { Professor } from '../entities/Professor.ts';
import { ProfessorDAO } from '../daos/ProfessorDAO.ts';
import {
  BaseCadastroController,
  type MensagensCadastro,
} from './BaseCadastroController.ts';

export interface CadastrarProfessorInput {
  primeiroNome: string;
  sobrenome: string;
  email: string;
}

export interface ConsultarProfessorInput {
  nome?: string;
  email?: string;
  incluirInativos?: boolean;
}

export interface EditarProfessorInput {
  primeiroNome: string;
  sobrenome: string;
  email: string;
}

/**
 * DTO retornado por `consultar` e `buscarPorId`.
 * Contém todos os campos da entidade Professor + o booleano `possuiHistorico`
 * calculado sob demanda, usado pelo front para decidir entre
 * habilitar "Desativar" ou "Excluir".
 */
export interface ProfessorDTO {
  id: number | null;
  primeiroNome: string;
  sobrenome: string;
  email: string;
  status: 'ATIVO' | 'INATIVO';
  dataCadastro: Date;
  dataAtualizacao: Date;
  possuiHistorico: boolean;
  possuiEmprestimoPendente: boolean;
}

export interface ResultadoExclusaoProfessorDTO {
  tipo: 'EXCLUSAO' | 'DESATIVACAO';
  professor: Professor;
}

// GRASP Controller / Creator e subclasse concreta do GoF Template Method (BaseCadastroController)
export class ProfessorController extends BaseCadastroController<
  Professor,
  CadastrarProfessorInput,
  ResultadoExclusaoProfessorDTO,
  Professor
> {
  private professorDAO: ProfessorDAO;

  protected readonly mensagens: MensagensCadastro = {
    naoEncontrado: 'Professor não encontrado.',
    duplicidadeCadastro: 'E-mail já cadastrado no sistema. Informe um e-mail diferente.',
    duplicidadeEdicao: 'E-mail já cadastrado no sistema. Informe um e-mail diferente.',
    jaInativo: 'Este professor já está inativo.',
    jaAtivo: 'Este professor já está ativo.',
    editarInativo:
      'Não é possível editar um professor inativo. Reative o cadastro antes de editá-lo.',
    pendenciaDesativar:
      'Não é possível desativar este professor, pois ele possui empréstimos pendentes.',
    pendenciaExcluir:
      'Não é possível excluir ou desativar este professor, pois ele possui empréstimos pendentes.',
    semHistoricoDesativar:
      'Este professor não possui histórico de empréstimos. Utilize a opção "Excluir" para removê-lo definitivamente.',
  };

  constructor(professorDAO: ProfessorDAO) {
    super();
    this.professorDAO = professorDAO;
  }

  protected buscarEntidadePorId(id: number): Professor | null {
    return this.professorDAO.buscarPorId(id);
  }

  protected possuiHistorico(id: number): boolean {
    return this.professorDAO.possuiHistoricoEmprestimos(id);
  }

  protected possuiEmprestimoPendente(id: number): boolean {
    return this.professorDAO.possuiEmprestimoPendente(id);
  }

  protected excluirFisicamente(id: number): void {
    this.professorDAO.excluir(id);
  }

  protected aplicarDesativacao(id: number, professor: Professor): void {
    professor.inativar();
    this.professorDAO.atualizarStatus(id, 'INATIVO');
  }

  protected override instanciarCadastro(input: CadastrarProfessorInput): Professor {
    return new Professor({
      primeiroNome: input.primeiroNome,
      sobrenome: input.sobrenome,
      email: input.email,
    });
  }

  protected existeDuplicidadeCadastro(professor: Professor): boolean {
    return Boolean(this.professorDAO.buscarPorEmail(professor.email));
  }

  protected persistirInsercao(professor: Professor): Professor {
    return this.professorDAO.inserir(professor);
  }

  protected criarRetornoExclusao(
    _id: number,
    professor: Professor,
    acao: 'EXCLUIDO' | 'DESATIVADO'
  ): ResultadoExclusaoProfessorDTO {
    return {
      tipo: acao === 'DESATIVADO' ? 'DESATIVACAO' : 'EXCLUSAO',
      professor,
    };
  }

  protected criarRetornoDesativacao(professor: Professor): Professor {
    return professor;
  }

  /**
   * RF09 — Consultar Professor
   * Retorna DTO com `possuiHistorico` em cada item.
   */
  public consultar(input: ConsultarProfessorInput): ProfessorDTO[] {
    const professores = this.professorDAO.consultar({
      nome: input.nome,
      email: input.email,
      incluirInativos: input.incluirInativos,
    });
    return professores.map((p) => this.toDTO(p));
  }

  /**
   * Apoio ao fluxo de Detalhes/Edição.
   * Retorna DTO com `possuiHistorico`.
   */
  public buscarPorId(id: number): ProfessorDTO {
    return this.toDTO(this.obterEntidadeExistente(id));
  }

  /**
   * HU08 — Editar Professor
   */
  public editar(id: number, input: EditarProfessorInput): Professor {
    return this.executarEdicao(
      id,
      (professor) => {
        const dadosAtualizados = new Professor({
          primeiroNome: input.primeiroNome,
          sobrenome: input.sobrenome,
          email: input.email,
          status: professor.status,
          dataCadastro: professor.dataCadastro,
        });
        dadosAtualizados.validarCamposObrigatorios();

        const emailNormalizado = dadosAtualizados.email;
        if (emailNormalizado !== professor.email) {
          const professorComMesmoEmail =
            this.professorDAO.buscarPorEmail(emailNormalizado);
          if (professorComMesmoEmail && professorComMesmoEmail.id !== professor.id) {
            throw new Error(this.mensagens.duplicidadeEdicao);
          }
        }

        professor.atualizarDados({
          primeiroNome: input.primeiroNome,
          sobrenome: input.sobrenome,
          email: input.email,
        });
      },
      (professor) => this.professorDAO.atualizar(professor)
    );
  }

  /**
   * HU12 — Reativar Professor (RF12, RN04, RNF03)
   */
  public reativar(id: number): Professor {
    return this.executarAtivacao(id, (professor) => {
      professor.ativar();
      this.professorDAO.atualizarStatus(id, 'ATIVO');
    });
  }

  /**
   * Monta o DTO do professor, incluindo `possuiHistorico` (usado pelo front
   * para decidir entre habilitar "Desativar" ou "Excluir").
   */
  private toDTO(professor: Professor): ProfessorDTO {
    return {
      id: professor.id,
      primeiroNome: professor.primeiroNome,
      sobrenome: professor.sobrenome,
      email: professor.email,
      status: professor.status,
      dataCadastro: professor.dataCadastro,
      dataAtualizacao: professor.dataAtualizacao,
      ...this.criarIndicadoresHistorico(professor.id),
    };
  }
}