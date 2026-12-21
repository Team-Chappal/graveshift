import test from 'node:test';
import assert from 'node:assert/strict';
import { createSonarClient, fetchAllIssues, getGateStatus, SonarError } from '../src/sonar.js';

test('createSonarClient constructor validation and missing token availability', () => {
  assert.throws(() => {
    createSonarClient({ organization: '', projectKey: 'proj', token: 'token' });
  }, SonarError);

  assert.throws(() => {
    createSonarClient({ organization: 'org', projectKey: '', token: 'token' });
  }, SonarError);

  assert.throws(() => {
    createSonarClient({ organization: 'org', projectKey: 'proj', hostUrl: 'ftp://sonar' });
  }, SonarError);

  const clientMissing = createSonarClient({
    organization: 'my-org',
    projectKey: 'my-proj',
    token: ''
  });
  assert.equal(clientMissing.available, false);
});

test('missing token methods return safe unauthenticated states without fetching', async () => {
  let fetchCalled = false;
  const client = createSonarClient({
    organization: 'org',
    projectKey: 'proj',
    token: '',
    fetchImpl: async () => {
      fetchCalled = true;
      return { status: 200, json: async () => ({}) };
    }
  });

  const issuesRes = await client.fetchAllIssues();
  assert.equal(issuesRes.available, false);
  assert.equal(issuesRes.ok, false);
  assert.equal(issuesRes.reason, 'missing_token');
  assert.equal(issuesRes.issues.length, 0);

  const gateRes = await client.getGateStatus();
  assert.equal(gateRes.available, false);
  assert.equal(gateRes.gate, 'NOT_AVAILABLE');
  assert.equal(gateRes.reason, 'missing_token');

  assert.equal(fetchCalled, false);
});

test('fetchAllIssues paginates correctly and normalizes issues', async () => {
  const requests = [];
  const fakeFetch = async (url, options) => {
    requests.push({ url, headers: options.headers });
    const u = new URL(url);
    const p = u.searchParams.get('p') || '1';

    if (p === '1') {
      return {
        status: 200,
        json: async () => ({
          total: 3,
          issues: [
            { key: 'ISSUE-1', rule: 'rule:1', severity: 'MAJOR', type: 'BUG', status: 'OPEN', component: 'src/a.js', line: 10, message: 'Bug one', creationDate: '2025-01-01' },
            { key: 'ISSUE-2', rule: 'rule:2', severity: 'MINOR', type: 'CODE_SMELL', status: 'OPEN', component: 'src/b.js', line: 20, message: 'Smell two', creationDate: '2025-01-02' }
          ]
        })
      };
    } else if (p === '2') {
      return {
        status: 200,
        json: async () => ({
          total: 3,
          issues: [
            { key: 'ISSUE-3', rule: 'rule:3', severity: 'INFO', type: 'VULNERABILITY', status: 'OPEN', component: 'src/c.js', line: 30, message: 'Vuln three', creationDate: '2025-01-03' }
          ]
        })
      };
    }
    return { status: 200, json: async () => ({ total: 3, issues: [] }) };
  };

  const client = createSonarClient({
    organization: 'test-org',
    projectKey: 'test-proj',
    token: 'test-token-not-real',
    fetchImpl: fakeFetch,
    sleep: async () => {}
  });

  const res = await client.fetchAllIssues({ branch: 'main', pageSize: 2 });
  assert.equal(res.available, true);
  assert.equal(res.ok, true);
  assert.equal(res.total, 3);
  assert.equal(res.issues.length, 3);
  assert.equal(res.issues[0].key, 'ISSUE-1');
  assert.equal(res.issues[2].key, 'ISSUE-3');
  assert.equal(res.pagesFetched, 2);

  // Check auth header format
  assert.ok(requests[0].headers.Authorization.startsWith('Basic '));
  assert.equal(requests[0].headers.Accept, 'application/json');
});

test('getGateStatus parses OK status and URL correctly', async () => {
  const fakeFetch = async (url) => {
    return {
      status: 200,
      json: async () => ({
        projectStatus: {
          status: 'OK',
          conditions: [
            { metricKey: 'new_reliability_rating', comparator: 'GT', errorThreshold: '1', actualValue: '1', status: 'OK' }
          ]
        }
      })
    };
  };

  const client = createSonarClient({
    organization: 'test-org',
    projectKey: 'test-proj',
    token: 'test-token-not-real',
    fetchImpl: fakeFetch
  });

  const res = await client.getGateStatus({ pullRequest: '42' });
  assert.equal(res.available, true);
  assert.equal(res.ok, true);
  assert.equal(res.gate, 'OK');
  assert.equal(res.conditions.length, 1);
  assert.equal(res.conditions[0].metricKey, 'new_reliability_rating');
  assert.ok(res.url.includes('pullRequest=42'));
  assert.ok(!res.url.includes('test-token-not-real'));
});

test('retry and failure handling works without leaking token', async () => {
  let attempts = 0;
  const fakeFetch = async () => {
    attempts++;
    if (attempts < 3) {
      return { status: 503, text: async () => 'Service Unavailable with token test-token-not-real' };
    }
    return {
      status: 200,
      json: async () => ({ total: 0, issues: [] })
    };
  };

  const client = createSonarClient({
    organization: 'test-org',
    projectKey: 'test-proj',
    token: 'test-token-not-real',
    fetchImpl: fakeFetch,
    maxRetries: 3,
    retryDelayMs: 10,
    sleep: async () => {}
  });

  const res = await client.fetchAllIssues();
  assert.equal(res.ok, true);
  assert.equal(attempts, 3);

  // Test 403 (no retry, failure response)
  let attempts403 = 0;
  const client403 = createSonarClient({
    organization: 'test-org',
    projectKey: 'test-proj',
    token: 'test-token-not-real',
    fetchImpl: async () => {
      attempts403++;
      return { status: 403, text: async () => 'Forbidden request' };
    },
    maxRetries: 2,
    sleep: async () => {}
  });

  const res403 = await client403.fetchAllIssues();
  assert.equal(res403.ok, false);
  assert.equal(attempts403, 1);
  assert.ok(res403.error.includes('403'));
  assert.ok(!res403.error.includes('test-token-not-real'), 'Error message must not leak token');
});
