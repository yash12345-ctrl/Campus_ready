'use strict';
const { PrismaClient } = require('@prisma/client');
const { encryptUserWriteData, decryptResultDeep } = require('../utils/crypto');

const MODELS_WITHOUT_DIRECT_ENCRYPTED_FIELDS = new Set([
  'Track',
  'Topic',
  'Question',
  'Progress',
  'Attempt',
  'Event',
  'Exam',
  'ExamFlag',
  'Class',
  'ClassRep',
  'Announcement',
  'CodingProfile',
  'Course',
  'CourseGame',
  'RemedialPlan',
  'DiscussionVote'
]);

function mayContainUserFields(model, args) {
  if (!model || model === 'User') return true;
  if (!MODELS_WITHOUT_DIRECT_ENCRYPTED_FIELDS.has(model)) return true;
  if (!args) return false;
  if (args.include) return true;
  if (args.select && typeof args.select === 'object') {
    for (const val of Object.values(args.select)) {
      if (val && typeof val === 'object') return true;
    }
  }
  return false;
}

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
          if (!mayContainUserFields(model, args)) return result;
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
