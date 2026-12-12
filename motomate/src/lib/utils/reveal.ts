import { prefersReducedMotion } from './appearance.js';

export function reveal(el: HTMLElement) {
	const reduce = prefersReducedMotion();
	el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
}
