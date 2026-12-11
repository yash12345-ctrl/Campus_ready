'use strict';
const http = require('http');
const app = require('./app');
const { PORT } = require('./config/env');
const compiler = require('./modules/compiler/compiler.service');
const { attachTerminalWs } = require('./modules/compiler/terminal.ws');

const server = http.createServer(app);
attachTerminalWs(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CampusReady Backend running on port ${PORT}`);
  console.log(`Compilers configured: ${compiler.order().join(' -> ') || 'none'}`);
});
