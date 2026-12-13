// Plans belong to individual arms. An observed maximum cannot supply a missing plan.
export function summarize(data) {
	if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.keys(data).length)
		throw new Error('expected named trial groups')
	return Object.fromEntries(
		Object.entries(data).map(([label, group]) => {
			const { planned = null, trials } = group ?? {}
			if (!label.trim() || !Array.isArray(trials) || !trials.length)
				throw new Error('expected observed trials')
			const ids = new Set()
			let passed = 0
			for (const { id, passed: success } of trials) {
				if (
					!(
						(typeof id === 'string' && id.trim() === id && id.length) ||
						Number.isSafeInteger(id)
					) ||
					ids.has(String(id)) ||
					typeof success !== 'boolean'
				)
					throw new Error('expected unique trial IDs and boolean outcomes')
				ids.add(String(id))
				if (success) passed++
			}
			const observed = ids.size
			if (planned !== null && (!Number.isSafeInteger(planned) || planned < observed))
				throw new Error('invalid trial plan')
			return [
				label,
				{ passed, observed, planned, missing: planned === null ? null : planned - observed },
			]
		}),
	)
}
