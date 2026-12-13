import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const drive = fileURLToPath(new URL('drive.mjs', import.meta.url))
function experiment(t, mode) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'author-'))
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
	const cwd = path.join(dir, 'checkout')
	fs.mkdirSync(cwd)
	fs.writeFileSync(path.join(cwd, 'existing.test.js'), 'keep')
	const git = (...args) => execFileSync('git', args, { cwd })
	git('init', '-q')
	git('add', '.')
	git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'baseline')
	function adapter(name, body) {
		const target = path.join(dir, name + '.mjs')
		fs.writeFileSync(
			target,
			"#!/usr/bin/env node\nimport fs from 'node:fs'\nconst m=process.env.MODE; const input=fs.readFileSync(0,'utf8')\n" +
				body,
			{ mode: 0o700 },
		)
		return target
	}
	const author = adapter(
		'author',
		`
 if(!input.includes('Fix invoice totals'))process.exit(1)
 if(m==='dirty')fs.writeFileSync('existing.test.js','changed')
 const file=m==='overwrite'?'existing.test.js':m==='outside'?'../oops.test.js':'amount.test.js'
 console.log(JSON.stringify({file,source:'check the total'}))
 `,
	)
	const runner = adapter(
		'runner',
		`
 const name=process.argv[2]
 if(fs.readFileSync(name,'utf8')!=='check the total')process.exit(3)
 const red=!fs.existsSync('fix')&&m!=='green'
 const assertionResults=[{fullName:'total',status:red?'failed':'passed',failureMessages:red?['AssertionError: wrong total']:[]},{fullName:'tax',status:'passed'}]
 console.log(JSON.stringify({testResults:[{name,assertionResults,status:red?'failed':'passed'}],numTotalTests:2,numPassedTests:red?1:2,numFailedTests:red?1:0,success:!red}))
 process.exitCode=red?1:0
 `,
	)
	const worker = adapter(
		'worker',
		`
 fs.writeFileSync('fix',input.includes('discount')?'complete':'partial')
 if(m==='edit')fs.appendFileSync('amount.test.js','.')
 console.log('done')
 `,
	)
	const checker = adapter(
		'checker',
		`
 const accepted=m!=='reject'&&fs.readFileSync('fix','utf8')==='complete'
 console.log(JSON.stringify({accepted,evidence:accepted?'discount covered':'missing discount'}))
 `,
	)
	const result = spawnSync(
		process.execPath,
		[
			drive,
			path.join(dir, 'output'),
			'2',
			worker,
			runner,
			'--author',
			author,
			...(mode === 'local' ? [] : ['--accept', checker]),
		],
		{ cwd, input: 'Fix invoice totals', env: { ...process.env, MODE: mode }, encoding: 'utf8' },
	)
	const events = result.stdout
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line))
	return { cwd, events, status: result.status, dir }
}
test('an independent test precedes the fix and a second checker can veto a green suite', (t) => {
	const { events, status } = experiment(t, 'repair')
	assert.equal(status, 0, 'independent acceptance unavailable ' + JSON.stringify(events))
	assert.equal(events.filter((e) => e.stage === 'author').length, 1)
	assert.deepEqual(
		events.filter((e) => e.stage === 'check').map((e) => e.accepted),
		[false, true],
	)
})
for (const mode of ['overwrite', 'outside', 'dirty', 'green', 'edit', 'reject']) {
	test('author path rejects ' + mode, (t) => {
		const { cwd, status, dir } = experiment(t, mode)
		assert.equal(status, mode === 'reject' ? 1 : 2)
		assert.equal(fs.existsSync(path.join(cwd, 'fix')), ['edit', 'reject'].includes(mode))
		assert(!fs.existsSync(path.join(dir, 'oops.test.js')))
		if (mode === 'overwrite')
			assert.equal(fs.readFileSync(path.join(cwd, 'existing.test.js'), 'utf8'), 'keep')
	})
}

test('a generated suite alone is provisional and consumes no retry', (t) => {
	const { events, status } = experiment(t, 'local')
	assert.equal(status, 3, 'generated pass was mistaken for independent acceptance')
	assert.equal(events.at(-1).stage, 'provisional')
	assert.equal(events.filter((e) => e.stage === 'attempt').length, 1)
})
