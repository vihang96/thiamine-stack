import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const script = fileURLToPath(new URL('run.mjs', import.meta.url))
function fixture(t) {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'))
	t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
	execFileSync('git', ['init', '-q'], { cwd })
	execFileSync(
		'git',
		['commit', '-qm', 'snapshot', '--allow-empty', '--author=Test <test@example.org>'],
		{
			cwd,
			env: { ...process.env, GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.org' },
		},
	)
	function invoke(status, ...args) {
		const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' })
		assert.equal(result.status, status, 'evidence command failed ' + result.stderr)
		return JSON.parse(result.stdout)
	}
	const { id, file } = invoke(0, 'start', 'assess readiness')
	const trials = (status, data) =>
		invoke(
			status,
			'--brief',
			'trials',
			id,
			'--',
			process.execPath,
			'-e',
			'console.log(' + JSON.stringify(JSON.stringify(data)) + ')',
		)
	return { id, file, invoke, trials }
}
test('brief receipts retain full commands on disk and current failures in context', (t) => {
	const { id, file, invoke } = fixture(t)
	const args = ['--', process.execPath, '-e', "console.log('observed');process.exit(1)"]
	const brief = invoke(1, '--brief', 'evaluate', id, ...args)
	assert.deepEqual(brief.exits, [1])
	assert.equal(brief.phase, 'discover')
	assert.equal(brief.attempts, undefined)
	assert.deepEqual(JSON.parse(fs.readFileSync(file)).attempts[0].checks[0].argv, args.slice(1))
})
test('a smaller arm has no missing trials unless its own plan shows a shortfall', (t) => {
	const { trials, file } = fixture(t)
	const rows = [
		{ id: 1, passed: false },
		{ id: 2, passed: true },
	]
	const result = trials(0, {
		before: { planned: 2, trials: rows },
		after: { planned: 4, trials: rows },
		unknown: { trials: rows },
	})
	assert.equal(result.phase, 'evaluated')
	assert.deepEqual(result.counts.before, { passed: 1, observed: 2, planned: 2, missing: 0 })
	assert.equal(result.counts.after.missing, 2)
	assert.equal(result.counts.unknown.missing, null)
	assert.deepEqual(JSON.parse(fs.readFileSync(file)).attempts[0].checks[0].counts, result.counts)
	for (const arm of [
		{ planned: 1, trials: rows },
		{ trials: [rows[0], rows[0]] },
		{ trials: [] },
		{ trials: [{ id: 1, passed: 'yes' }] },
	]) {
		const failed = trials(1, { arm })
		assert.equal(failed.phase, 'discover')
		assert.equal(failed.counts, undefined)
	}
})
