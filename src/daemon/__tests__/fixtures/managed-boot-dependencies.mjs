// Resolve external dependencies of copied compiled fixtures from the workspace.
// Application paths must first resolve as an import from the admitted app.
import { isBuiltin, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const parentURL = pathToFileURL(join(process.cwd(), 'package.json')).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes('shared/paths.js') && !context.parentURL?.endsWith('/out/daemon/application.js')) {
      throw new Error('Shared paths imported before managed application admission');
    }
    if (specifier.includes('/db/') || specifier === 'lmdb' || specifier.startsWith('@lancedb/')) {
      throw new Error('Test fixture cannot load application stores during boot admission');
    }
    if (!isBuiltin(specifier) && !specifier.startsWith('.') && !specifier.startsWith('/') && !specifier.includes(':')) {
      return next(specifier, { ...context, parentURL });
    }
    return next(specifier, context);
  },
});
