import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { discoverChecks } from './discover.mjs'

function check(condition, message) {
	if (!condition) throw new Error(message)
}

// Parse the common Jest/Vitest JSON report. Require an actual assertion failure,
// exact file and test identities, and consistent totals and process status.
function inspect(files, { status, stdout }, search) {
	const report = JSON.parse(stdout)
	const [first] = report.testResults
	if (
		search &&
		status === 1 &&
		report.success === false &&
		report.numTotalTests === 0 &&
		report.numFailedTests === 0 &&
		report.numPassedTests === 0 &&
		report.testResults.length === 1 &&
		first.status === 'failed' &&
		Array.isArray(first.assertionResults) &&
		!first.assertionResults.length &&
		path.relative('.', first.name) === files[0]
	)
		return null
	const pending = new Set(files)
	const tests = new Set()
	const failures = []
	for (const suite of report.testResults) {
		const file = path.relative('.', suite.name)
		check(pending.delete(file) && suite.assertionResults.length, 'unexpected or empty suite')
		const before = failures.length
		for (const test of suite.assertionResults) {
			const id = JSON.stringify([file, test.fullName])
			check(
				typeof test.fullName === 'string' && test.fullName.trim() && !tests.has(id),
				'missing or duplicate test name',
			)
			tests.add(id)
			if (test.status === 'passed') {
				check(!test.failureMessages?.length, 'passing test reported failures')
				continue
			}
			check(test.status === 'failed', 'skipped or incomplete test')
			const message = test.failureMessages?.[0]
			check(
				typeof message === 'string' &&
					/^(AssertionError\b|TestingLibraryElementError: (?:Unable to find|Found multiple)\b|Error: expect\(|expect\()/.test(
						message.trim(),
					),
				'failure needs diagnosis before dispatch',
			)
			failures.push([file, test.fullName, message.split('\n')[0].slice(0, 240)])
		}
		check(
			suite.status === (failures.length > before ? 'failed' : 'passed'),
			'inconsistent suite status',
		)
	}
	const passed = tests.size - failures.length
	const accepted = !failures.length
	check(
		!pending.size &&
			report.numTotalTests === tests.size &&
			report.numPassedTests === passed &&
			report.numFailedTests === failures.length &&
			report.success === accepted &&
			status === (accepted ? 0 : 1),
		'incomplete or inconsistent report',
	)
	const evidence = accepted
		? passed + ' checks passed'
		: JSON.stringify(failures.slice(0, 5)).slice(0, 3000)
	return {
		inventory: JSON.stringify([...tests].sort()),
		accepted,
		passed,
		failed: failures.length,
		evidence,
	}
}

export function prepareSuite(goal, count, execute, record, search = false, authored) {
	const files = authored
		? [authored]
		: discoverChecks(goal)
				.slice(0, count)
				.map((r) => r.name)
	check(search ? files.length > 0 : files.length === count, 'insufficient candidate tests')
	check(
		files.every((file) => !file.startsWith('-') && !/[\r\n]/.test(file)),
		'unsupported test path',
	)
	function fingerprint(files) {
		const digest = createHash('sha256')
		for (const file of files) {
			check(
				fs.realpathSync(file) === path.resolve(file) && fs.lstatSync(file).isFile(),
				'test source changed',
			)
			digest.update(JSON.stringify(file)).update(fs.readFileSync(file))
		}
		return digest.digest('hex')
	}

	const groups = []
	let passed = 0,
		failed = 0
	const evidence = []
	for (const batch of search ? files.map((name) => [name]) : [files]) {
		const frozen = fingerprint(batch)
		const baseline = inspect(batch, execute(0, batch), search)
		check(fingerprint(batch) === frozen, 'test source changed during check')
		if (!baseline) {
			record('unavailable', { files: batch, reason: 'failed to collect tests' })
			continue
		}
		const { inventory, ...summary } = baseline
		record('baseline', { files: batch, frozen, ...summary })
		groups.push({ batch, frozen, inventory })
		passed += baseline.passed
		failed += baseline.failed
		if (baseline.failed) evidence.push(baseline.evidence)
		if (passed && failed) break
	}
	function unchanged() {
		for (const { batch, frozen } of groups)
			check(fingerprint(batch) === frozen, 'test source changed')
	}
	unchanged()
	check(failed && passed, 'need both a failing assertion and a passing guard')
	return {
		evidence: evidence.join('\n').slice(0, 3000),
		verify(attempt) {
			unchanged()
			for (const { batch, inventory } of groups) {
				const { inventory: current, ...verdict } = inspect(batch, execute(attempt, batch))
				unchanged()
				check(inventory === current, 'test inventory changed')
				if (!verdict.accepted) return verdict
			}
			return { accepted: true, evidence: passed + failed + ' checks passed' }
		},
	}
}
