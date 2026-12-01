import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { appendFileSync } from 'node:fs';

const instance = randomUUID();
const server = createServer((request, response) => {
  appendFileSync(process.env.INSRC_FIXTURE_OLLAMA_REQUESTS, request.method + ' ' + request.url + '\n');
  if (request.method === 'GET' && request.url === '/api/tags' && process.env.INSRC_FIXTURE_OLLAMA_TAGS === '1') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ models: [{ name: 'qwen3-embedding:0.6b' }] }));
    return;
  }
  if (request.method !== 'GET' || request.url !== '/api/version') {
    response.writeHead(405).end();
    return;
  }
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({ version: '0.0.1-fixture', instance }));
});
server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port, instance }));
process.once('message', message => {
  if (message !== 'fixture-close') throw new Error('Unexpected fixture command');
  server.closeAllConnections();
  server.close(() => process.disconnect());
});
process.once('disconnect', () => { server.closeAllConnections(); server.close(); });
