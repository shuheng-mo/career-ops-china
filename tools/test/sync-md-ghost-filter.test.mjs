// 导出层空记录防御：Bitable 看板误触「+新建」产生的 num=0 / 全空行不进快照。
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterGhostRows } from '../sync-md-from-bitable.mjs';

describe('sync-md ghost filter', () => {
  it('丢弃 num=0 的误触空记录（status 可能有继承默认值）', () => {
    const { clean, ghosts } = filterGhostRows([
      { num: 0, company: '', role: '', status: 'Evaluated' },
      { num: 5, company: '氦图科技', role: 'AI Agent开发工程师', status: 'Applied' },
    ]);
    assert.equal(clean.length, 1);
    assert.equal(clean[0].num, 5);
    assert.equal(ghosts.length, 1);
    assert.equal(ghosts[0].num, 0);
  });

  it('丢弃 company+role 全空但 num 有值的行；company 或 role 有其一即保留', () => {
    const { clean, ghosts } = filterGhostRows([
      { num: 7, company: '  ', role: null, status: 'Evaluated' },
      { num: 8, company: '猎聘线索', role: '', status: 'Contacted' },
      { num: 9, company: '', role: '只写岗位', status: 'Contacted' },
    ]);
    assert.deepEqual(clean.map((r) => r.num), [8, 9]);
    assert.equal(ghosts.length, 1);
  });

  it('num 为字符串数字时不算 ghost（后端行字段可能为字符串）', () => {
    const { clean } = filterGhostRows([{ num: '42', company: 'A', role: 'B' }]);
    assert.equal(clean.length, 1);
  });

  it('num 缺失即 ghost（Bitable 新建未填编号字段）', () => {
    const { ghosts } = filterGhostRows([{ company: 'X', role: 'Y' }]);
    assert.equal(ghosts.length, 1);
  });

  it('clean 保序（不重排，排序由 main 的 num 降序负责）', () => {
    const { clean } = filterGhostRows([
      { num: 3, company: 'C', role: '' },
      { num: 1, company: 'A', role: '' },
      { num: 2, company: 'B', role: '' },
    ]);
    assert.deepEqual(clean.map((r) => r.num), [3, 1, 2]);
  });
});
