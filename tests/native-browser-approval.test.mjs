import test from 'node:test';
import assert from 'node:assert/strict';
import { hasGoogleApprovalEvidence } from '../src/server/native-browser-approval.ts';

const startedAt = new Date('2025-01-01T00:00:00.000Z');

test('sign-in approval requires a Google account and a session created after this flow', () => {
  const flow = { intent: 'sign-in', user_id: null, created_at: startedAt };
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-1', new Date(startedAt.getTime() + 1), new Date(0)), true);
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-1', startedAt, new Date(0)), true);
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-1', new Date(0), new Date(0)), false);
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-1', new Date(startedAt.getTime() + 1)), false);
  assert.equal(hasGoogleApprovalEvidence({ ...flow, user_id: 'user-2' }, 'user-1', new Date(startedAt.getTime() + 1), new Date(0)), false);
});

test('link approval requires the expected user and a Google account created during this flow', () => {
  const flow = { intent: 'link', user_id: 'user-1', created_at: startedAt };
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-1', new Date(0), startedAt), true);
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-2', new Date(0), startedAt), false);
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-1', new Date(0), new Date(0)), false);
  assert.equal(hasGoogleApprovalEvidence(flow, 'user-1', new Date(0)), false);
});
