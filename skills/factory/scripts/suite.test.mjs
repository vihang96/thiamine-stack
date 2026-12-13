import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'
const driver = fileURLToPath(new URL('drive.mjs', import.meta.url))

function run(t, mode) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-'))
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
	const cwd = path.join(dir, 'root')
	fs.mkdirSync(cwd)
	fs.writeFileSync(path.join(cwd, 'ledger.test.js'), "it('exports invoice totals',()=>{})")
	execFileSync('git', ['init', '-q'], { cwd })
	execFileSync('git', ['add', '.'], { cwd })
	const program = (name, body) => {
		const file = path.join(dir, name + '.mjs')
		fs.writeFileSync(file, "#!/usr/bin/env node\nimport fs from 'node:fs'\n" + body, {
			mode: 0o700,
		})
		return file
	}
	const worker = program(
		'worker',
		`
 const msg=fs.readFileSync(0,'utf8')
 if(!msg.includes('total missing'))process.exit(4)
 fs.writeFileSync('attempt','yes')
 if(process.env.MODE==='edit')fs.appendFileSync('ledger.test.js','//')
 console.log('done')
 `,
	)
	const runner = program(
		'runner',
		`
 const [name]=process.argv.slice(2)
 const after=fs.existsSync('attempt')
 const m=process.env.MODE
 const failed=m==='still'||(!after&&m!=='green')
 const items=[{fullName:'total',status:failed?'failed':'passed',failureMessages:failed?[m==='infra'?'module missing':m==='ui'?'TestingLibraryElementError: Unable to find an accessible element with the role button. total missing':'AssertionError: total missing']:[]},{fullName:'guard',status:'passed',failureMessages:[]}]
 if(after&&m==='drop')items.pop()
 if(after&&m==='rename')items[1].fullName='other'
 if(after&&m==='guard')Object.assign(items[1],{status:'failed',failureMessages:['AssertionError: broken']})
 if(m==='empty')items.length=0
 if(m==='skip')items[1].status='pending'
 if(m==='duplicate')items[1].fullName='total'
 if(m==='no guard')items.pop()
 const n=items.filter(i=>i.status==='failed').length
 console.log(JSON.stringify({success:!n,numTotalTests:items.length,numFailedTests:n,numPassedTests:items.length-n,testResults:[{name,status:n?'failed':'passed',assertionResults:items}]}))
 process.exitCode=n?1:0
 `,
	)
	const result = spawnSync(
		process.execPath,
		[driver, path.join(dir, 'log'), '1', worker, runner, '--suite', '1'],
		{ cwd, env: { ...process.env, MODE: mode }, input: 'Export invoice totals', encoding: 'utf8' },
	)
	return { result, ran: fs.existsSync(path.join(cwd, 'attempt')) }
}
test('discover, freeze and recheck a failing behavior and passing guard', (t) => {
	const { result, ran } = run(t, 'fix')
	assert.equal(result.status, 0, 'suite did not accept the fix ' + result.stdout)
	assert(ran)
	assert.match(result.stdout, /ledger.test.js/)
})
for (const mode of [
	'green',
	'empty',
	'skip',
	'duplicate',
	'infra',
	'no guard',
	'drop',
	'rename',
	'edit',
	'still',
	'guard',
]) {
	test('reject ' + mode, (t) => {
		const { result, ran } = run(t, mode)
		assert.equal(result.status, ['still', 'guard'].includes(mode) ? 1 : 2, result.stdout)
		assert.equal(ran, ['drop', 'rename', 'edit', 'still', 'guard'].includes(mode))
	})
}

test('a missing accessible element can reproduce a UI regression', (t) => {
	const { result, ran } = run(t, 'ui')
	assert.equal(result.status, 0, 'UI assertion was rejected')
	assert(ran)
})
