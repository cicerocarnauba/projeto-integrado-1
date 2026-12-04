import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {
  BaseCadastroController,
  type EntidadeCadastravel,
  type MensagensCadastro,
} from '../main/controllers/BaseCadastroController.ts';
import { ProfessorController } from '../main/controllers/ProfessorController.ts';
import { ProfessorDAO } from '../main/daos/ProfessorDAO.ts';
import { TurmaController } from '../main/controllers/TurmaController.ts';
import { TurmaDAO } from '../main/daos/TurmaDAO.ts';
import { LivroController } from '../main/controllers/LivroController.ts';
import { LivroDAO } from '../main/daos/LivroDAO.ts';

class EntidadeFalsa implements EntidadeCadastravel {
  id: number | null;
  nome: string;
  status: 'ATIVO' | 'INATIVO';
  private log?: string[];

  constructor(props: {
    id?: number | null;
    nome: string;
    status?: 'ATIVO' | 'INATIVO';
    log?: string[];
  }) {
    this.id = props.id ?? null;
    this.nome = props.nome.trim();
    this.status = props.status ?? 'ATIVO';
    this.log = props.log;
  }

  public validarCamposObrigatorios(): void {
    this.log?.push('validarCamposObrigatorios');
    if (!this.nome) {
      throw new Error('Nome obrigatório.');
    }
  }
}

class ControladorFakeTemplate extends BaseCadastroController<
  EntidadeFalsa,
  { nome: string },
  { acao: 'EXCLUIDO' | 'DESATIVADO'; id: number },
  EntidadeFalsa
> {
  public readonly passosExecutados: string[] = [];
  public entidadeAtual: EntidadeFalsa | null = null;
  public temHistorico = false;
  public temPendencia = false;
  public duplicadoNoCadastro = false;
  public erroSqliteUnicoAoInserir = false;
  public erroSqliteUnicoAoAtualizar = false;

  protected readonly mensagens: MensagensCadastro = {
    naoEncontrado: 'Registro não encontrado.',
    duplicidadeCadastro: 'Registro duplicado no cadastro.',
    duplicidadeEdicao: 'Registro duplicado na edição.',
    jaInativo: 'Registro já está inativo.',
    jaAtivo: 'Registro já está ativo.',
    editarInativo: 'Registro inativo não pode ser editado.',
    pendenciaDesativar: 'Possui empréstimo pendente ao desativar.',
    pendenciaExcluir: 'Possui empréstimo pendente ao excluir.',
    semHistoricoDesativar: 'Não possui histórico para desativar.',
  };

  protected override validarIdExclusao(id: number): void {
    this.passosExecutados.push(`validarIdExclusao(${id})`);
    if (id <= 0) throw new Error('ID inválido na exclusão.');
  }

  protected override validarIdDesativacao(id: number): void {
    this.passosExecutados.push(`validarIdDesativacao(${id})`);
    if (id <= 0) throw new Error('ID inválido na desativação.');
  }

  protected buscarEntidadePorId(id: number): EntidadeFalsa | null {
    this.passosExecutados.push(`buscarEntidadePorId(${id})`);
    return this.entidadeAtual?.id === id ? this.entidadeAtual : null;
  }

  protected possuiHistorico(id: number): boolean {
    this.passosExecutados.push(`possuiHistorico(${id})`);
    return this.temHistorico;
  }

  protected possuiEmprestimoPendente(id: number): boolean {
    this.passosExecutados.push(`possuiEmprestimoPendente(${id})`);
    return this.temPendencia;
  }

  protected excluirFisicamente(id: number): void {
    this.passosExecutados.push(`excluirFisicamente(${id})`);
    this.entidadeAtual = null;
  }

  protected aplicarDesativacao(id: number, entidade: EntidadeFalsa): void {
    this.passosExecutados.push(`aplicarDesativacao(${id})`);
    entidade.status = 'INATIVO';
  }

  protected instanciarCadastro(input: { nome: string }): EntidadeFalsa {
    this.passosExecutados.push('instanciarCadastro');
    return new EntidadeFalsa({ nome: input.nome, log: this.passosExecutados });
  }

  protected existeDuplicidadeCadastro(): boolean {
    this.passosExecutados.push('existeDuplicidadeCadastro');
    return this.duplicadoNoCadastro;
  }

  protected persistirInsercao(entidade: EntidadeFalsa): EntidadeFalsa {
    this.passosExecutados.push('persistirInsercao');
    if (this.erroSqliteUnicoAoInserir) {
      throw new Error('SqliteError: UNIQUE constraint failed: fake.nome');
    }
    entidade.id = 1;
    this.entidadeAtual = entidade;
    return entidade;
  }

  protected criarRetornoExclusao(
    id: number,
    _entidade: EntidadeFalsa,
    acao: 'EXCLUIDO' | 'DESATIVADO'
  ): { acao: 'EXCLUIDO' | 'DESATIVADO'; id: number } {
    this.passosExecutados.push(`criarRetornoExclusao(${acao})`);
    return { acao, id };
  }

  protected criarRetornoDesativacao(entidade: EntidadeFalsa): EntidadeFalsa {
    this.passosExecutados.push('criarRetornoDesativacao');
    return entidade;
  }

  public editarRegistro(id: number, novoNome: string): EntidadeFalsa {
    return this.executarEdicao(
      id,
      (entidade) => {
        entidade.nome = novoNome;
        entidade.validarCamposObrigatorios();
      },
      () => {
        if (this.erroSqliteUnicoAoAtualizar) {
          throw new Error('SqliteError: UNIQUE constraint failed: fake.nome');
        }
      }
    );
  }

  public montarIndicadores(id: number | null) {
    return this.criarIndicadoresHistorico(id);
  }
}

describe('Padrão GoF Template Method — BaseCadastroController', () => {
  it('executa a sequência exata do Template Method cadastrar e trata erro UNIQUE do SQLite', () => {
    const ctrl = new ControladorFakeTemplate();
    const criado = ctrl.cadastrar({ nome: 'Exemplo' });

    assert.equal(criado.id, 1);
    assert.deepEqual(ctrl.passosExecutados, [
      'instanciarCadastro',
      'validarCamposObrigatorios',
      'existeDuplicidadeCadastro',
      'persistirInsercao',
    ]);

    // Em caso de race condition no SQLite (UNIQUE constraint failed), mapeia para mensagem amigável
    ctrl.passosExecutados.length = 0;
    ctrl.erroSqliteUnicoAoInserir = true;
    assert.throws(
      () => ctrl.cadastrar({ nome: 'Outro' }),
      /Registro duplicado no cadastro\./
    );
  });

  it('executa os hooks de excluir na ordem correta (exclusão física vs desativação lógica)', () => {
    const ctrl = new ControladorFakeTemplate();
    ctrl.entidadeAtual = new EntidadeFalsa({ id: 7, nome: 'Item 7' });

    // Sem histórico e sem pendência -> exclusão física
    const resExclusao = ctrl.excluir(7);
    assert.deepEqual(resExclusao, { acao: 'EXCLUIDO', id: 7 });
    assert.deepEqual(ctrl.passosExecutados, [
      'validarIdExclusao(7)',
      'buscarEntidadePorId(7)',
      'possuiEmprestimoPendente(7)',
      'possuiHistorico(7)',
      'excluirFisicamente(7)',
      'criarRetornoExclusao(EXCLUIDO)',
    ]);

    // Com histórico -> desativação lógica
    ctrl.passosExecutados.length = 0;
    ctrl.entidadeAtual = new EntidadeFalsa({ id: 8, nome: 'Item 8' });
    ctrl.temHistorico = true;
    const resDesativacao = ctrl.excluir(8);
    assert.deepEqual(resDesativacao, { acao: 'DESATIVADO', id: 8 });
    assert.equal(ctrl.entidadeAtual.status, 'INATIVO');
    assert.deepEqual(ctrl.passosExecutados, [
      'validarIdExclusao(8)',
      'buscarEntidadePorId(8)',
      'possuiEmprestimoPendente(8)',
      'possuiHistorico(8)',
      'aplicarDesativacao(8)',
      'criarRetornoExclusao(DESATIVADO)',
    ]);
  });

  it('executa os hooks de desativar na ordem correta e bloqueia conforme regras', () => {
    const ctrl = new ControladorFakeTemplate();
    ctrl.entidadeAtual = new EntidadeFalsa({ id: 5, nome: 'Item 5' });
    ctrl.temHistorico = true;

    const desativado = ctrl.desativar(5);
    assert.equal(desativado.status, 'INATIVO');
    assert.deepEqual(ctrl.passosExecutados, [
      'validarIdDesativacao(5)',
      'buscarEntidadePorId(5)',
      'possuiEmprestimoPendente(5)',
      'possuiHistorico(5)',
      'aplicarDesativacao(5)',
      'criarRetornoDesativacao',
    ]);
  });

  it('trata UNIQUE constraint failed na edição e calcula indicadores de histórico', () => {
    const ctrl = new ControladorFakeTemplate();
    ctrl.entidadeAtual = new EntidadeFalsa({ id: 3, nome: 'Original' });
    ctrl.erroSqliteUnicoAoAtualizar = true;

    assert.throws(
      () => ctrl.editarRegistro(3, 'Duplicado'),
      /Registro duplicado na edição\./
    );

    ctrl.temHistorico = true;
    ctrl.temPendencia = false;
    assert.deepEqual(ctrl.montarIndicadores(3), {
      possuiHistorico: true,
      possuiEmprestimoPendente: false,
    });
    assert.deepEqual(ctrl.montarIndicadores(null), {
      possuiHistorico: false,
      possuiEmprestimoPendente: false,
    });
  });
});

describe('Padrão GoF Template Method — Integração com Controllers reais', () => {
  let db: Database.Database;
  let professorController: ProfessorController;
  let turmaController: TurmaController;
  let livroController: LivroController;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE professor (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        primeiro_nome TEXT NOT NULL,
        sobrenome TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'INATIVO')),
        data_cadastro TEXT NOT NULL,
        data_atualizacao TEXT NOT NULL
      );
      CREATE TABLE turma (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'INATIVO')),
        data_cadastro TEXT NOT NULL,
        data_atualizacao TEXT NOT NULL
      );
      CREATE UNIQUE INDEX idx_turma_nome_unique ON turma(LOWER(TRIM(nome)));
      CREATE TABLE livro (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        titulo TEXT NOT NULL,
        editora TEXT NOT NULL,
        quantidade_total INTEGER NOT NULL,
        quantidade_emprestada INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'INATIVO')),
        data_cadastro TEXT NOT NULL,
        data_atualizacao TEXT NOT NULL
      );
      CREATE UNIQUE INDEX idx_livro_titulo_editora_unique
        ON livro(LOWER(TRIM(titulo)), LOWER(TRIM(editora)));
      CREATE TABLE emprestimo (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        professor_id INTEGER NOT NULL,
        turma_id INTEGER NOT NULL,
        data_retirada TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDENTE'
      );
      CREATE TABLE item_emprestimo (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        emprestimo_id INTEGER NOT NULL,
        livro_id INTEGER NOT NULL,
        quantidade_retirada INTEGER NOT NULL,
        quantidade_devolvida INTEGER NOT NULL DEFAULT 0,
        quantidade_perdida INTEGER NOT NULL DEFAULT 0,
        quantidade_danificada INTEGER NOT NULL DEFAULT 0
      );
    `);

    professorController = new ProfessorController(new ProfessorDAO(db));
    turmaController = new TurmaController(new TurmaDAO(db));
    livroController = new LivroController(new LivroDAO(db));
  });

  afterEach(() => db.close());

  it('ProfessorController, TurmaController e LivroController herdam de BaseCadastroController', () => {
    assert.ok(professorController instanceof BaseCadastroController);
    assert.ok(turmaController instanceof BaseCadastroController);
    assert.ok(livroController instanceof BaseCadastroController);
  });

  it('preserva variações específicas entre Professor/Turma e Livro via hooks do Template', () => {
    const prof = professorController.cadastrar({
      primeiroNome: 'Ana',
      sobrenome: 'Lima',
      email: 'ana@escola.com',
    });
    const turma = turmaController.cadastrar({ nome: 'Pré I' });
    const livro = livroController.cadastrar({
      titulo: 'Sítio do Picapau Amarelo',
      editora: 'Globo',
      quantidadeTotal: 4,
    });

    // Professor e Turma exigem histórico para desativação manual; Livro permite desativar sem histórico
    assert.throws(() => professorController.desativar(prof.id!), /não possui histórico/);
    assert.throws(() => turmaController.desativar(turma.id!), /não possui histórico/);
    const livroDesativado = livroController.desativar(livro.id!);
    assert.equal(livroDesativado.livro.status, 'INATIVO');

    // Reativa livro e registra empréstimo pendente envolvendo todos
    livroController.ativar(livro.id!, 4);
    db.prepare(`UPDATE livro SET quantidade_emprestada = 1 WHERE id = ?`).run(livro.id);
    db.prepare(
      `INSERT INTO emprestimo (id, professor_id, turma_id, data_retirada, status) VALUES (1, ?, ?, ?, 'PENDENTE')`
    ).run(prof.id, turma.id, new Date().toISOString());
    db.prepare(
      `INSERT INTO item_emprestimo (emprestimo_id, livro_id, quantidade_retirada) VALUES (1, ?, 1)`
    ).run(livro.id);

    // Professor e Turma bloqueiam exclusão com pendência; Livro desativa logicamente preservando o histórico
    assert.throws(() => professorController.excluir(prof.id!), /empréstimos pendentes/);
    assert.throws(() => turmaController.excluir(turma.id!), /empréstimos pendentes/);
    const livroExclusao = livroController.excluir(livro.id!);
    assert.equal(livroExclusao.acao, 'DESATIVADO');
    assert.equal(livroExclusao.livro?.status, 'INATIVO');
  });
});
