import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const temp = mkdtempSync(join(tmpdir(), 'winterrelief-domain-'));
try {
  const source = readFileSync(new URL('../src/domain.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, strict: true },
    reportDiagnostics: true,
  });
  const errors = (compiled.diagnostics || []).filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw new Error(errors.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')).join('\n'));
  const modulePath = join(temp, 'domain.cjs');
  writeFileSync(modulePath, compiled.outputText, 'utf8');
  const requireFromScript = createRequire(import.meta.url);
  const { priorityScore, rankNeeds, reserveStock, finishDelivery } = requireFromScript(modulePath);

  const need = (id, urgency) => ({ id, shelter: 'Test', area: 'Jaipur', item: 'Blanket', quantity: 30, peopleAffected: 40, urgency, shortageDays: 2, status: 'OPEN', createdAt: '2026-12-20T00:00:00.000Z' });
  assert.ok(priorityScore(need('1', 'Critical')) > priorityScore(need('2', 'Medium')));
  assert.equal(rankNeeds([need('m', 'Medium'), need('c', 'Critical')])[0].id, 'c');
  assert.equal(rankNeeds([{ ...need('a', 'Critical'), status: 'ALLOCATED' }]).length, 0);

  const stock = { id: '1', centre: 'Depot', item: 'Blanket', area: 'Jaipur', quantity: 10, reserved: 2 };
  assert.equal(reserveStock(stock, 3).reserved, 5);
  assert.throws(() => reserveStock(stock, 9), /Not enough/);

  const delivery = { id: 'd', needId: 'n', stockId: 's', shelter: 'Test', volunteer: 'V', item: 'Blanket', quantity: 2, status: 'PICKED_UP', eta: 'Today', verificationCode: '4821', createdAt: 'now' };
  assert.equal(finishDelivery(delivery, '4821').status, 'DELIVERED');
  assert.throws(() => finishDelivery(delivery, '0000'), /does not match/);
  console.log('Domain smoke tests passed: priority, ranking, reservation guard and delivery handoff.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
