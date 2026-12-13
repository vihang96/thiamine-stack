import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { prepareSuite } from './suite.mjs'

test('bounded search retains green guards and reports unavailable files', (t) => {
	const root = process.cwd()
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'search-'))
	process.chdir(dir)
	t.after(() => {
		process.chdir(root)
		fs.rmSync(dir, { recursive: true, force: true })
	})
	execFileSync('git', ['init', '-q'])
	for (const f of ['a', 'bb', 'ccc', 'dddd'])
		fs.writeFileSync(f + '.test.js', "it('export totals',()=>{})")
	execFileSync('git', ['add', '.'])
	const events = []
	const calls = []
	function run(n, [file]) {
		calls.push([n, file])
		const empty = file === 'a.test.js'
		const failed = (n === 0 && file === 'ccc.test.js') || (n === 1 && file === 'bb.test.js')
		const status = failed || empty ? 'failed' : 'passed'
		const tests = empty
			? []
			: [
					{
						status,
						fullName: 'export totals',
						failureMessages: failed ? ['AssertionError: total missing'] : [],
					},
				]
		return {
			status: failed || empty ? 1 : 0,
			stdout: JSON.stringify({
				success: !failed && !empty,
				numTotalTests: tests.length,
				numPassedTests: failed ? 0 : tests.length,
				numFailedTests: failed ? 1 : 0,
				testResults: [{ name: file, status, assertionResults: tests }],
			}),
		}
	}
	const suite = prepareSuite(
		'export totals',
		4,
		run,
		(stage, data) => events.push({ stage, ...data }),
		true,
	)
	assert.deepEqual(
		calls.map((x) => x[1]),
		['a.test.js', 'bb.test.js', 'ccc.test.js'],
	)
	assert.equal(events[0].stage, 'unavailable')
	assert.equal(suite.verify(1).accepted, false)
	assert.equal(suite.verify(2).accepted, true)
})
