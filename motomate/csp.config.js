/** @type {import('@sveltejs/kit/vite').Config['csp']} */
export const csp = {
	mode: 'nonce',
	directives: {
		'default-src': ['self'],
		'script-src': ['self'],
		'style-src': ['self', 'unsafe-inline'],
		'img-src': ['self', 'data:', 'blob:', 'https://*.tile.openstreetmap.org'],
		'font-src': ['self', 'data:'],
		'connect-src': ['self'],
		'worker-src': ['self', 'blob:'],
		'manifest-src': ['self'],
		'object-src': ['none'],
		'base-uri': ['self'],
		'form-action': ['self'],
		'frame-ancestors': ['none']
	}
};
