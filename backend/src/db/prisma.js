'use strict';
const { PrismaClient } = require('@prisma/client');
const { encryptUserWriteData, decryptResultDeep } = require('../utils/crypto');

function createEncryptedPrismaClient() {
  const base = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
  });

  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (model === 'User' && args) {
            if (operation === 'create' && args.data) {
              args = { ...args, data: encryptUserWriteData(args.data) };
            } else if (operation === 'update' && args.data) {
              args = { ...args, data: encryptUserWriteData(args.data) };
            } else if (operation === 'updateMany' && args.data) {
              args = { ...args, data: encryptUserWriteData(args.data) };
            } else if (operation === 'upsert') {
              args = {
                ...args,
                create: args.create ? encryptUserWriteData(args.create) : args.create,
                update: args.update ? encryptUserWriteData(args.update) : args.update
              };
            } else if (operation === 'createMany' && args.data) {
              args = {
                ...args,
                data: Array.isArray(args.data)
                  ? args.data.map(encryptUserWriteData)
                  : encryptUserWriteData(args.data)
              };
            }
          }

          const result = await query(args);
          return decryptResultDeep(result);
        }
      }
    }
  });
}

let prisma;

if (!global.__prisma) {
  global.__prisma = createEncryptedPrismaClient();
}
prisma = global.__prisma;

module.exports = prisma;
