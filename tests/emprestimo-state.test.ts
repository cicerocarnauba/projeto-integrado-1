import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { Emprestimo } from '../main/entities/Emprestimo.ts';
import { ItemEmprestimo } from '../main/entities/ItemEmprestimo.ts';
import {
  CanceladoState,
  ConcluidoState,
  PendenteState,
  criarEstadoEmprestimo,
} from '../main/entities/states/index.ts';
import { EmprestimoDAO } from '../main/daos/EmprestimoDAO.ts';
import { LivroDAO } from '../main/daos/LivroDAO.ts';
import { ProfessorDAO } from '../main/daos/ProfessorDAO.ts';
import { TurmaDAO } from '../main/daos/TurmaDAO.ts';
import { EmprestimoController } from '../main/controllers/EmprestimoController.ts';

describe('Padrão GoF State — Ciclo de vida do Empréstimo', () => {
  function criarEmprestimoPendente(retiradaItem1 = 3, retiradaItem2 = 2) {
    return Emprestimo.criarNovo({
      professorId: 1,
      turmaId: 1,
      itens: [
        new ItemEmprestimo({ id: 10, emprestimoId: 1, livroId: 1, quantidadeRetirada: retiradaItem1 }),
        new ItemEmprestimo({ id: 11, emprestimoId: 1, livroId: 2, quantidadeRetirada: retiradaItem2 }),
      ],
    });
  }

  describe('Inicialização e fábrica de estados', () => {
    it('inicia por padrão em PendenteState ao criar novo empréstimo', () => {
      const emprestimo = criarEmprestimoPendente();
      assert.equal(emprestimo.status, 'PENDENTE');
      assert.ok(emprestimo.getEstado() instanceof PendenteState);
    });

    it('instancia o estado concreto correspondente para cada StatusEmprestimo persistido', () => {
      assert.ok(criarEstadoEmprestimo('PENDENTE') instanceof PendenteState);
      assert.ok(criarEstadoEmprestimo('CONCLUIDO') instanceof ConcluidoState);
      assert.ok(criarEstadoEmprestimo('CANCELADO') instanceof CanceladoState);

      const concluido = new Emprestimo({ professorId: 1, turmaId: 1, status: 'CONCLUIDO' });
      assert.ok(concluido.getEstado() instanceof ConcluidoState);

      const cancelado = new Emprestimo({ professorId: 1, turmaId: 1, status: 'CANCELADO' });
      assert.ok(cancelado.getEstado() instanceof CanceladoState);
    });

    it('rejeita status inválido ou alteração de estado nula', () => {
      assert.throws(
        () => new Emprestimo({ professorId: 1, turmaId: 1, status: 'DESCONHECIDO' as any }),
        /Status de empréstimo inválido/
      );

      const emprestimo = criarEmprestimoPendente();
      assert.throws(
        () => { emprestimo.status = 'OUTRO' as any; },
        /Status de empréstimo inválido/
      );
      assert.throws(
        () => emprestimo.alterarEstado(null as any),
        /O estado do empréstimo não pode ser nulo/
      );
    });
  });

  describe('Transições a partir de PendenteState', () => {
    it('permanece em PendenteState após devolução parcial e transiciona para ConcluidoState ao zerar pendências', () => {
      const emprestimo = criarEmprestimoPendente(3, 2);

      // Devolução parcial no item 10
      const item10 = emprestimo.devolverItem(10, 2);
      assert.equal(item10.quantidadeDevolvida, 2);
      assert.equal(emprestimo.status, 'PENDENTE');
      assert.ok(emprestimo.getEstado() instanceof PendenteState);

      // Conclui item 10 com perda, mas item 11 ainda está pendente
      emprestimo.devolverItem(10, 0, 1, 0);
      assert.equal(emprestimo.status, 'PENDENTE');
      assert.ok(emprestimo.getEstado() instanceof PendenteState);

      // Conclui item 11 -> deve transicionar automaticamente para ConcluidoState
      const item11 = emprestimo.devolverItem(11, 1, 0, 1);
      assert.equal(item11.isTotalmenteBaixado(), true);
      assert.equal(emprestimo.status, 'CONCLUIDO');
      assert.ok(emprestimo.getEstado() instanceof ConcluidoState);
    });

    it('rejeita devolução de item inexistente ou já baixado mantendo PendenteState', () => {
      const emprestimo = criarEmprestimoPendente(2, 2);

      assert.throws(() => emprestimo.devolverItem(999, 1), /Item de empréstimo não encontrado/);
      assert.ok(emprestimo.getEstado() instanceof PendenteState);

      emprestimo.devolverItem(10, 2);
      assert.throws(() => emprestimo.devolverItem(10, 1), /já foi totalmente devolvido ou baixado/);
      assert.ok(emprestimo.getEstado() instanceof PendenteState);
    });

    it('transiciona de PendenteState para CanceladoState ao cancelar sem baixas', () => {
      const emprestimo = criarEmprestimoPendente();
      emprestimo.cancelar();

      assert.equal(emprestimo.status, 'CANCELADO');
      assert.ok(emprestimo.getEstado() instanceof CanceladoState);
    });

    it('bloqueia cancelamento se houver qualquer baixa e mantém PendenteState', () => {
      const emprestimo = criarEmprestimoPendente();
      emprestimo.devolverItem(10, 1);

      assert.throws(
        () => emprestimo.cancelar(),
        /devolução, perda ou avaria registrada/
      );
      assert.equal(emprestimo.status, 'PENDENTE');
      assert.ok(emprestimo.getEstado() instanceof PendenteState);
    });
  });

  describe('Comportamento em ConcluidoState e CanceladoState', () => {
    it('ConcluidoState bloqueia devoluções e cancelamentos e preserva compatibilidade de recálculo', () => {
      const emprestimo = criarEmprestimoPendente(2, 0);
      emprestimo.devolverItem(10, 2);
      assert.ok(emprestimo.getEstado() instanceof ConcluidoState);

      assert.throws(
        () => emprestimo.devolverItem(10, 1),
        /Apenas empréstimos com status "Pendente" podem receber devoluções\./
      );
      assert.throws(
        () => emprestimo.cancelar(),
        /Apenas empréstimos com status "Pendente" podem ser cancelados\./
      );
      assert.ok(emprestimo.getEstado() instanceof ConcluidoState);

      // Caso haja inconsistência manual nos itens, recalcularStatus reverte para PendenteState
      emprestimo.itens[0].quantidadeDevolvida = 1;
      emprestimo.recalcularStatus();
      assert.equal(emprestimo.status, 'PENDENTE');
      assert.ok(emprestimo.getEstado() instanceof PendenteState);
    });

    it('CanceladoState bloqueia devoluções e cancelamentos e ignora recalcularStatus', () => {
      const emprestimo = criarEmprestimoPendente(2, 2);
      emprestimo.cancelar();
      assert.ok(emprestimo.getEstado() instanceof CanceladoState);

      assert.throws(
        () => emprestimo.devolverItem(10, 1),
        /Apenas empréstimos com status "Pendente" podem receber devoluções\./
      );
      assert.throws(
        () => emprestimo.cancelar(),
        /Apenas empréstimos com status "Pendente" podem ser cancelados\./
      );

      emprestimo.recalcularStatus();
      assert.equal(emprestimo.status, 'CANCELADO');
      assert.ok(emprestimo.getEstado() instanceof CanceladoState);
    });
  });

  describe('Encapsulamento e compatibilidade com IPC / serialização', () => {
    it('sincroniza atribuição direta de status com a instância de State subjacente', () => {
      const emprestimo = criarEmprestimoPendente();
      assert.ok(emprestimo.getEstado() instanceof PendenteState);

      emprestimo.status = 'CONCLUIDO';
      assert.ok(emprestimo.getEstado() instanceof ConcluidoState);

      emprestimo.status = 'CANCELADO';
      assert.ok(emprestimo.getEstado() instanceof CanceladoState);

      emprestimo.status = 'PENDENTE';
      assert.ok(emprestimo.getEstado() instanceof PendenteState);
    });

    it('preserva status em spread, JSON e structuredClone sem vazar o objeto de estado interno', () => {
      const emprestimo = criarEmprestimoPendente();
      const clonado = structuredClone(emprestimo) as Record<string, unknown>;
      const espalhado = { ...emprestimo } as Record<string, unknown>;
      const serializado = JSON.parse(JSON.stringify(emprestimo)) as Record<string, unknown>;

      for (const copia of [clonado, espalhado, serializado]) {
        assert.equal(copia.status, 'PENDENTE');
        assert.equal('estado' in copia, false);
        assert.equal('#estado' in copia, false);
      }

      assert.deepEqual(
        Object.keys(emprestimo).sort(),
        ['dataRetirada', 'id', 'itens', 'professorId', 'status', 'turmaId']
      );
    });
  });

  describe('Integração com DAO e Controller', () => {
    let db: Database.Database;
    let emprestimoDAO: EmprestimoDAO;
    let controller: EmprestimoController;

    beforeEach(() => {
      db = new Database(':memory:');
      db.pragma('foreign_keys = ON');
      db.exec(`
        CREATE TABLE professor (
          id INTEGER PRIMARY KEY, primeiro_nome TEXT NOT NULL, sobrenome TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE, status TEXT NOT NULL,
          data_cadastro TEXT NOT NULL, data_atualizacao TEXT NOT NULL
        );
        CREATE TABLE turma (
          id INTEGER PRIMARY KEY, nome TEXT NOT NULL, status TEXT NOT NULL,
          data_cadastro TEXT NOT NULL, data_atualizacao TEXT NOT NULL
        );
        CREATE TABLE livro (
          id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, editora TEXT NOT NULL,
          quantidade_total INTEGER NOT NULL, quantidade_emprestada INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL, data_cadastro TEXT NOT NULL, data_atualizacao TEXT NOT NULL
        );
        CREATE TABLE emprestimo (
          id INTEGER PRIMARY KEY,
          professor_id INTEGER NOT NULL REFERENCES professor(id),
          turma_id INTEGER NOT NULL REFERENCES turma(id),
          data_retirada TEXT NOT NULL,
          data_devolucao TEXT,
          status TEXT NOT NULL CHECK (status IN ('PENDENTE', 'CONCLUIDO', 'CANCELADO'))
        );
        CREATE TABLE item_emprestimo (
          id INTEGER PRIMARY KEY,
          emprestimo_id INTEGER NOT NULL REFERENCES emprestimo(id),
          livro_id INTEGER NOT NULL REFERENCES livro(id),
          quantidade_retirada INTEGER NOT NULL,
          quantidade_devolvida INTEGER NOT NULL DEFAULT 0,
          quantidade_perdida INTEGER NOT NULL DEFAULT 0,
          quantidade_danificada INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO professor VALUES (1, 'Maria', 'Silva', 'maria@escola.com', 'ATIVO', '2026-01-01', '2026-01-01');
        INSERT INTO turma VALUES (1, 'Maternal A', 'ATIVO', '2026-01-01', '2026-01-01');
        INSERT INTO livro VALUES (1, 'Livro A', 'Editora A', 10, 0, 'ATIVO', '2026-01-01', '2026-01-01');
      `);

      emprestimoDAO = new EmprestimoDAO(db);
      controller = new EmprestimoController(
        emprestimoDAO,
        new LivroDAO(db),
        new ProfessorDAO(db),
        new TurmaDAO(db)
      );
    });

    afterEach(() => db.close());

    it('reidrata o estado correto a partir do banco durante devolução e cancelamento', () => {
      const realizado = controller.realizar({
        professorId: 1,
        turmaId: 1,
        itens: [{ livroId: 1, quantidade: 2 }],
      });
      assert.ok(realizado.getEstado() instanceof PendenteState);

      controller.devolverItem(realizado.id!, realizado.itens[0].id!, 2);
      const aposConclusao = emprestimoDAO.buscarPorId(realizado.id!)!;
      assert.equal(aposConclusao.status, 'CONCLUIDO');
      assert.ok(aposConclusao.getEstado() instanceof ConcluidoState);

      assert.throws(
        () => controller.cancelar(realizado.id!),
        /Apenas empréstimos com status "Pendente" podem ser cancelados\./
      );
    });
  });
});
