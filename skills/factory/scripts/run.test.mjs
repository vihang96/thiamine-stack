import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('run.mjs', import.meta.url))
const probe = ['probe.cjs', 'total missing', '--', process.execPath, 'probe.cjs']
const guard = ['--', process.execPath, 'guard.cjs']

function fixture(t) {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-'))
	t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
	const write = (name, body) => fs.writeFileSync(path.join(cwd, name), body)
	const git = (...args) => execFileSync('git', args, { cwd })
	git('init', '-q')
	write('export.cjs', 'module.exports = {}')
	write(
		'probe.cjs',
		"require('node:assert')(require('./export.cjs').total === 5, 'total missing');console.log('5')",
	)
	write(
		'guard.cjs',
		"require('node:assert')(!require('./export.cjs').internal);console.log('public only')",
	)
	git('add', '.')
	git(
		'-c',
		'user.name=Test',
		'-c',
		'user.email=test@example.org',
		'commit',
		'-qm',
		'Export invoices',
	)
	const invoke = (expected, ...args) => {
		const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
			cwd,
			encoding: 'utf8',
		})
		assert.equal(status, expected, stderr + stdout)
		return stdout ? JSON.parse(stdout) : stderr
	}
	const goal = 'Fix the missing invoice total'
	const start = invoke(0, 'start', goal)
	const call = (expected, action, ...args) => invoke(expected, action, start.id, ...args)
	return { write, start, call, invoke, cwd, resume: () => invoke(0, 'start', goal), git }
}

test('discovers content and history, replays the failure and invalidates stale proof', (t) => {
	const { write, start, call, resume, git } = fixture(t)
	assert(start.leads.paths.includes('probe.cjs'))
	assert.match(start.leads.recent[0], /Export invoices/)
	assert.equal(call(0, 'red', ...probe).phase, 'reproduced')
	assert.match(call(2, 'verify', ...guard), /no change/)
	write('export.cjs', 'module.exports={total:5}')
	assert.match(call(2, 'verify', ...probe.slice(2)), /different guard/)
	const result = call(0, 'verify', ...guard)
	assert.equal(result.phase, 'verified')
	assert.equal(result.stale, false)
	assert.deepEqual(
		result.attempts.map((a) => a.checks.map((c) => c.exit)),
		[[1], [0, 0]],
	)
	assert.deepEqual(resume(), result)
	assert.equal(git('status', '--porcelain').toString().trim(), 'M export.cjs')
	write('new.cjs', '')
	assert(call(0, 'status').stale)
})

test('an unrelated failure, a green baseline or a changed test cannot prove a fix', (t) => {
	const { write, call } = fixture(t)
	assert.match(call(2, 'verify', ...guard), /reproduce/)
	assert.equal(call(1, 'red', 'probe.cjs', 'wrong error', ...probe.slice(2)).phase, 'discover')
	assert.equal(call(1, 'red', 'guard.cjs', 'public', ...guard).phase, 'discover')
	call(0, 'red', ...probe)
	write('probe.cjs', "console.log('skipped')")
	assert.match(call(2, 'verify', ...guard), /probe changed/)
	assert.match(call(2, 'evaluate', ...guard), /reproduction/)
})

test('a regression with a passing target stays open until repaired', (t) => {
	const { write, call } = fixture(t)
	call(0, 'red', ...probe)
	write('export.cjs', 'module.exports={total:5,internal:true}')
	const failed = call(1, 'verify', ...guard)
	assert.equal(failed.phase, 'reproduced')
	assert.deepEqual(
		failed.attempts.at(-1).checks.map((c) => c.exit),
		[0, 1],
	)
	write('export.cjs', 'module.exports={total:5}')
	assert.equal(call(0, 'verify', ...guard).phase, 'verified')
	write('export.cjs', 'module.exports={total:6}')
	const retry = call(1, 'verify', ...guard)
	assert.equal(retry.attempts.at(-1).checks.length, 1)
	assert.equal(retry.result, undefined)
})

test('evaluation distinguishes a completed analysis from an acceptance decision', (t) => {
	const { call, write } = fixture(t)
	write('analysis.cjs', "console.log('reject: guard regressed')")
	const result = call(0, 'evaluate', '--', process.execPath, 'analysis.cjs')
	assert.equal(result.phase, 'evaluated')
	assert(!fs.readFileSync(result.file, 'utf8').includes('guard regressed'))
	assert.equal(call(1, 'evaluate', '--', process.execPath, '-e', '').phase, 'discover')
	assert.equal(
		call(1, 'evaluate', '--', 'missing-analysis-command').attempts.at(-1).checks[0].error,
		'ENOENT',
	)
	const mutation = call(
		1,
		'evaluate',
		'--',
		process.execPath,
		'-e',
		"require('node:fs').writeFileSync('new','');console.log('ok')",
	)
	assert.equal(mutation.attempts.at(-1).stable, false)
	assert.equal(mutation.result, undefined)
})

test('a second guard cannot displace an earlier failure, including on resume', (t) => {
	const { write, call, resume } = fixture(t)
	call(0, 'red', ...probe)
	write('export.cjs', 'module.exports={total:5,internal:true}')
	call(1, 'verify', ...guard)
	const other = ['--', process.execPath, '-e', "console.log('another guard')"]
	assert.equal(call(1, 'verify', ...other).phase, 'reproduced')
	assert.equal(resume().guards.length, 2)
	write('export.cjs', 'module.exports={total:5}')
	const final = call(0, 'verify')
	assert.deepEqual(
		final.attempts.at(-1).checks.map((c) => c.exit),
		[0, 0, 0],
	)
})

test('ranks sibling repositories from paths without starting runs in them', (t) => {
	const { cwd, invoke, start } = fixture(t)
	for (const name of ['billing', 'shipping']) {
		const dir = path.join(cwd, name)
		fs.mkdirSync(dir)
		execFileSync('git', ['init', '-q'], { cwd: dir })
		fs.writeFileSync(path.join(dir, name === 'billing' ? 'invoice-export.js' : 'labels.js'), '')
		execFileSync('git', ['add', '.'], { cwd: dir })
	}
	const found = invoke(0, 'locate', 'fix invoice export')
	assert.deepEqual(
		found.map((r) => r.repo),
		['billing', 'shipping'],
	)
	assert.equal(found[0].score, 2)
	assert.equal(fs.existsSync(path.join(cwd, 'billing', '.git', 'thiamine')), false)
	assert.deepEqual(
		invoke(0, 'list').map((r) => r.id),
		[start.id],
	)
})

test('finds behavior inside tests without promoting assets or broad filename matches', (t) => {
	const { write, git, invoke } = fixture(t)
	for (let i = 0; i < 12; i++) write('test-export-' + i + '.png', 'invoice export')
	write('export.test.js', "it('renders the preview', () => {})")
	write('ledger.spec.js', "it('preserves invoice totals during export', () => {})")
	git('add', '.')
	const leads = invoke(0, 'start', 'Export invoices with their totals').leads
	assert.equal(leads.checks[0], 'ledger.spec.js', 'wrong behavior ranked first')
	assert.deepEqual(leads.checks, ['ledger.spec.js', 'export.test.js'])
	assert.equal(leads.locations['ledger.spec.js'], 1)
})

test('a new reproduction keeps distinct guards exactly once', (t) => {
	const { write, call } = fixture(t)
	call(0, 'red', ...probe)
	write('export.cjs', 'module.exports={total:5}')
	call(0, 'verify', ...guard)
	call(0, 'verify', '--', process.execPath, '-e', "console.log('additional guard')")
	write('export.cjs', 'module.exports={total:4}')
	call(0, 'red', ...probe)
	write('export.cjs', 'module.exports={total:5}')
	const result = call(0, 'verify')
	assert.equal(new Set(result.guards.map((x) => JSON.stringify(x))).size, 2)
	assert.equal(result.attempts.at(-1).checks.length, 3)
})

test('a skipped Node suite is not a successful guard', (t) => {
	const { write, call } = fixture(t)
	write('optional.test.js', "require('node:test').skip('invoice tax',()=>{})")
	call(0, 'red', ...probe)
	write('export.cjs', 'module.exports={total:5}')
	const result = call(1, 'verify', '--', process.execPath, '--test', 'optional.test.js')
	assert.equal(result.phase, 'reproduced')
	assert.equal(result.attempts.at(-1).checks[1].error, 'incomplete test run')
	write('optional.test.js', "require('node:test')('invoice tax',()=>{})")
	assert.equal(call(0, 'verify').phase, 'verified')
})
test('empty and incomplete summaries cannot pass, ordinary diagnostic text is allowed', (t) => {
	for (const summary of [
		'# tests 0',
		'No test files found, exiting with code 0',
		'  Tests  1 passed | 2 skipped (3)',
		'Tests: 1 skipped, 2 passed, 3 total',
		'ℹ todo 1',
		'  Tests  1 passed | 1 todo (2)',
	]) {
		const { call, write } = fixture(t)
		call(0, 'red', ...probe)
		write('export.cjs', 'module.exports={total:5}')
		const result = call(
			1,
			'verify',
			'--',
			process.execPath,
			'-e',
			'console.log(' + JSON.stringify(summary) + ')',
		)
		assert.equal(result.phase, 'reproduced')
	}
	const { call, write } = fixture(t)
	call(0, 'red', ...probe)
	write('export.cjs', 'module.exports={total:5}')
	assert.equal(
		call(0, 'verify', '--', process.execPath, '-e', "console.log('invoice skipped invalid row')")
			.phase,
		'verified',
	)
})
