import { Livro } from '../entities/Livro.ts';
import { LivroDAO } from '../daos/LivroDAO.ts';
import {
  BaseCadastroController,
  type MensagensCadastro,
} from './BaseCadastroController.ts';

export interface CadastrarLivroInput {
  titulo: string;
  editora: string;
  quantidadeTotal: number;
}

export interface ConsultarLivroInput {
  titulo?: string;
  editora?: string;
  termo?: string;
  incluirInativos?: boolean;
}

export interface EditarLivroInput {
  id: number;
  titulo: string;
  editora: string;
  quantidadeTotal: number;
}

export interface LivroConsultaDTO {
  id: number | null;
  titulo: string;
  editora: string;
  quantidadeTotal: number;
  quantidadeEmprestada: number;
  saldoDisponivel: number;
  status: 'ATIVO' | 'INATIVO';
  dataCadastro: Date;
  dataAtualizacao: Date;
  possuiHistorico: boolean;
  possuiEmprestimoPendente: boolean;
}

export interface ResultadoExclusaoLivroDTO {
  acao: 'EXCLUIDO' | 'DESATIVADO';
  mensagem: string;
  id: number;
  livro?: LivroConsultaDTO;
}

export interface DesativarLivroDTO {
  mensagem: string;
  livro: LivroConsultaDTO;
}

export interface AtivarLivroDTO {
  mensagem: string;
  livro: LivroConsultaDTO;
}

// GRASP Controller / Creator e subclasse concreta do GoF Template Method (BaseCadastroController)
export class LivroController extends BaseCadastroController<
  Livro,
  CadastrarLivroInput,
  ResultadoExclusaoLivroDTO,
  DesativarLivroDTO
> {
  private livroDAO: LivroDAO;

  protected readonly mensagens: MensagensCadastro = {
    naoEncontrado: 'Livro não encontrado no acervo.',
    duplicidadeCadastro:
      'Já existe um livro cadastrado com este título e editora. Informe um título ou editora diferente.',
    duplicidadeEdicao:
      'Já existe outro livro cadastrado com este título e editora. Informe um título ou editora diferente.',
    jaInativo: 'Apenas livros com status "Ativo" podem ser desativados.',
    jaAtivo: 'Este livro já está ativo.',
    editarInativo:
      'Apenas livros com status "Ativo" podem ser editados. Livros inativos precisam ser reativados primeiro.',
    pendenciaDesativar:
      'Não é possível desativar este livro, pois ele possui empréstimos pendentes.',
  };

  constructor(livroDAO: LivroDAO) {
    super();
    this.livroDAO = livroDAO;
  }

  protected buscarEntidadePorId(id: number): Livro | null {
    return this.livroDAO.buscarPorId(id);
  }

  protected possuiHistorico(id: number): boolean {
    return this.livroDAO.possuiHistoricoEmprestimos(id);
  }

  protected possuiEmprestimoPendente(id: number): boolean {
    return this.livroDAO.possuiEmprestimoPendente(id);
  }

  protected excluirFisicamente(id: number): void {
    this.livroDAO.excluir(id);
  }

  protected aplicarDesativacao(_id: number, livro: Livro): void {
    livro.desativar();
    this.livroDAO.atualizar(livro);
  }

  protected override instanciarCadastro(input: CadastrarLivroInput): Livro {
    return new Livro({
      titulo: input.titulo,
      editora: input.editora,
      quantidadeTotal: input.quantidadeTotal,
    });
  }

  protected existeDuplicidadeCadastro(livro: Livro): boolean {
    return Boolean(
      this.livroDAO.buscarPorTituloEEditora(
        livro.getTituloNormalizado(),
        livro.getEditoraNormalizada()
      )
    );
  }

  protected persistirInsercao(livro: Livro): Livro {
    return this.livroDAO.inserir(livro);
  }

  protected override validarIdExclusao(id: number): void {
    if (!id || !Number.isInteger(id) || id <= 0) {
      throw new Error('ID do livro inválido para exclusão.');
    }
  }

  protected override validarIdDesativacao(id: number): void {
    if (!id || !Number.isInteger(id) || id <= 0) {
      throw new Error('ID do livro inválido para desativação.');
    }
  }

  protected criarRetornoExclusao(
    id: number,
    livro: Livro,
    acao: 'EXCLUIDO' | 'DESATIVADO'
  ): ResultadoExclusaoLivroDTO {
    if (acao === 'DESATIVADO') {
      return {
        acao: 'DESATIVADO',
        mensagem:
          'Livro possui histórico de empréstimos e foi desativado para preservar os registros.',
        id,
        livro: this.toDTO(livro),
      };
    }

    return {
      acao: 'EXCLUIDO',
      mensagem: 'Livro excluído com sucesso do acervo.',
      id,
    };
  }

  protected criarRetornoDesativacao(livro: Livro): DesativarLivroDTO {
    return {
      mensagem: 'Livro desativado com sucesso.',
      livro: this.toDTO(livro),
    };
  }

  /**
   * RF04 — Consultar Livro
   * - Retorna a listagem dos livros de acordo com os filtros informados (título, editora ou termo geral).
   * - Por padrão retorna apenas livros ATIVOS. Se `incluirInativos: true`, inclui também INATIVOS (RN04).
   * - Inclui o cálculo do saldo disponível em cada livro (RN03: saldo = quantidadeTotal - quantidadeEmprestada).
   * - Buscas tratam equivalência ignorando caixa e espaços extras (RNF04).
   */
  public consultar(input?: ConsultarLivroInput): LivroConsultaDTO[] {
    const filtro = input ?? {};
    const livros = this.livroDAO.consultar({
      titulo: filtro.titulo,
      editora: filtro.editora,
      termo: filtro.termo,
      incluirInativos: filtro.incluirInativos,
    });

    return livros.map((livro) => this.toDTO(livro));
  }

  /**
   * RF02 — Editar Livro
   */
  public editar(input: EditarLivroInput): LivroConsultaDTO {
    const livro = this.executarEdicao(
      input.id,
      (entidade) => {
        const tituloNorm = (input.titulo ?? '').trim().toLowerCase();
        const editoraNorm = (input.editora ?? '').trim().toLowerCase();
        const livroExistente = this.livroDAO.buscarPorTituloEEditora(
          tituloNorm,
          editoraNorm
        );

        if (livroExistente && livroExistente.id !== entidade.id) {
          throw new Error(this.mensagens.duplicidadeEdicao);
        }

        entidade.editar({
          titulo: input.titulo,
          editora: input.editora,
          quantidadeTotal: input.quantidadeTotal,
        });
      },
      (entidade) => this.livroDAO.atualizar(entidade),
      () => {
        if (!input.id || !Number.isInteger(input.id)) {
          throw new Error('ID do livro inválido para edição.');
        }
      }
    );

    return this.toDTO(livro);
  }

  /**
   * HU05 — Ativar Livro
   */
  public ativar(id: number, quantidadeTotal: number): AtivarLivroDTO {
    const livro = this.executarAtivacao(
      id,
      (entidade) => {
        entidade.ativar(quantidadeTotal);
        this.livroDAO.atualizar(entidade);
      },
      () => {
        if (!id || !Number.isInteger(id) || id <= 0) {
          throw new Error('ID do livro inválido para ativação.');
        }

        if (
          quantidadeTotal === undefined ||
          quantidadeTotal === null ||
          typeof quantidadeTotal !== 'number' ||
          isNaN(quantidadeTotal)
        ) {
          throw new Error('Informe a nova quantidade de exemplares para ativar o livro.');
        }

        if (!Number.isInteger(quantidadeTotal) || quantidadeTotal <= 0) {
          throw new Error('A quantidade deve ser um número inteiro maior que zero.');
        }
      }
    );

    return {
      mensagem: 'Livro ativado com sucesso.',
      livro: this.toDTO(livro),
    };
  }

  /**
   * Monta o DTO do livro, incluindo `possuiHistorico` (usado pelo front
   * para decidir entre habilitar "Desativar" ou "Excluir").
   */
  private toDTO(livro: Livro): LivroConsultaDTO {
    return {
      id: livro.id,
      titulo: livro.titulo,
      editora: livro.editora,
      quantidadeTotal: livro.quantidadeTotal,
      quantidadeEmprestada: livro.quantidadeEmprestada,
      saldoDisponivel: livro.getSaldoDisponivel(),
      status: livro.status,
      dataCadastro: livro.dataCadastro,
      dataAtualizacao: livro.dataAtualizacao,
      ...this.criarIndicadoresHistorico(livro.id),
    };
  }
}
