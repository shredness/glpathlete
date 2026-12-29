// Introduces two devices to each other. Each leaves one note, which it locked before sending, under a name only the two of
// them can work out, and the other takes it away. Nothing is written to disk, nothing is logged, and no log of anyone's
// ever comes this way: once they have found each other the two devices talk directly.
function pass(r) {
  const box = ngx.shared.meet, at = r.uri.slice(-71);
  r.headersOut['X-Link'] = 'meet';
  // so that it can also serve an app that lives at another address. There is no sign-in here for a stranger's page to borrow
  r.headersOut['Access-Control-Allow-Origin'] = '*';
  r.headersOut['Access-Control-Expose-Headers'] = 'X-Link';
  r.headersOut['Cache-Control'] = 'no-store';
  r.headersOut['Content-Type'] = 'text/plain';
  if (r.method === 'GET') {
    const note = box.pop(at);
    return note === undefined ? r.return(204) : r.return(200, note);
  }
  if (r.method !== 'POST') return r.return(405);
  const note = r.requestText;
  if (!note || note.length > 12000 || !/^[0-9a-f]+$/.test(note)) return r.return(400);
  // a name is used once: nobody can put another note in the place of one that is waiting
  return r.return(box.add(at, note) ? 201 : 409);
}
export default { pass };
