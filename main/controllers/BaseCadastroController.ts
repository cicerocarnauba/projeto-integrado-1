export interface EntidadeCadastravel {
  id: number | null;
  status: 'ATIVO' | 'INATIVO';
  validarCamposObrigatorios(): void;
}

export interface MensagensCadastro {
  naoEncontrado: string;
  duplicidadeCadastro: string;
  duplicidadeEdicao: string;
  jaInativo: string;
  jaAtivo: string;
  editarInativo: string;
  pendenciaDesativar: string;
  pendenciaExcluir?: string;
  semHistoricoDesativar?: string;
}

/**
 * Padrão GoF Template Method — Classe base abstrata que define o esqueleto dos algoritmos
 * comuns de ciclo de vida dos cadastros (cadastrar, excluir e desativar), além dos fluxos
 * auxiliares de edição, ativação e indicadores de histórico.
 *
 * As subclasses concretas (ProfessorController, TurmaController, LivroController) implementam
 * os passos primitivos e os hooks específicos de suas entidades e regras de negócio.
 */
export abstract class BaseCadastroController<
  TEntidade extends EntidadeCadastravel,
  TCadastrarInput,
  TRetornoExclusao,
  TRetornoDesativacao,
> {
  protected abstract readonly mensagens: MensagensCadastro;

  protected abstract buscarEntidadePorId(id: number): TEntidade | null;
  protected abstract possuiHistorico(id: number): boolean;
  protected abstract possuiEmprestimoPendente(id: number): boolean;
  protected abstract excluirFisicamente(id: number): void;
  protected abstract aplicarDesativacao(id: number, entidade: TEntidade): void;

  /**
   * Padrão GoF Factory Method. O fluxo de cadastro chama este método para criar a
   * entidade. Cada controller concreto escolhe qual classe instanciar.
   */
  protected abstract instanciarCadastro(input: TCadastrarInput): TEntidade;
  protected abstract existeDuplicidadeCadastro(entidade: TEntidade): boolean;
  protected abstract persistirInsercao(entidade: TEntidade): TEntidade;

  protected abstract criarRetornoExclusao(
    id: number,
    entidade: TEntidade,
    acao: 'EXCLUIDO' | 'DESATIVADO'
  ): TRetornoExclusao;

  protected abstract criarRetornoDesativacao(entidade: TEntidade): TRetornoDesativacao;

  // Hooks opcionais que acomodam variações legítimas entre Professor, Turma e Livro.
  protected validarIdExclusao(_id: number): void {}
  protected validarIdDesativacao(_id: number): void {}

  protected validarAntesDeExcluir(id: number, _entidade: TEntidade): void {
    if (this.mensagens.pendenciaExcluir && this.possuiEmprestimoPendente(id)) {
      throw new Error(this.mensagens.pendenciaExcluir);
    }
  }

  protected validarAntesDeDesativar(id: number, _entidade: TEntidade): void {
    if (this.mensagens.semHistoricoDesativar && !this.possuiHistorico(id)) {
      throw new Error(this.mensagens.semHistoricoDesativar);
    }
  }

  /**
   * Template Method — Cadastro de entidade com validação, checagem de unicidade
   * e conversão de erro de UNIQUE constraint do SQLite em mensagem amigável.
   */
  public cadastrar(input: TCadastrarInput): TEntidade {
    const entidade = this.instanciarCadastro(input);
    entidade.validarCamposObrigatorios();

    if (this.existeDuplicidadeCadastro(entidade)) {
      throw new Error(this.mensagens.duplicidadeCadastro);
    }

    return this.executarComTratamentoUnicidade(
      () => this.persistirInsercao(entidade),
      this.mensagens.duplicidadeCadastro
    );
  }

  /**
   * Template Method — Exclusão de entidade:
   * Executa exclusão física quando não há histórico ou desativação lógica quando há histórico.
   */
  public excluir(id: number): TRetornoExclusao {
    this.validarIdExclusao(id);
    const entidade = this.obterEntidadeExistente(id);
    this.validarAntesDeExcluir(id, entidade);

    if (this.possuiHistorico(id)) {
      this.aplicarDesativacao(id, entidade);
      return this.criarRetornoExclusao(id, entidade, 'DESATIVADO');
    }

    this.excluirFisicamente(id);
    return this.criarRetornoExclusao(id, entidade, 'EXCLUIDO');
  }

  /**
   * Template Method — Desativação lógica manual de entidade ativa.
   */
  public desativar(id: number): TRetornoDesativacao {
    this.validarIdDesativacao(id);
    const entidade = this.obterEntidadeExistente(id);

    if (entidade.status !== 'ATIVO') {
      throw new Error(this.mensagens.jaInativo);
    }

    if (this.possuiEmprestimoPendente(id)) {
      throw new Error(this.mensagens.pendenciaDesativar);
    }

    this.validarAntesDeDesativar(id, entidade);
    this.aplicarDesativacao(id, entidade);
    return this.criarRetornoDesativacao(entidade);
  }

  /**
   * Esqueleto auxiliar para edição de entidade ativa com tratamento de unicidade.
   */
  protected executarEdicao(
    id: number,
    prepararEdicao: (entidade: TEntidade) => void,
    persistirAtualizacao: (entidade: TEntidade) => void,
    validarId?: () => void
  ): TEntidade {
    if (validarId) validarId();

    const entidade = this.obterEntidadeExistente(id);
    if (entidade.status !== 'ATIVO') {
      throw new Error(this.mensagens.editarInativo);
    }

    prepararEdicao(entidade);

    this.executarComTratamentoUnicidade(
      () => persistirAtualizacao(entidade),
      this.mensagens.duplicidadeEdicao
    );

    return entidade;
  }

  /**
   * Esqueleto auxiliar para ativação/reativação de entidade inativa.
   */
  protected executarAtivacao(
    id: number,
    aplicarAtivacao: (entidade: TEntidade) => void,
    validarEntrada?: () => void
  ): TEntidade {
    if (validarEntrada) validarEntrada();

    const entidade = this.obterEntidadeExistente(id);
    if (entidade.status === 'ATIVO') {
      throw new Error(this.mensagens.jaAtivo);
    }

    aplicarAtivacao(entidade);
    return entidade;
  }

  protected obterEntidadeExistente(id: number): TEntidade {
    const entidade = this.buscarEntidadePorId(id);
    if (!entidade) {
      throw new Error(this.mensagens.naoEncontrado);
    }
    return entidade;
  }

  protected executarComTratamentoUnicidade<R>(operacao: () => R, mensagemDuplicidade: string): R {
    try {
      return operacao();
    } catch (error) {
      const msg = (error as Error).message ?? '';
      if (msg.includes('UNIQUE constraint failed')) {
        throw new Error(mensagemDuplicidade);
      }
      throw error;
    }
  }

  protected criarIndicadoresHistorico(id: number | null): {
    possuiHistorico: boolean;
    possuiEmprestimoPendente: boolean;
  } {
    return {
      possuiHistorico: id !== null && this.possuiHistorico(id),
      possuiEmprestimoPendente: id !== null && this.possuiEmprestimoPendente(id),
    };
  }
}
