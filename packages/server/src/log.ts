const ts = () => new Date().toISOString().slice(11, 23);

let quiet = false;
/** Silence info logs (tests). */
export const setQuiet = (q: boolean) => {
  quiet = q;
};

export const log = {
  info: (...a: unknown[]) => {
    if (!quiet) console.log(ts(), ...a);
  },
  warn: (...a: unknown[]) => console.warn(ts(), 'WARN', ...a),
  error: (...a: unknown[]) => console.error(ts(), 'ERROR', ...a),
};
