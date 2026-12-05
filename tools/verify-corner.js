import { runCornerChecks } from './corner-checks.js';

const report = await runCornerChecks();
console.log('=== 空心回归反射器 · 同器件五路径核对 ===');
for (const check of report.checks) {
  const mark = check.ok ? 'PASS' : 'FAIL';
  console.log(`\n[${mark}] ${check.name} (${check.ms}ms)`);
  if (check.ok) {
    if (check.detail?.chain) for (const line of check.detail.chain) console.log('    ' + line);
    if (check.detail?.edgeFaces) console.log('    同撞面: ' + check.detail.edgeFaces.map(i => i + 1).join('、'));
    if (check.detail?.pickedChain) for (const line of check.detail.pickedChain) console.log('    点选链路: ' + line);
    if (check.detail?.rejected) for (const m of check.detail.rejected) console.log('    拒绝: ' + m);
    if (check.detail && !check.detail.chain && !check.detail.pickedChain && !check.detail.rejected) {
      console.log('    ' + JSON.stringify(check.detail));
    }
  } else {
    console.log('    错误: ' + check.error);
  }
}
console.log(`\n=== ${report.passed}/${report.total} 项通过 ===`);
if (!report.ok) {
  console.error('回归器核对存在失败项');
  process.exitCode = 1;
} else {
  console.log('全部核对通过：三次反射 / 提前离腔 / 内部同撞 / 预算不足 / 回程遮片 / 导入守卫 / 点选对应 / 原场景渲染');
}
