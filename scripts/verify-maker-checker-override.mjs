import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluateMakerCheckerApproval } from '../apps/api/src/cba/approval-policy.util.ts';

const actorId = 'user-admin-1';
const independent = { actorId, roles: ['wage_scale_approver'], createdBy: 'maker-1', submittedBy: 'maker-1', lastEditedBy: 'maker-1' };

test('independent authorised checker can approve without an override', () => {
  const result = evaluateMakerCheckerApproval(independent);
  assert.deepEqual(result, { allowed: true, makerCheckerOverride: false, reasonRequired: false, matchingMakerFields: [] });
});

test('ordinary approver who created, submitted or edited the version remains blocked', () => {
  for (const field of ['createdBy', 'submittedBy', 'lastEditedBy']) {
    const result = evaluateMakerCheckerApproval({ ...independent, [field]: actorId });
    assert.equal(result.allowed, false, `${field} should block self-approval`);
    assert.equal(result.makerCheckerOverride, false);
    assert.equal(result.reasonRequired, false);
  }
});

test('Super Admin maker can use a controlled override only with a 20-character reason', () => {
  const missing = evaluateMakerCheckerApproval({
    ...independent, roles: ['super_admin'], createdBy: actorId, reviewNotes: 'Too short',
  });
  assert.equal(missing.allowed, false);
  assert.equal(missing.reasonRequired, true);

  const accepted = evaluateMakerCheckerApproval({
    ...independent, roles: ['super_admin'], createdBy: actorId,
    reviewNotes: 'Independent checker unavailable today',
  });
  assert.equal(accepted.allowed, true);
  assert.equal(accepted.makerCheckerOverride, true);
  assert.deepEqual(accepted.matchingMakerFields, ['creator']);
});

test('Seaspan Admin maker can use the same audited exception', () => {
  const result = evaluateMakerCheckerApproval({
    ...independent, roles: ['seaspan_admin'], submittedBy: actorId,
    reviewNotes: 'Second approver is unavailable; urgent vessel update.',
  });
  assert.equal(result.allowed, true);
  assert.equal(result.makerCheckerOverride, true);
  assert.deepEqual(result.matchingMakerFields, ['submitter']);
});

test('partner/editor roles cannot self-approve, even with an override reason', () => {
  const result = evaluateMakerCheckerApproval({
    ...independent, roles: ['wage_scale_editor'], lastEditedBy: actorId,
    reviewNotes: 'Independent checker unavailable today',
  });
  assert.equal(result.allowed, false);
  assert.equal(result.makerCheckerOverride, false);
});

test('service persists and audits the override, and UI explains the admin exception', async () => {
  const service = await readFile(new URL('../apps/api/src/cba/cba.service.ts', import.meta.url), 'utf8');
  const page = await readFile(new URL('../apps/web/src/components/CbaWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(service, /evaluateMakerCheckerApproval\(/);
  assert.match(service, /ADMIN MAKER-CHECKER OVERRIDE:/);
  assert.match(service, /makerCheckerOverride: approvalPolicy\.makerCheckerOverride/);
  assert.match(service, /overrideReason: approvalPolicy\.makerCheckerOverride \? reviewNotes/);
  assert.match(page, /Approve with Admin override/);
  assert.match(page, /Admin maker-checker override reason \(required, 20\+ characters\)/);
  assert.match(page, /selected\.submittedBy/);
  assert.match(page, /selected\.lastEditedBy/);
});
