import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function audit(t, direction, after, guards = 'cost=1') {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-'))
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
	fs.writeFileSync(
		path.join(dir, 'metrics.tsv'),
		[
			'role\tname\tdirection\tthreshold',
			'objective\tvalue\t' + direction + '\t0',
			'guard\tcost\tlower\t1',
		].join('\n'),
	)
	fs.writeFileSync(
		path.join(dir, 'attempts.tsv'),
		[
			'id\tcategory\tprior\tafter\tguards\tverdict',
			'1\trank\tlikely\t0\tcost=1\tkept',
			['2', 'rank', 'likely', after, guards, 'kept'].join('\t'),
		].join('\n'),
	)
	return execFileSync(
		process.execPath,
		[fileURLToPath(new URL('prune.mjs', import.meta.url)), dir],
		{ encoding: 'utf8' },
	)
}
test('threshold equality meets a goal in either direction', (t) => {
	for (const direction of ['higher', 'lower'])
		assert.match(audit(t, direction, 0), /target 0 met on this set/, 'threshold equality failed')
	assert.match(audit(t, 'higher', -1), /target 0 not met/)
	assert.match(audit(t, 'lower', 1), /target 0 not met/)
})
test('an earlier measurement cannot cover a missing guard or objective', (t) => {
	const report = audit(t, 'higher', '', 'cost=unknown')
	assert.match(report, /MISSING attempt 2: cost/)
	assert.doesNotMatch(report, /every accepted attempt is inside/)
	assert.doesNotMatch(report, /target 0 met on this set/)
	assert.match(report, /MISSING attempt 2: value/)
	assert.match(audit(t, 'higher', 0, 'cost=2'), /BREACH attempt 2/)
})
