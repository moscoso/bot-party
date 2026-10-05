// JSON API helpers. Errors throw with the server's message.

async function request(method, path, body) {
	const res = await fetch(path, {
		method,
		headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
		body: body !== undefined ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let data = text;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		// not JSON
	}
	if (!res.ok) throw new Error((data && data.error) || `${res.status} ${res.statusText}`);
	return data;
}

export const api = {
	get: path => request("GET", path),
	post: (path, body = {}) => request("POST", path, body),
	del: path => request("DELETE", path),
};

/** Query string from an object, skipping empty values */
export function qs(params) {
	const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false);
	return entries.length ? "?" + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])) : "";
}
