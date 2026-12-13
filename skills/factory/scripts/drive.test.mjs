import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const driver = fileURLToPath(new URL('drive.mjs', import.meta.url))

function fixture(
	t,
	judge,
	worker = `
const prompt=fs.readFileSync(0,'utf8')
if (prompt.includes('missing total')) fs.writeFileSync('invoice','5')
console.log('done')
`,
) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-'))
	t.after(() => fs.rmSync(root, { force: true, recursive: true }))
	const cwd = path.join(root, 'work')
	fs.mkdirSync(cwd)
	const programs = [worker, judge].map((body, i) => {
		const file = path.join(root, i + '.mjs')
		fs.writeFileSync(file, "#!/usr/bin/env node\nimport fs from 'node:fs'\n" + body, {
			mode: 0o700,
		})
		return file
	})
	const out = path.join(root, 'output')
	return {
		run: (limit = '2') =>
			spawnSync(process.execPath, [driver, out, limit, ...programs], {
				input: 'Fix the invoice',
				cwd,
				encoding: 'utf8',
			}),
		trace: () =>
			fs
				.readFileSync(path.join(out, 'events.jsonl'), 'utf8')
				.trim()
				.split('\n')
				.map((line) => JSON.parse(line)),
	}
}
test('an independent failure triggers a fresh attempt with evidence and the same checkout', (t) => {
	const { run, trace } = fixture(
		t,
		`
const answer=fs.readFileSync(0,'utf8')
const accepted=answer.trim()==='done' && fs.existsSync('invoice') && fs.readFileSync('invoice','utf8')==='5'
console.log(JSON.stringify({accepted,evidence:accepted?'total 5':'missing total'}))
`,
	)
	const result = run()
	assert.equal(result.status, 0, 'automatic repair did not pass')
	assert.deepEqual(
		trace()
			.filter((e) => e.stage === 'check')
			.map((e) => e.accepted),
		[false, true],
	)
	assert.notEqual(run().status, 0)
})
test('an optimistic worker cannot override the attempt limit', (t) => {
	const { run, trace } = fixture(
		t,
		"console.log(JSON.stringify({accepted:false,evidence:'wrong'}))",
	)
	assert.equal(run('1').status, 1)
	assert.equal(trace().filter((e) => e.stage === 'check').length, 1)
})
for (const bad of [
	"console.log('passed')",
	"console.log('{}')",
	"console.log(JSON.stringify({accepted:true,evidence:' '}))",
	'process.exit(1)',
]) {
	test('broken checker stops the run: ' + bad, (t) => {
		const { run, trace } = fixture(t, bad)
		assert.equal(run().status, 2)
		assert.equal(trace().at(-1).stage, 'error')
	})
}
test('a failed worker never reaches the checker', (t) => {
	const { run, trace } = fixture(t, 'process.exit(0)', 'process.exit(3)')
	assert.equal(run().status, 2)
	assert.equal(
		trace().some((e) => e.stage === 'check'),
		false,
	)
})
