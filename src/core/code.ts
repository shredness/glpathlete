/**
 * How a code chosen on the server travels. Letters, digits, - and _ go as they are. Anything else, like the symbols a password
 * manager puts in, goes as x- and the bytes in hex, so no symbol can mean something to a header, a link or the web server.
 * deploy/sync.sh and deploy/garmin.sh do the same to theirs. A code that has been through here comes out the same again.
 */
export const wire = (code: string): string => { const c = code.trim(); return !c || /^[A-Za-z0-9_-]+$/.test(c) ? c : `x-${[...new TextEncoder().encode(c)].map((x) => x.toString(16).padStart(2, '0')).join('')}`; };
