/* Python for the compendium's notebooks. Runs Pyodide (CPython compiled to WebAssembly) in a
   worker so the page stays responsive while a cell runs. Each notebook has its own namespace;
   cells of one notebook share it, as in Jupyter. Stopping a run terminates this worker. */
const INDEX = 'https://cdn.jsdelivr.net/pyodide/v0.29.5/full/';
let py = null, booting = null, cur = null;
const spaces = new Map();

const post = (type, data) => postMessage({ type, id: cur, ...data });

function boot() {
  if (!booting) booting = (async () => {
    post('status', { text: 'Starting Python' });
    importScripts(INDEX + 'pyodide.js');
    py = await loadPyodide({ indexURL: INDEX });
    py.setStdout({ batched: s => post('stream', { name: 'stdout', text: s + '\n' }) });
    py.setStderr({ batched: s => post('stream', { name: 'stderr', text: s + '\n' }) });
    py.runPython("import os\nos.environ['MPLBACKEND'] = 'AGG'");
  })();
  return booting;
}

const FIGS = `
import sys as _sys
_out = []
if 'matplotlib.pyplot' in _sys.modules:
    import io as _io, base64 as _b64
    _plt = _sys.modules['matplotlib.pyplot']
    for _n in _plt.get_fignums():
        _buf = _io.BytesIO()
        _plt.figure(_n).savefig(_buf, format='png', dpi=110, bbox_inches='tight')
        _out.append(_b64.b64encode(_buf.getvalue()).decode())
    _plt.close('all')
_out
`;

// Keep only the frames from the reader's own cells, not Pyodide's internals.
function cleanTraceback(msg) {
  const lines = String(msg).split('\n');
  const first = lines.findIndex(l => /File "<cell/.test(l));
  if (first < 0) return lines.filter(l => !/\/lib\/python|_pyodide|pyodide\.asm/.test(l)).join('\n').trim();
  return ['Traceback (most recent call last):', ...lines.slice(first)].join('\n').trim();
}

self.onmessage = async ({ data: m }) => {
  if (m.type === 'reset') {
    const ns = spaces.get(m.ns);
    if (ns) { ns.destroy(); spaces.delete(m.ns); }
    return;
  }
  if (m.type !== 'run') return;
  cur = m.id;
  try {
    await boot();
    await py.loadPackagesFromImports(m.code, { messageCallback: s => { if (/^Loading /.test(s)) post('status', { text: s.replace(/\.+$/, '') }); } });
    let ns = spaces.get(m.ns);
    if (!ns) {
      ns = py.globals.get('dict')();
      ns.set('__name__', '__main__');
      spaces.set(m.ns, ns);
    }
    post('status', { text: 'Running' });
    const t0 = performance.now();
    await py.runPythonAsync(m.code, { globals: ns, filename: `<cell ${m.cell}>` });
    const ms = performance.now() - t0;
    let figs = [];
    try { const p = py.runPython(FIGS, { globals: py.globals.get('dict')() }); figs = p.toJs(); p.destroy(); } catch (e) { /* no figures */ }
    post('done', { ok: true, ms, figs });
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    if (!py) { booting = null; post('done', { ok: false, error: 'Python could not start in this browser: ' + msg }); return; }
    post('done', { ok: false, error: cleanTraceback(msg) });
  }
};
