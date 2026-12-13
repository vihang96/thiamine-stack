import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, test } from 'node:test'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { runReviewer } from '../scripts/watcher.mjs'
import { reviewBody } from '../scripts/core.mjs'

const exec = promisify(execFile)
const dimensions = ['correctness', 'organization', 'tests', 'performance']
const order = [...dimensions, 'verification']
const directories = []
afterEach(async () => {
	await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

function finding(dimension, id = `${dimension}-issue`) {
	return {
		id,
		dimension,
		priority: 'P2',
		blocking: true,
		path: 'src/a.ts',
		line: 1,
		title: 'Preserve the retry state',
		failure: 'A repeated receipt schedules another resend.',
		evidence: 'The retained reproduction shows retryScheduled=true for a settled receipt.',
		fixCondition: 'Preserve the terminal state when settling a repeated receipt.',
		verified: true,
	}
}

function stage(name, packet) {
	return {
		status: 'complete',
		headSha: packet.pr.head.sha,
		baseSha: packet.pr.base.sha,
		allMaterialHunksReviewed: true,
		summary: `Reviewed ${name}.`,
		dimensions: [
			{
				name,
				reviewed: true,
				assessment: `Traced ${name} against the changed function.`,
				evidence: [`Inspected ${packet.files[0].filename}:1 for ${name}.`],
			},
		],
		findings: [],
		previousFindings: (packet.previous?.findings ?? [])
			.filter((item) => item.dimension === name)
			.map((item) => ({
				id: item.id,
				status: 'fixed',
				evidence: `The regression for ${item.id} now passes.`,
			})),
		testEvidence: [`Focused ${name} regression passes.`],
		limitations: [`Live ${name} dependencies were not exercised.`],
	}
}

function verification(stages) {
	const report = structuredClone(stages.correctness)
	delete report.dimensions
	delete report.allMaterialHunksReviewed
	return {
		...report,
		summary: 'Verified the candidates against their reproductions.',
		findings: dimensions.flatMap((name) => structuredClone(stages[name].findings)),
		previousFindings: dimensions.flatMap((name) => structuredClone(stages[name].previousFindings)),
		testEvidence: ['Verification reproduction passes.'],
		limitations: ['Verification did not exercise live dependencies.'],
		candidateDispositions: dimensions.flatMap((name) =>
			stages[name].findings.map((item) => ({
				id: item.id,
				status: 'confirmed',
				evidence: `Reproduced ${item.id} against the pinned head.`,
				duplicateOf: null,
			})),
		),
	}
}

async function fixture({ previous = [], discussion = [], docsOnly = false } = {}) {
	const root = await mkdtemp(join(tmpdir(), 'pr-sweep-flow-'))
	directories.push(root)
	const source = join(root, 'source')
	await mkdir(join(source, 'src'), { recursive: true })
	await exec('/usr/bin/git', ['init', source])
	const git = (args) =>
		exec('/usr/bin/git', [
			'-C',
			source,
			'-c',
			'user.name=Test',
			'-c',
			'user.email=test@example.com',
			...args,
		])
	const trackedPath = docsOnly ? 'src/usage.md' : 'src/a.ts'
	await writeFile(
		join(source, trackedPath),
		docsOnly ? '# Usage\n' : 'export const retry = false\n',
	)
	await git(['add', trackedPath])
	await git(['commit', '-m', 'base'])
	const base = (await git(['rev-parse', 'HEAD'])).stdout.trim()
	await writeFile(
		join(source, trackedPath),
		docsOnly ? '# Retry usage\n' : 'export const retry = true\n',
	)
	await git(['commit', '-am', 'change retry'])
	const head = (await git(['rev-parse', 'HEAD'])).stdout.trim()
	const packet = {
		pr: { number: 1, head: { sha: head }, base: { sha: base } },
		files: [{ filename: trackedPath }],
		reviews: [],
		discussion,
		previous: previous.length ? { headSha: base, findings: previous } : null,
	}
	const runDir = join(root, 'run')
	await mkdir(runDir)
	await writeFile(join(runDir, 'packet.json'), JSON.stringify(packet))
	const codex = join(root, 'codex.mjs')
	await writeFile(
		codex,
		`#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
const args = process.argv.slice(2);
const runDir = args[args.indexOf('--add-dir') + 1];
const output = args[args.indexOf('--output-last-message') + 1];
const schemaPath = args[args.indexOf('--output-schema') + 1];
const name = basename(dirname(output));
const settings = JSON.parse(await readFile(${JSON.stringify(join(root, 'responses.json'))}, 'utf8'));
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
const preceding = [];
const precedingFindings = {};
for (const earlier of ${JSON.stringify(order)}.slice(0, ${JSON.stringify(order)}.indexOf(name))) {
  try {
    const report = JSON.parse(await readFile(join(runDir, 'stages', earlier, 'review.json'), 'utf8'));
    precedingFindings[earlier] = report.findings.map((item) => item.id);
    preceding.push(earlier);
  }
  catch { preceding.push('missing:' + earlier); }
}
await appendFile(join(runDir, 'calls.jsonl'), JSON.stringify({ name, output, schemaPath, preceding }) + '\\n');
await writeFile(join(dirname(output), 'received.json'), JSON.stringify({ prompt, schema, precedingFindings }));
if (settings.delayMs) await new Promise((done) => setTimeout(done, settings.delayMs));
if (settings.checkoutMutation?.stage === name) {
  const checkout = args[args.indexOf('-C') + 1];
  await appendFile(join(checkout, ${JSON.stringify(trackedPath)}), '\\nFixture change.\\n');
  if (settings.checkoutMutation.type === 'commit') {
    execFileSync('/usr/bin/git', ['-C', checkout, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-am', 'fixture mutation']);
  }
  const headSha = execFileSync('/usr/bin/git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const diff = execFileSync('/usr/bin/git', ['-C', checkout, 'diff', 'HEAD', '--name-only'], { encoding: 'utf8' }).trim();
  await writeFile(join(dirname(output), 'checkout-state.json'), JSON.stringify({ headSha, diff }));
}
if (settings.tamperStage && name === 'verification') {
  const target = join(runDir, 'stages', settings.tamperStage, 'review.json');
  const report = JSON.parse(await readFile(target, 'utf8'));
  report.summary = 'Verifier rewrote an earlier completed report.';
  await writeFile(target, JSON.stringify(report));
}
if (!settings.reports[name]) throw new Error('Unexpected invocation: ' + name);
await writeFile(output, JSON.stringify(settings.reports[name]));
process.stdout.write('fixture completed ' + name + '\\n');
`,
	)
	await chmod(codex, 0o700)
	const reports = Object.fromEntries(dimensions.map((name) => [name, stage(name, packet)]))
	return {
		root,
		runDir,
		packet,
		reports,
		async run({
			final = verification(reports),
			delayMs = 0,
			timeoutMinutes = 1,
			checkoutMutation = null,
			tamperStage = null,
		} = {}) {
			await writeFile(
				join(root, 'responses.json'),
				JSON.stringify({
					reports: { ...reports, verification: final },
					delayMs,
					checkoutMutation,
					tamperStage,
				}),
			)
			const env = {
				GIT_CONFIG_COUNT: '1',
				GIT_CONFIG_KEY_0: `url.${source}.insteadOf`,
				GIT_CONFIG_VALUE_0: 'https://github.com/Org/repo.git',
			}
			const original = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]))
			Object.assign(process.env, env)
			try {
				return await runReviewer(
					{
						repo: 'Org/repo',
						repositoryPath: source,
						gitPath: '/usr/bin/git',
						codexPath: codex,
						reviewTimeoutMinutes: timeoutMinutes,
					},
					packet,
					runDir,
				)
			} finally {
				for (const [key, value] of Object.entries(original)) {
					if (value === undefined) delete process.env[key]
					else process.env[key] = value
				}
			}
		},
		async calls() {
			const lines = await readFile(join(runDir, 'calls.jsonl'), 'utf8')
			return lines
				.trim()
				.split('\n')
				.filter(Boolean)
				.map((line) => JSON.parse(line))
		},
		async received(name) {
			return JSON.parse(await readFile(join(runDir, 'stages', name, 'received.json'), 'utf8'))
		},
	}
}

test('reviewer runs four scoped reviews in order before verification and retains each artifact', async () => {
	const f = await fixture()
	await f.run()
	const calls = await f.calls()
	assert.deepEqual(
		calls.map((item) => item.name),
		order,
	)
	for (const [index, call] of calls.entries()) {
		assert.deepEqual(call.preceding, order.slice(0, index))
		assert.equal(dirname(call.output), join(f.runDir, 'stages', call.name))
		assert.equal(basename(call.schemaPath), 'schema.json')
		const artifacts = await readdir(dirname(call.output))
		for (const filename of ['prompt.txt', 'schema.json', 'review.json', 'codex.log'])
			assert.ok(artifacts.includes(filename), `${call.name} retains ${filename}`)
		const received = await f.received(call.name)
		assert.deepEqual(
			received.schema.properties.findings.items.properties.path.enum,
			f.packet.files.map((file) => file.filename),
		)
		assert.equal(await readFile(join(dirname(call.output), 'prompt.txt'), 'utf8'), received.prompt)
		assert.match(
			await readFile(join(dirname(call.output), 'codex.log'), 'utf8'),
			/fixture completed/,
		)
		if (call.name !== 'verification') {
			const shape = received.schema.properties.dimensions
			assert.deepEqual(shape.items.properties.name.enum, [call.name])
			assert.ok(shape.items.required.includes('evidence'))
			assert.ok(received.schema.required.includes('allMaterialHunksReviewed'))
		} else {
			assert.deepEqual(received.schema.properties.findings.items.properties.verified.enum, [true])
			for (const field of ['dimensions', 'allMaterialHunksReviewed']) {
				assert.equal(Object.hasOwn(received.schema.properties, field), false)
				assert.equal(received.schema.required.includes(field), false)
			}
			assert.equal(received.schema.additionalProperties, false)
		}
	}
	assert.equal((await readdir(f.runDir)).includes('scratch'), false)
})

test('confirmed nonblocking coverage findings survive assembly and delivery without runtime findings', async () => {
	const f = await fixture()
	f.reports.correctness.dimensions[0].assessment = 'The changed behavior is correct at this head.'
	f.reports.tests.findings = [
		['reject-invalid-receipts', 'Reject invalid receipts before publication'],
		['rollback-publication', 'Assert rollback after a partial publication'],
		['release-reservations', 'Assert reservation release after cancellation'],
	].map(([id, title]) => ({
		...finding('tests', `tests-${id}`),
		title,
		blocking: false,
		failure: `Removing ${id} behavior would still pass the existing assertions.`,
		fixCondition: `Add an assertion that rejects the ${id} counterfactual.`,
	}))
	const final = verification(f.reports)
	const result = await f.run({ final })
	assert.deepEqual(result.findings, final.findings)
	assert.equal(result.findings.length, 3)
	const body = reviewBody(
		{ ...f.packet.pr, base: { ...f.packet.pr.base, repo: { full_name: 'Org/repo' } } },
		'coverage-retention',
		result,
		{},
	)
	assert.match(body, /^No blocking findings\./)
	for (const item of result.findings) {
		assert.ok(body.includes(item.title))
		assert.ok(body.includes(item.failure))
		assert.ok(body.includes(item.fixCondition))
	}
})

test('each reviewer subprocess receives only its canonical brief exactly once', async () => {
	const candidateBrief = await readFile(
		new URL('../../interrogate/playbooks/prepare-candidates.md', import.meta.url),
		'utf8',
	)
	const angleBriefs = await Promise.all(
		[
			['correctness', 'state-and-ownership'],
			['tests', 'claim-to-assertion'],
		].map(async ([name, angle]) => [
			name,
			await readFile(
				new URL(`../../interrogate/playbooks/angles/${angle}.md`, import.meta.url),
				'utf8',
			),
		]),
	)
	const briefs = Object.fromEntries(
		await Promise.all(
			order.map(async (name) => [
				name,
				await readFile(
					new URL(
						name === 'verification'
							? '../../interrogate/playbooks/verify-candidates.md'
							: `../../interrogate/playbooks/dimensions/${name}.md`,
						import.meta.url,
					),
					'utf8',
				),
			]),
		),
	)
	const f = await fixture()
	await f.run()
	for (const name of order) {
		const { prompt } = await f.received(name)
		if (name === 'verification') {
			for (const path of [
				'../../interrogate/SKILL.md',
				'../../interrogate/playbooks/prepare-candidates.md',
			])
				assert.ok(prompt.includes(fileURLToPath(new URL(path, import.meta.url))))
		}
		assert.equal(prompt.split(candidateBrief).length - 1, name === 'verification' ? 0 : 1)
		for (const [owner, angleBrief] of angleBriefs)
			assert.equal(prompt.split(angleBrief).length - 1, name === owner ? 1 : 0)
		if (name !== 'verification')
			assert.match(prompt, new RegExp(`ASSIGNED REVIEW DIMENSION: ${name}`))
		for (const other of order) {
			assert.equal(
				prompt.split(briefs[other]).length - 1,
				other === name ? 1 : 0,
				`${name} receives only its own canonical brief, once`,
			)
		}
	}
})

test('a concrete unverified stage candidate reaches final verification with a normalized ID', async () => {
	const f = await fixture()
	f.reports.correctness.findings.push({
		...finding('correctness', 'unresolved-state'),
		verified: false,
		evidence:
			'The changed path reaches the resend; verify whether the receipt can already be settled.',
	})
	const final = verification(f.reports)
	final.findings[0].id = 'correctness-unresolved-state'
	final.findings[0].verified = true
	final.candidateDispositions[0].id = 'correctness-unresolved-state'
	const result = await f.run({ final })
	const stage = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'correctness', 'review.json'), 'utf8'),
	)
	assert.equal(stage.findings[0].id, 'correctness-unresolved-state')
	assert.equal(stage.findings[0].verified, false)
	assert.equal(result.findings[0].verified, true)
	assert.equal(result.findings[0].id, stage.findings[0].id)
	assert.equal((await f.calls()).length, order.length)
})

test('a refuted unverified stage candidate does not become a published finding', async () => {
	const f = await fixture()
	f.reports.correctness.findings.push({ ...finding('correctness'), verified: false })
	const final = verification(f.reports)
	final.findings = []
	final.candidateDispositions[0] = {
		id: 'correctness-issue',
		status: 'refuted',
		evidence: 'The settled-state guard exits before reaching the resend.',
		duplicateOf: null,
	}
	const result = await f.run({ final })
	assert.deepEqual(result.findings, [])
	const retained = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'verification', 'review.json'), 'utf8'),
	)
	assert.equal(retained.candidateDispositions[0].status, 'refuted')
})

test('the candidate queue preserves more than eight scenarios before final ranking', async () => {
	const f = await fixture()
	f.reports.correctness.findings = Array.from({ length: 9 }, (_, index) => ({
		...finding('correctness', `correctness-state-${index}`),
		verified: false,
		failure: `Receipt state ${index} may reach the resend path; verify its exit guard.`,
	}))
	const final = verification(f.reports)
	final.findings = []
	for (const disposition of final.candidateDispositions) {
		disposition.status = 'refuted'
		disposition.evidence = `The source exit guard blocks ${disposition.id} before resend.`
	}
	const result = await f.run({ final })
	assert.deepEqual(result.findings, [])
	const stage = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'correctness', 'review.json'), 'utf8'),
	)
	assert.equal(stage.findings.length, 9)
	const retained = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'verification', 'review.json'), 'utf8'),
	)
	assert.deepEqual(
		retained.candidateDispositions.map((item) => item.id),
		stage.findings.map((item) => item.id),
	)
})

test('a stage candidate cannot remain unverified in the final report', async () => {
	const f = await fixture()
	f.reports.correctness.findings.push({ ...finding('correctness'), verified: false })
	await assert.rejects(f.run(), /not verified/)
})

test('an unverified stage candidate still requires a final disposition', async () => {
	const f = await fixture()
	f.reports.correctness.findings.push({ ...finding('correctness'), verified: false })
	const final = verification(f.reports)
	final.findings = []
	final.candidateDispositions = []
	await assert.rejects(f.run({ final }), /stage candidate was not verified/)
})

test('unresolved material verification of a stage candidate cannot produce a completed report', async () => {
	const f = await fixture()
	f.reports.correctness.findings.push({ ...finding('correctness'), verified: false })
	const final = verification(f.reports)
	final.status = 'incomplete'
	final.findings = []
	final.candidateDispositions = []
	await assert.rejects(f.run({ final }), /Final verification is incomplete/)
	await assert.rejects(readFile(join(f.runDir, 'review.json')), { code: 'ENOENT' })
})

test('candidate confirmation state must still be a boolean at the stage boundary', async () => {
	const f = await fixture()
	f.reports.correctness.findings.push({ ...finding('correctness'), verified: null })
	await assert.rejects(f.run(), /not verified/)
	assert.equal((await f.calls()).length, 1)
})

test('an empty pinned diff cannot produce findings in any reviewer schema', async () => {
	const f = await fixture()
	f.packet.pr.base.sha = f.packet.pr.head.sha
	f.packet.files = []
	for (const report of Object.values(f.reports)) report.baseSha = f.packet.pr.head.sha
	const result = await f.run()
	assert.deepEqual(result.findings, [])
	for (const name of order) {
		const { schema } = await f.received(name)
		assert.equal(schema.properties.findings.maxItems, 0)
		assert.equal('enum' in schema.properties.findings.items.properties.path, false)
	}
})

test('final result preserves stage assessments, evidence, limitations, and test results', async () => {
	const f = await fixture()
	const final = verification(f.reports)
	const result = await f.run({ final })
	assert.deepEqual(
		result.dimensions,
		dimensions.flatMap((name) => f.reports[name].dimensions),
	)
	for (const name of dimensions) {
		assert.ok(result.limitations.includes(f.reports[name].limitations[0]))
		assert.ok(result.testEvidence.includes(f.reports[name].testEvidence[0]))
	}
	assert.ok(result.limitations.includes(final.limitations[0]))
	assert.ok(result.testEvidence.includes(final.testEvidence[0]))
	assert.equal(result.allMaterialHunksReviewed, true)
	const retained = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'verification', 'review.json'), 'utf8'),
	)
	assert.deepEqual(retained, final)
	for (const field of ['dimensions', 'allMaterialHunksReviewed'])
		assert.equal(Object.hasOwn(retained, field), false)
	assert.deepEqual(JSON.parse(await readFile(join(f.runDir, 'review.json'), 'utf8')), result)
})

test('empty verification evidence cannot erase the validated stages evidence and limitations', async () => {
	const f = await fixture()
	for (const name of dimensions) {
		f.reports[name].testEvidence.push('The shared pinned-checkout regression passes.')
		f.reports[name].limitations.push('The shared live dependency was not exercised.')
	}
	const final = verification(f.reports)
	final.testEvidence = []
	final.limitations = []
	const result = await f.run({ final })
	for (const field of ['testEvidence', 'limitations'])
		assert.deepEqual(result[field], [
			...new Set(dimensions.flatMap((name) => f.reports[name][field])),
		])
	assert.deepEqual(
		JSON.parse(await readFile(join(f.runDir, 'stages', 'verification', 'review.json'), 'utf8')),
		final,
	)
})

test('verification cannot replace the assessments produced by the dimension reviews', async () => {
	const f = await fixture()
	const final = verification(f.reports)
	final.dimensions = dimensions.flatMap((name) => structuredClone(f.reports[name].dimensions))
	final.dimensions[0].assessment = 'Verifier replacement assessment.'
	await assert.rejects(f.run({ final }), /dimension|assessment/i)
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		order,
	)
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
})

for (const [name, change, message] of [
	[
		'unchanged stage assessments supplied by the verifier',
		(report, reports) => {
			report.dimensions = dimensions.flatMap((name) => structuredClone(reports[name].dimensions))
		},
		/dimension|verifier|field/i,
	],
	[
		'stage coverage supplied by the verifier',
		(report) => {
			report.allMaterialHunksReviewed = true
		},
		/allMaterialHunksReviewed|coverage|verifier|field/i,
	],
	[
		'incomplete verifier status',
		(report) => {
			report.status = 'incomplete'
		},
		/incomplete/i,
	],
	[
		'a verifier with a different head',
		(report) => {
			report.headSha = 'a'.repeat(40)
		},
		/SHA|head/i,
	],
	[
		'a verifier with a different base',
		(report) => {
			report.baseSha = 'b'.repeat(40)
		},
		/SHA|base/i,
	],
]) {
	test(`verification rejects ${name}`, async () => {
		const f = await fixture()
		const final = verification(f.reports)
		change(final, f.reports)
		await assert.rejects(f.run({ final }), message)
		assert.deepEqual(
			(await f.calls()).map((item) => item.name),
			order,
		)
		assert.equal((await readdir(f.runDir)).includes('review.json'), false)
	})
}

test('a dimension that does not apply retains its concrete skip assessment', async () => {
	const f = await fixture()
	f.reports.performance.dimensions[0] = {
		name: 'performance',
		reviewed: false,
		assessment:
			'Only a literal error message changed; no query, loop, allocation, or retry changed.',
		evidence: ['Inspected src/a.ts:1; the changed literal introduces no additional work.'],
	}
	const result = await f.run()
	assert.deepEqual(result.dimensions[3], f.reports.performance.dimensions[0])
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		order,
	)
})

test('a documentation-only change can skip correctness with concrete source evidence', async () => {
	const f = await fixture({ docsOnly: true })
	f.reports.correctness.dimensions[0] = {
		name: 'correctness',
		reviewed: false,
		assessment: 'The patch changes a Markdown heading and has no executable behavior.',
		evidence: [
			'src/usage.md:1 changes the heading from Usage to Retry usage; no source files changed.',
		],
	}
	const result = await f.run()
	assert.deepEqual(result.dimensions[0], f.reports.correctness.dimensions[0])
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		order,
	)
})

test('a skipped correctness review without source evidence stops the sequence', async () => {
	const f = await fixture({ docsOnly: true })
	f.reports.correctness.dimensions[0].reviewed = false
	f.reports.correctness.dimensions[0].assessment = 'Only documentation changed.'
	f.reports.correctness.dimensions[0].evidence = []
	await assert.rejects(f.run(), /correctness|evidence/i)
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		['correctness'],
	)
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
})

test('an incomplete fourth review prevents verification after the earlier reviews complete', async () => {
	const f = await fixture()
	f.reports.performance.status = 'incomplete'
	await assert.rejects(f.run(), /incomplete/i)
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		dimensions,
	)
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
})

for (const [name, change, message] of [
	[
		'incomplete coverage',
		(report) => {
			report.allMaterialHunksReviewed = false
		},
		/incomplete/i,
	],
	[
		'incomplete status',
		(report) => {
			report.status = 'incomplete'
		},
		/incomplete/i,
	],
	[
		'a different head',
		(report) => {
			report.headSha = 'a'.repeat(40)
		},
		/SHA|head/i,
	],
	[
		'a different base',
		(report) => {
			report.baseSha = 'b'.repeat(40)
		},
		/SHA|base/i,
	],
	[
		'missing evidence',
		(report) => {
			report.dimensions[0].evidence = []
		},
		/evidence/i,
	],
	[
		'blank evidence',
		(report) => {
			report.dimensions[0].evidence = [' ']
		},
		/evidence/i,
	],
	[
		'another review dimension',
		(report) => {
			report.dimensions[0].name = 'performance'
		},
		/dimension/i,
	],
	[
		'a finding outside the changed files',
		(report) => {
			report.findings = [{ ...finding('correctness'), path: 'src/unchanged.ts' }]
		},
		/changed file|scope/i,
	],
	[
		'a finding assigned to another dimension',
		(report) => {
			report.findings = [finding('performance')]
		},
		/dimension|scope/i,
	],
]) {
	test(`reviewer stops before the next stage after ${name}`, async () => {
		const f = await fixture()
		change(f.reports.correctness)
		await assert.rejects(f.run(), message)
		assert.deepEqual(
			(await f.calls()).map((item) => item.name),
			['correctness'],
		)
		assert.equal((await readdir(f.runDir)).includes('review.json'), false)
		assert.equal((await readdir(f.runDir)).includes('scratch'), false)
	})
}

test('prior findings are routed by dimension and keep their IDs when still open', async () => {
	const previous = dimensions.map((name) => finding(name, `prior-${name}`))
	const f = await fixture({ previous })
	for (const name of dimensions) {
		f.reports[name].findings = [previous.find((item) => item.dimension === name)]
		f.reports[name].previousFindings[0].status = 'still_open'
	}
	const result = await f.run()
	assert.deepEqual(
		result.findings.map((item) => item.id),
		previous.map((item) => item.id),
	)
	assert.deepEqual(
		result.previousFindings.map((item) => item.id),
		previous.map((item) => item.id),
	)
	for (const name of dimensions) {
		const report = JSON.parse(await readFile(join(f.runDir, 'stages', name, 'review.json'), 'utf8'))
		assert.deepEqual(
			report.previousFindings.map((item) => item.id),
			[`prior-${name}`],
		)
		const scoped = JSON.parse(await readFile(join(f.runDir, 'stages', name, 'packet.json'), 'utf8'))
		assert.deepEqual(
			scoped.previous.findings.map((item) => item.id),
			[`prior-${name}`],
		)
		const { schema, prompt } = await f.received(name)
		assert.deepEqual(schema.properties.previousFindings.items.properties.id.enum, [`prior-${name}`])
		assert.match(prompt, new RegExp(`ASSIGNED REVIEW DIMENSION: ${name}`))
		assert.ok(prompt.includes(join(f.runDir, 'stages', name, 'packet.json')))
	}
})

test('a stage that marks a prior finding still open without relisting it keeps it as a candidate', async () => {
	const prior = finding('correctness', 'prior-retry-state')
	const f = await fixture({ previous: [prior] })
	f.reports.correctness.findings = []
	f.reports.correctness.previousFindings[0].status = 'still_open'
	const final = verification(f.reports)
	final.findings = [prior]
	final.candidateDispositions = [
		{ id: prior.id, status: 'confirmed', evidence: 'Reproduced on the new head.', duplicateOf: null },
	]
	const result = await f.run({ final })
	const stored = JSON.parse(await readFile(join(f.runDir, 'stages', 'correctness', 'review.json'), 'utf8'))
	assert.deepEqual(
		stored.findings.map((item) => [item.id, item.verified]),
		[[prior.id, false]],
	)
	assert.deepEqual(
		result.findings.map((item) => item.id),
		[prior.id],
	)
})

test('a discussion-only ID cannot be reported as a tracked prior finding', async () => {
	const f = await fixture({
		discussion: [{ id: 1, body: 'Earlier concern: discussion-only', user: { login: 'author' } }],
	})
	f.reports.correctness.previousFindings = [
		{
			id: 'discussion-only',
			status: 'fixed',
			evidence: 'The author says this concern is fixed.',
		},
	]
	await assert.rejects(f.run(), /prior finding|previous finding/i)
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		['correctness'],
	)
})

test('new finding IDs are scoped to their source stage before verification', async () => {
	const f = await fixture()
	f.reports.correctness.findings = [finding('correctness', 'same-id')]
	f.reports.organization.findings = [finding('organization', 'same-id')]
	const final = verification(f.reports)
	for (const item of final.findings) item.id = `${item.dimension}-${item.id}`
	final.candidateDispositions = final.findings.map((item) => ({
		id: item.id,
		status: 'confirmed',
		evidence: 'Reproduced independently.',
		duplicateOf: null,
	}))
	const result = await f.run({ final })
	assert.deepEqual(
		result.findings.map((item) => item.id),
		['correctness-same-id', 'organization-same-id'],
	)
	for (const name of ['correctness', 'organization']) {
		const stored = JSON.parse(await readFile(join(f.runDir, 'stages', name, 'review.json'), 'utf8'))
		assert.equal(stored.findings[0].id, `${name}-same-id`)
	}
	const { precedingFindings } = await f.received('verification')
	assert.deepEqual(precedingFindings.correctness, ['correctness-same-id'])
	assert.deepEqual(precedingFindings.organization, ['organization-same-id'])
})

test('verification cannot replace an open tracked ID with a new duplicate ID', async () => {
	const prior = finding('correctness', 'prior-retry-state')
	const f = await fixture({ previous: [prior] })
	f.reports.correctness.findings = [prior]
	f.reports.correctness.previousFindings[0].status = 'still_open'
	f.reports.organization.findings = [finding('organization')]
	const final = verification(f.reports)
	final.findings = [f.reports.organization.findings[0]]
	final.previousFindings[0] = {
		id: prior.id,
		status: 'not_applicable',
		evidence: 'The same issue is retained under the new organization finding ID.',
	}
	final.candidateDispositions[0] = {
		id: prior.id,
		status: 'duplicate',
		evidence: 'Both findings reproduce the same missing transition.',
		duplicateOf: 'organization-issue',
	}
	await assert.rejects(f.run({ final }), /prior|tracked|duplicate/i)
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		order,
	)
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
})

test('a duplicate group retains its confirmed tracked finding ID', async () => {
	const prior = finding('correctness', 'prior-retry-state')
	const f = await fixture({ previous: [prior] })
	f.reports.correctness.findings = [prior]
	f.reports.correctness.previousFindings[0].status = 'still_open'
	f.reports.organization.findings = [finding('organization')]
	const final = verification(f.reports)
	final.findings = [prior]
	final.candidateDispositions[1] = {
		id: 'organization-issue',
		status: 'duplicate',
		evidence: 'Both findings reproduce the same missing transition.',
		duplicateOf: prior.id,
	}
	const result = await f.run({ final })
	assert.deepEqual(
		result.findings.map((item) => item.id),
		[prior.id],
	)
	assert.deepEqual(result.previousFindings, f.reports.correctness.previousFindings)
})

for (const [name, change] of [
	[
		'missing candidate dispositions',
		(report) => {
			report.candidateDispositions = []
		},
	],
	[
		'an unknown candidate ID',
		(report) => {
			report.candidateDispositions[0].id = 'invented-id'
		},
	],
	[
		'missing disposition evidence',
		(report) => {
			report.candidateDispositions[0].evidence = ''
		},
	],
	[
		'a confirmed candidate absent from the final findings',
		(report) => {
			report.findings = []
		},
	],
	[
		'a refuted candidate retained in the final findings',
		(report) => {
			report.candidateDispositions[0].status = 'refuted'
		},
	],
	[
		'a duplicate without a surviving finding',
		(report) => {
			report.findings = []
			report.candidateDispositions[0].status = 'duplicate'
			report.candidateDispositions[0].duplicateOf = 'absent-survivor'
		},
	],
	[
		'a candidate duplicated to itself',
		(report) => {
			report.candidateDispositions[0].status = 'duplicate'
			report.candidateDispositions[0].duplicateOf = report.findings[0].id
		},
	],
	[
		'a final finding that no stage produced',
		(report) => {
			report.findings.push(finding('tests', 'tests-invented'))
		},
	],
]) {
	test(`verification rejects ${name}`, async () => {
		const f = await fixture()
		f.reports.correctness.findings = [finding('correctness')]
		const final = verification(f.reports)
		change(final)
		await assert.rejects(
			f.run({ final }),
			/candidate|disposition|confirmed|refuted|duplicate|invent|stage/i,
		)
		assert.deepEqual(
			(await f.calls()).map((item) => item.name),
			order,
		)
		assert.equal((await readdir(f.runDir)).includes('review.json'), false)
	})
}

test('incomplete verification does not require a forced disposition for an unresolved candidate', async () => {
	const f = await fixture()
	f.reports.correctness.findings = [finding('correctness')]
	const final = verification(f.reports)
	final.status = 'incomplete'
	final.findings = []
	final.candidateDispositions = []
	final.limitations = ['The candidate requires a database not available to this reviewer.']
	await assert.rejects(f.run({ final }), /verification is incomplete/i)
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
})

test('verification can refute a candidate and merge a duplicate into a confirmed survivor', async () => {
	const f = await fixture()
	for (const name of ['correctness', 'organization', 'tests'])
		f.reports[name].findings = [finding(name)]
	const final = verification(f.reports)
	final.findings = [f.reports.correctness.findings[0]]
	final.candidateDispositions[1] = {
		id: 'organization-issue',
		status: 'duplicate',
		evidence: 'Both reports reproduce the same missing state transition.',
		duplicateOf: 'correctness-issue',
	}
	final.candidateDispositions[2] = {
		id: 'tests-issue',
		status: 'refuted',
		evidence: 'The existing regression already covers this failure and passes.',
		duplicateOf: null,
	}
	const result = await f.run({ final })
	assert.deepEqual(
		result.findings.map((item) => item.id),
		['correctness-issue'],
	)
	const retained = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'verification', 'review.json'), 'utf8'),
	)
	assert.deepEqual(retained.candidateDispositions, final.candidateDispositions)
})

for (const name of order) {
	test(`a clean commit created during ${name} stops the reviewer before another call`, async () => {
		const f = await fixture()
		await assert.rejects(
			f.run({ checkoutMutation: { stage: name, type: 'commit' } }),
			/HEAD|checkout|commit/i,
		)
		assert.deepEqual(
			(await f.calls()).map((item) => item.name),
			order.slice(0, order.indexOf(name) + 1),
		)
		const checkout = JSON.parse(
			await readFile(join(f.runDir, 'stages', name, 'checkout-state.json'), 'utf8'),
		)
		assert.notEqual(checkout.headSha, f.packet.pr.head.sha)
		assert.equal(checkout.diff, '')
		assert.equal((await readdir(f.runDir)).includes('review.json'), false)
		assert.equal((await readdir(f.runDir)).includes('scratch'), false)
	})
}

test('an uncommitted product edit stops the reviewer before the next stage', async () => {
	const f = await fixture()
	await assert.rejects(
		f.run({ checkoutMutation: { stage: 'correctness', type: 'edit' } }),
		/tracked product|checkout/i,
	)
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		['correctness'],
	)
	const checkout = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'correctness', 'checkout-state.json'), 'utf8'),
	)
	assert.equal(checkout.headSha, f.packet.pr.head.sha)
	assert.equal(checkout.diff, 'src/a.ts')
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
	assert.equal((await readdir(f.runDir)).includes('scratch'), false)
})

test('verification cannot rewrite an earlier validated stage artifact', async () => {
	const f = await fixture()
	await assert.rejects(f.run({ tamperStage: 'correctness' }), /stage artifact changed/i)
	assert.deepEqual(
		(await f.calls()).map((item) => item.name),
		order,
	)
	const stored = JSON.parse(
		await readFile(join(f.runDir, 'stages', 'correctness', 'review.json'), 'utf8'),
	)
	assert.equal(stored.summary, 'Verifier rewrote an earlier completed report.')
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
	assert.equal((await readdir(f.runDir)).includes('scratch'), false)
})

test('the timeout bounds the entire sequence instead of restarting for each stage', async () => {
	const f = await fixture()
	await assert.rejects(
		f.run({ delayMs: 350, timeoutMinutes: 1 / 60 }),
		/timed out|deadline|timeout/i,
	)
	const calls = await f.calls()
	assert.ok(calls.length >= 1)
	assert.ok(calls.length < order.length)
	assert.equal(
		calls.some((item) => item.name === 'verification'),
		false,
	)
	assert.equal((await readdir(f.runDir)).includes('review.json'), false)
	assert.equal((await readdir(f.runDir)).includes('scratch'), false)
})
