const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const activeLevel = process.env.LOG_LEVEL
  ? LEVELS[process.env.LOG_LEVEL.toLowerCase()] || LEVELS.info
  : process.env.NODE_ENV === 'test'
    ? LEVELS.error
    : LEVELS.info;

function write(level, message, meta) {
  if (LEVELS[level] < activeLevel) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
  };
  const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
  stream.write(`${JSON.stringify(entry)}\n`);
}

export const logger = {
  debug: (msg, meta) => write('debug', msg, meta),
  info: (msg, meta) => write('info', msg, meta),
  warn: (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
};
