#!/usr/bin/env node
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readJson } from './core.mjs'
import { loadConfig, runReviewer } from './watcher.mjs'

export async function replayReview(configPath, packetPath, outputPath) {
	const config = await loadConfig(configPath)
	const packet = await readJson(resolve(packetPath))
	if (
		packet.repo !== config.repo ||
		!Number.isSafeInteger(packet.pr?.number) ||
		![packet.pr.head?.sha, packet.pr.base?.sha].every((sha) => /^[a-f0-9]{40}$/.test(sha)) ||
		!Array.isArray(packet.files)
	)
		throw new Error('Replay requires a saved packet with repository, PR, pinned SHAs, and files')
	const runDir = resolve(outputPath)
	await mkdir(runDir)
	const started = Date.now()
	const report = await runReviewer(config, packet, runDir)
	return {
		runDir,
		headSha: report.headSha,
		baseSha: report.baseSha,
		elapsedMs: Date.now() - started,
		findings: report.findings.map(({ id, dimension, priority, title }) => ({
			id,
			dimension,
			priority,
			title,
		})),
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const args = process.argv.slice(2)
	if (args.length !== 3) {
		console.error('Usage: node replay-review.mjs CONFIG PACKET NEW_OUTPUT_DIRECTORY')
		process.exitCode = 1
	} else {
		try {
			console.log(JSON.stringify(await replayReview(...args), null, 2))
		} catch (error) {
			console.error(error.message)
			process.exitCode = 1
		}
	}
}
