import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

// The author is a separate read-only process. Only the controller creates the new file.
export function authorTest(goal, write) {
	const head = git('rev-parse', 'HEAD')
	function pristine() {
		if (
			git('rev-parse', 'HEAD') !== head ||
			git('status', '--porcelain', '--untracked-files=normal')
		)
			throw new Error('author requires an unchanged clean checkout')
	}
	pristine()
	const response = write(
		`Design a regression test for the request below. Inspect this checkout read-only. Return just one JSON object {"file":"name.test.ts","source":"..."} for a new Jest or Vitest test in an existing directory. Test the observable outcome through an existing interface and include a separate passing preservation case. Allow alternative correct implementations. Use local fixtures. No edits, network, shell or external effects in the test. Do not implement the fix or delegate.\n\n` +
			goal,
	)
	pristine()
	const { file, source } = JSON.parse(response)
	if (
		typeof file !== 'string' ||
		!/^(?:[\w][\w.-]*\/)*[\w][\w.-]*\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file) ||
		fs.realpathSync(path.dirname(file)) !== path.resolve(path.dirname(file)) ||
		typeof source !== 'string' ||
		!source.trim() ||
		Buffer.byteLength(source) > 65536
	)
		throw new Error('expected a new test file and source')
	fs.writeFileSync(file, source, { flag: 'wx', mode: 0o600 })
	return file
}
