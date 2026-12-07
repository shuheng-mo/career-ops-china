// apply-link ATS checkers: Greenhouse / Lever / SmartRecruiters with a mock fetcher.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkApplyLink } from '../apply-link.mjs';

const mockFetch = (routes) => async (url) => {
  for (const [pattern, respond] of routes) {
    if (pattern.test(url)) return respond(url);
  }
  throw new Error(`unexpected fetch: ${url}`);
};
const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

describe('apply-link ATS 校验器', () => {
  it('Greenhouse：live 字段 true → live', async () => {
    const f = mockFetch([
      [/boards-api\.greenhouse\.io\/v1\/boards\/acme\/jobs\/123$/, () => jsonRes(200, { id: 123, title: 'X', live: true })],
    ]);
    const r = await checkApplyLink('https://boards.greenhouse.io/acme/jobs/123', { fetch: f });
    assert.equal(r.status, 'live');
    assert.equal(r.via, 'greenhouse');
  });

  it('Greenhouse：live 字段 false → closed（页还在、岗位停收）', async () => {
    const f = mockFetch([
      [/boards-api\.greenhouse\.io/, () => jsonRes(200, { id: 124, title: 'X', live: false })],
    ]);
    const r = await checkApplyLink('https://job-boards.greenhouse.io/acme/jobs/124', { fetch: f });
    assert.equal(r.status, 'closed');
    assert.equal(r.via, 'greenhouse');
  });

  it('Greenhouse：API 404 → closed', async () => {
    const f = mockFetch([
      [/boards-api\.greenhouse\.io/, () => jsonRes(404, { error: 'not found' })],
    ]);
    const r = await checkApplyLink('https://boards.greenhouse.io/acme/jobs/999', { fetch: f });
    assert.equal(r.status, 'closed');
  });

  it('Greenhouse：非数字 id 不走专用分支，交给 generic（离线 → unverified）', async () => {
    const f = mockFetch([]); // 任何 fetch 都算意外 → generic catch → unverified
    const r = await checkApplyLink('https://boards.greenhouse.io/acme/jobs/abc', { fetch: f });
    assert.equal(r.status, 'unverified');
  });

  it('Lever：postings 列表含 id → live', async () => {
    const uuid = '7c5d03b5-ce74-45b7-b38d-c46adce58047';
    const f = mockFetch([
      [/api\.lever\.co\/v0\/postings\/acme/, () => jsonRes(200, [{ id: 'other' }, { id: uuid }])],
    ]);
    const r = await checkApplyLink(`https://jobs.lever.co/acme/${uuid}`, { fetch: f });
    assert.equal(r.status, 'live');
    assert.equal(r.via, 'lever');
  });

  it('Lever：列表不含 id → closed（列表只含已发布岗位）', async () => {
    const f = mockFetch([
      [/api\.lever\.co\/v0\/postings\/acme/, () => jsonRes(200, [{ id: 'other' }])],
    ]);
    const r = await checkApplyLink('https://jobs.lever.co/acme/missing-uuid', { fetch: f });
    assert.equal(r.status, 'closed');
  });

  it('Lever：API 非 2xx → unverified（不误判）', async () => {
    const f = mockFetch([
      [/api\.lever\.co/, () => jsonRes(500, {})],
    ]);
    const r = await checkApplyLink('https://jobs.lever.co/acme/xyz', { fetch: f });
    assert.equal(r.status, 'unverified');
  });

  it('SmartRecruiters careers 域名同样走公开 API', async () => {
    const f = mockFetch([
      [/api\.smartrecruiters\.com\/v1\/companies\/acme\/postings\/744000165732508$/, () => jsonRes(200, { id: '744000165732508' })],
    ]);
    const r = await checkApplyLink('https://careers.smartrecruiters.com/acme/744000165732508', { fetch: f });
    assert.equal(r.status, 'live');
    assert.equal(r.via, 'smartrecruiters');
  });

  it('Ashby 无专用接口：generic GET 可判 closed（404），离线/失败 → unverified 不误判', async () => {
    const offline = await checkApplyLink('https://jobs.ashbyhq.com/acme/8b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', {
      fetch: async () => { throw new Error('offline'); },
    });
    assert.equal(offline.status, 'unverified');
    const gone = await checkApplyLink('https://jobs.ashbyhq.com/acme/8b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', {
      fetch: async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' }),
    });
    assert.equal(gone.status, 'closed');
  });
});
